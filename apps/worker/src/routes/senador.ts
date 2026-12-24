import { Hono } from 'hono'
import type { Env } from '../types'
import { limitePorIp, validarSenador } from '../services/validacao'
import { getSenadorList, getEleitoEm } from '../services/legis'
import { anotarScores, mesesMinPosicaoDe } from '../services/posicao'
import { comMemoria } from '../services/memoria'
import {
  obterPerfil,
  listarAutorias,
  listarRelatorias,
  listarVotacoes,
  listarComissoes,
  listarCargos,
  listarDiscursos,
  listarApartes,
  listarDespesasDetalhadas,
} from '../services/detalhe'
import { hojeBrasilia } from '../services/legislatura'
import { envelope, resolverLegislatura, snapshotDaLegislatura } from '../services/legislatura-api'

const senador = new Hono<{ Bindings: Env }>()

senador.use('*', limitePorIp)
senador.use('/:codigo/*', validarSenador)

const CACHE_LISTA = 'public, max-age=300, stale-while-revalidate=3600'
const CACHE_DETALHE_LONGO = 'public, max-age=43200, stale-while-revalidate=3600'
const CACHE_DETALHE_CURTO = 'public, max-age=21600, stale-while-revalidate=600'

function pageOpts(c: { req: { query: (k: string) => string | undefined } }) {
  const pagina = Number(c.req.query('pagina') ?? '1')
  const porPagina = Number(c.req.query('porPagina') ?? '50')
  const ano = c.req.query('ano') ? Number(c.req.query('ano')) : undefined
  return { pagina, porPagina, ano }
}

/**
 * Legislatura anterior pedida (nula na corrente, onde nada muda). `validarSenador` já recusou
 * o inválido, então aqui só se resolve de novo. O ano padrão das listagens anuais é o último
 * ano completo da legislatura, não o de hoje.
 */
async function daLegislaturaAnterior(c: { env: Env; req: { query: (k: string) => string | undefined } }) {
  const pedida = await resolverLegislatura(c.env, c.req.query('legislatura'))
  if (!pedida.ok || pedida.corrente) return null
  return { leg: pedida.leg, anoPadrao: pedida.leg.anos[pedida.leg.anos.length - 2] }
}

/** Opções de página com a legislatura anterior e o ano padrão dela. */
async function opcoes(c: { env: Env; req: { query: (k: string) => string | undefined } }, comAnoPadrao = true) {
  const base = pageOpts(c)
  const anterior = await daLegislaturaAnterior(c)
  if (!anterior) return base
  return { ...base, ano: comAnoPadrao ? base.ano ?? anterior.anoPadrao : base.ano, legislatura: anterior.leg }
}

/** A lista do Senado só completa o perfil: com a fonte fora do ar, a nota sai do banco sem esperar por ela. */
const listaEmMemoria = comMemoria((env: Env) => getSenadorList(env), { validadeMs: 10 * 60_000, esperaMs: 3000, treguaMs: 30_000 })

senador.get('/:codigo', async (c) => {
  const codigo = c.req.param('codigo')
  const pedida = await resolverLegislatura(c.env, c.req.query('legislatura'))
  if (!pedida.ok) return c.json({ error: pedida.erro }, 404)
  // A lista do Senado é da corrente: na legislatura anterior o perfil sai só do ranking dela.
  const [snap, lista, eleitoEm] = await Promise.all([
    snapshotDaLegislatura(c.env, pedida),
    pedida.corrente ? listaEmMemoria(c.env) : Promise.resolve(null),
    pedida.corrente ? getEleitoEm(c.env) : getEleitoEm(c.env, pedida.leg).catch(() => new Map<string, number>()),
  ])
  const scores = anotarScores(snap?.scores ?? [], eleitoEm, mesesMinPosicaoDe(c.env, pedida.leg.numero))
  const score = scores.find((s) => s.senadorCod === codigo)
  const info = lista?.find((s) => s.codigo === codigo)
  if (!pedida.corrente && !score) return c.json({ error: `Senador não encontrado na ${pedida.leg.numero}ª Legislatura` }, 404)
  if (!score && !lista) return c.json({ error: 'Os dados do Senado estão indisponíveis agora. Tente de novo em alguns minutos.' }, 503)
  if (!score && !info) return c.json({ error: 'Senador não encontrado' }, 404)
  const ano = eleitoEm.get(codigo)
  // `posicao` e os demais campos públicos vêm do ranking (mesma conta de /api/ranking); `info` só completa o resto.
  return c.json(
    {
      ...score,
      ...info,
      // Mesma fonte de /api/ranking; a lista só vale para quem ainda não está no ranking.
      emExercicio: score ? score.emExercicio : info?.emExercicio !== false,
      dataFimExercicio: score ? score.dataFimExercicio : info?.dataFimExercicio,
      posicao: score?.posicao ?? null,
      concorrePremio: score?.concorrePremio ?? false,
      ...(ano ? { eleitoEm: ano } : {}),
      computedAt: snap?.computedAt ?? null,
      concorrentes: scores.filter((s) => s.posicao !== null).length,
      totalSenadores: scores.length,
      ...envelope(pedida),
    },
    200,
    { 'Cache-Control': CACHE_LISTA },
  )
})

