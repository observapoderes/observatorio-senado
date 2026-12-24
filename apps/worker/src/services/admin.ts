/**
 * Acesso administrativo: um só lugar para decidir se o pedido é do administrador.
 *
 * Valem dois meios:
 *  - o cabeçalho X-Admin-Secret (cron, scripts e entrada por senha), comparado por
 *    resumo SHA-256 em tempo constante, sem revelar nem o tamanho da senha;
 *  - o cookie de sessão aberto pela passkey (`services/acesso.ts`), com o Origin
 *    conferido porque o navegador manda o cookie sozinho.
 * Dez erros de senha ou de passkey em 15 minutos bloqueiam o IP para novas entradas.
 */

import { createMiddleware } from 'hono/factory'
import type { Context } from 'hono'
import type { Env } from '../types'
import { iguaisTempoConstante, pseudonimo, sha256Hex } from './assinatura'
import { contarEventos, registrarEvento, ipDoPedido } from './rate-limit'
import { origemConfere, sessaoDoPedido, RECENTE_MS, type SessaoPainel } from './acesso'

const JANELA_MS = 15 * 60 * 1000
export const MAX_FALHAS_ADMIN = 10

type Ctx = Context<{ Bindings: Env }>

export type ResultadoAdmin = 'ok' | 'negado' | 'bloqueado' | 'origem'
/** Como o administrador entrou neste pedido. */
export type MeioAdmin = { tipo: 'senha' } | { tipo: 'sessao'; sessao: SessaoPainel }

async function bucketFalhas(c: Ctx): Promise<string> {
  return `admin-falha:${await pseudonimo(c.env.ADMIN_SECRET, ipDoPedido(c))}`
}

/** O IP errou demais? Senha e passkey somam na mesma conta. */
export async function entradaBloqueada(c: Ctx): Promise<boolean> {
  // Sem a tabela de contagem (banco ainda sem migração) a conferência da senha continua valendo.
  const falhas = await contarEventos(c.env, await bucketFalhas(c), JANELA_MS).catch(() => 0)
  return falhas >= MAX_FALHAS_ADMIN
}

export async function registrarFalhaDeEntrada(c: Ctx): Promise<void> {
  await registrarEvento(c.env, await bucketFalhas(c)).catch(() => {})
}

async function identificar(c: Ctx): Promise<{ resultado: ResultadoAdmin; meio?: MeioAdmin }> {
  const dado = c.req.header('X-Admin-Secret') ?? ''
  if (dado === '') {
    const sessao = await sessaoDoPedido(c)
    if (sessao) return origemConfere(c) ? { resultado: 'ok', meio: { tipo: 'sessao', sessao } } : { resultado: 'origem' }
    // Sem senha não houve tentativa: um painel aberto com a sessão vencida não pode bloquear o próprio dono.
    return { resultado: (await entradaBloqueada(c)) ? 'bloqueado' : 'negado' }
  }
  if (await entradaBloqueada(c)) return { resultado: 'bloqueado' }
  const [a, b] = await Promise.all([sha256Hex(dado), sha256Hex(c.env.ADMIN_SECRET)])
  if (c.env.ADMIN_SECRET && iguaisTempoConstante(a, b)) return { resultado: 'ok', meio: { tipo: 'senha' } }
  await registrarFalhaDeEntrada(c)
  return { resultado: 'negado' }
}

/**
 * Rotas públicas que mostram mais ao administrador: sem cabeçalho, é visitante comum.
 * De propósito não olham o cookie: rota pública não recebe CORS com credenciais.
 */
export async function ehAdmin(c: Ctx): Promise<boolean> {
  if (!c.req.header('X-Admin-Secret')) return false
  return (await identificar(c)).resultado === 'ok'
}

const MUITAS_TENTATIVAS = { error: 'Muitas tentativas. Tente de novo em 15 minutos.' }
export const respostaBloqueio = (c: Ctx) => c.json(MUITAS_TENTATIVAS, 429, { 'Retry-After': '900' })
export const respostaOrigem = (c: Ctx) => c.json({ error: 'Origem não permitida.' }, 403)

declare module 'hono' {
  interface ContextVariableMap {
    /** Como o administrador entrou; preenchido por `exigirAdmin`. */
    meioAdmin: MeioAdmin | undefined
  }
}

export const exigirAdmin = createMiddleware<{ Bindings: Env }>(async (c, next) => {
  const { resultado, meio } = await identificar(c)
  if (resultado === 'bloqueado') return respostaBloqueio(c)
  if (resultado === 'origem') return respostaOrigem(c)
  if (resultado !== 'ok' || !meio) return c.json({ error: 'unauthorized' }, 401)
  c.set('meioAdmin', meio)
  c.header('Cache-Control', 'private, no-store')
  await next()
})

/**
 * Cadastrar e remover passkey: a senha no próprio pedido basta; pela sessão, a
 * entrada precisa ter menos de 10 minutos. Use depois de `exigirAdmin`.
 */
export const exigirEntradaRecente = createMiddleware<{ Bindings: Env }>(async (c, next) => {
  const meio = c.get('meioAdmin')
  const recente = meio?.tipo === 'senha' || (meio?.tipo === 'sessao' && Date.now() - meio.sessao.criadaEm < RECENTE_MS)
  if (!recente) return c.json({ error: 'Confirme de novo que é você para fazer esta mudança.', confirmar: true }, 403)
  await next()
})
