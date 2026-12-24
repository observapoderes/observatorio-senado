/**
 * Validação dos parâmetros das rotas públicas por senador. O código e o ano
 * entram em URLs do Senado e em chaves de cache: sem conferir, qualquer
 * visitante escolhe o que o servidor busca e quantos arquivos grava.
 */

import { createMiddleware } from 'hono/factory'
import type { Env } from '../types'
import { getLatestRanking } from './ranking'
import { hojeBrasilia } from './legislatura'
import { legislaturasDoSenador, resolverLegislatura, snapshotDaLegislatura } from './legislatura-api'
import { getSenadorList, getAfastadosFull } from './legis'
import { criarLimitePorJanela, ipDoPedido } from './rate-limit'

export const ANO_INICIAL = 2023
const CODIGO_RE = /^[1-9]\d{0,5}$/

/** `hoje` (AAAA-MM-DD de Brasília, com o relógio simulado fora de produção) limita o ano; sem ele vale o relógio do sistema. */
export function anoValido(ano: string, hoje?: string): boolean {
  const anoDeHoje = hoje ? Number(hoje.slice(0, 4)) : new Date().getFullYear()
  return /^\d{4}$/.test(ano) && Number(ano) >= ANO_INICIAL && Number(ano) <= anoDeHoje
}

const permitir = criarLimitePorJanela(120, 60_000)

/** 120 pedidos por minuto por IP (IPv6 por /64) em /api/senador/* e /api/ceap/*. */
export const limitePorIp = createMiddleware<{ Bindings: Env }>(async (c, next) => {
  if (!permitir(ipDoPedido(c))) {
    return c.json({ error: 'Muitas requisições. Tente de novo em um minuto.' }, 429, { 'Retry-After': '60' })
  }
  await next()
})

/** Código com formato válido, ano dentro da legislatura e senador que existe na lista. */
export const validarSenador = createMiddleware<{ Bindings: Env }>(async (c, next) => {
  const codigo = c.req.param('codigo') ?? ''
  if (!CODIGO_RE.test(codigo)) return c.json({ error: 'Senador não encontrado' }, 404)
  const ano = c.req.query('ano')
  if (ano !== undefined && !anoValido(ano, hojeBrasilia(c.env))) return c.json({ error: 'Ano inválido' }, 400)
  const parametro = c.req.query('legislatura')
  const pedida = await resolverLegislatura(c.env, parametro)
  if (!pedida.ok) return c.json({ error: pedida.erro }, 404)
  if (ano !== undefined && parametro !== undefined && !pedida.leg.anos.includes(Number(ano))) {
    return c.json({ error: `Ano fora da ${pedida.leg.numero}ª Legislatura` }, 400)
  }
  // Legislatura anterior pedida: o senador vale se estiver no ranking dela; a lista do Senado é da corrente.
  if (!pedida.corrente) {
    const snap = await snapshotDaLegislatura(c.env, pedida)
    if (!snap?.scores.some((s) => s.senadorCod === codigo)) {
      return c.json({ error: `Senador não encontrado na ${pedida.leg.numero}ª Legislatura` }, 404)
    }
    await next()
    return
  }
  // O ranking resolve quase todos os pedidos; as listas do Senado só entram para quem
  // não está nele, e uma falha delas não pode derrubar o perfil de quem está.
  const tem = (l: { codigo: string }[]) => l.some((s) => s.codigo === codigo)
  const existe =
    (await getLatestRanking(c.env)).some((s) => s.senadorCod === codigo) ||
    tem(await getSenadorList(c.env).catch(() => [])) ||
    tem(await getAfastadosFull(c.env).catch(() => []))
  if (!existe) {
    // Quem só esteve numa legislatura anterior: o site aponta para o arquivo.
    const legislaturas = await legislaturasDoSenador(c.env, codigo)
    return c.json(legislaturas.length ? { error: 'Senador não encontrado na legislatura corrente', legislaturas } : { error: 'Senador não encontrado' }, 404)
  }
  await next()
})