senador.get('/:codigo/perfil', async (c) => {
  const perfil = await obterPerfil(c.env, c.req.param('codigo'))
  if (!perfil) return c.json({ error: 'Perfil não encontrado' }, 404)
  return c.json(perfil, 200, { 'Cache-Control': CACHE_DETALHE_LONGO })
})

senador.get('/:codigo/autorias', async (c) => {
  try {
    const result = await listarAutorias(c.env, c.req.param('codigo'), await opcoes(c, false))
    return c.json(result, 200, { 'Cache-Control': CACHE_DETALHE_CURTO })
  } catch {
    return c.json({ error: 'Dados de tramitação indisponíveis no momento' }, 503)
  }
})

senador.get('/:codigo/relatorias', async (c) => {
  const result = await listarRelatorias(c.env, c.req.param('codigo'), await opcoes(c, false))
  return c.json(result, 200, { 'Cache-Control': CACHE_DETALHE_CURTO })
})

senador.get('/:codigo/votacoes', async (c) => {
  const result = await listarVotacoes(c.env, c.req.param('codigo'), await opcoes(c))
  return c.json(result, 200, { 'Cache-Control': CACHE_DETALHE_CURTO })
})

senador.get('/:codigo/comissoes', async (c) => {
  const ativo = c.req.query('ativo')
  const result = await listarComissoes(c.env, c.req.param('codigo'), {
    ...(await opcoes(c, false)),
    ativo: ativo === 'false' ? false : ativo === 'true' ? true : undefined,
  })
  return c.json(result, 200, { 'Cache-Control': CACHE_DETALHE_LONGO })
})

senador.get('/:codigo/cargos', async (c) => {
  const ativo = c.req.query('ativo')
  const result = await listarCargos(c.env, c.req.param('codigo'), {
    ...(await opcoes(c, false)),
    ativo: ativo === 'false' ? false : ativo === 'true' ? true : undefined,
  })
  return c.json(result, 200, { 'Cache-Control': CACHE_DETALHE_LONGO })
})

senador.get('/:codigo/discursos', async (c) => {
  const result = await listarDiscursos(c.env, c.req.param('codigo'), await opcoes(c))
  return c.json(result, 200, { 'Cache-Control': CACHE_DETALHE_CURTO })
})

senador.get('/:codigo/apartes', async (c) => {
  const result = await listarApartes(c.env, c.req.param('codigo'), await opcoes(c))
  return c.json(result, 200, { 'Cache-Control': CACHE_DETALHE_CURTO })
})

senador.get('/:codigo/despesas', async (c) => {
  const codigo = c.req.param('codigo')
  const opts = await opcoes(c)
  const ano = opts.ano ?? Number(hojeBrasilia(c.env).slice(0, 4))
  const tipo = c.req.query('tipo')
  const fornecedor = c.req.query('fornecedor')
  let result
  try {
    result = await listarDespesasDetalhadas(c.env, codigo, ano, {
      pagina: opts.pagina,
      porPagina: opts.porPagina,
      legislatura: 'legislatura' in opts ? opts.legislatura : undefined,
      tipo,
      fornecedor,
    })
  } catch (err) {
    console.error('[senador/despesas] upstream indisponível:', err)
    return c.json({ error: 'Dados de despesas indisponíveis no momento' }, 503)
  }
  return c.json(result, 200, { 'Cache-Control': CACHE_DETALHE_CURTO })
})

export { senador }
