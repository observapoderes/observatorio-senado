import { Hono } from 'hono'
import { exigirAdmin } from '../services/admin'
import type { Env, IdsScore } from '../types'
import { computeRanking, persistRanking } from '../services/ranking'
import { getAfastadosFull, getEleitoEm } from '../services/legis'
import { concorreAoPremio, MESES_MIN_VITORIA } from '../services/premiacao'
import { anotarScores, compararPorIds, mesesMinPosicaoDe } from '../services/posicao'
import { legislaturaCorrente } from '../services/legislatura'
import { montarCsv } from '../services/ranking-csv'
import type { LegislaturaPedida } from '../services/legislatura-api'
import { envelope, lerArquivo, resolverLegislatura, snapshotDaLegislatura } from '../services/legislatura-api'

/** Leitura pública: poucos minutos no navegador, revalida em segundo plano. A apuração é semanal. */
export const CACHE_RANKING = 'public, max-age=300, stale-while-revalidate=3600'

const ranking = new Hono<{ Bindings: Env }>()

/** Ano de eleição da cadeira; na legislatura arquivada a falta da fonte não derruba a leitura do arquivo. */
function eleitoEmDe(env: Env, pedida: LegislaturaPedida): Promise<Map<string, number>> {
  const mapa = getEleitoEm(env, pedida.leg)
  return pedida.corrente ? mapa : mapa.catch(() => new Map())
}

type FilterPreset =
  | 'geral'
  | 'premio'
  | 'ativos'
  | 'titulares'
  | 'suplentes'
  | 'recentes'
  | 'encerrados'
  | 'afastados'

function applyFilterPreset<T extends IdsScore>(scores: T[], filter: FilterPreset): T[] {
  switch (filter) {
    // Coorte que concorre ao prêmio da Legislatura 57
    case 'premio':
      return scores.filter((s) => concorreAoPremio(s))
    case 'ativos':
      return scores.filter((s) => s.emExercicio !== false && s.status !== 'afastado')
    case 'encerrados':
      return scores.filter((s) => s.emExercicio === false)
    // Titulares, suplentes e recentes: só quem exerce o mandato hoje.
    case 'titulares':
      return scores.filter(
        (s) => s.emExercicio !== false && (s.status === 'titular_pleno' || s.status === 'titular_voltou'),
      )
    case 'suplentes':
      return scores.filter(
        (s) => s.emExercicio !== false && (s.status === 'suplente_efetivo' || s.status === 'suplente_recente'),
      )
    case 'recentes':
      return scores.filter(
        (s) => s.emExercicio !== false && (s.status === 'recente' || (s.mesesAtivos ?? 0) < 6),
      )
    case 'geral':
    default:
      return scores
  }
}

function ordenarScores<T extends IdsScore>(scores: T[], ordenar: string): T[] {
  const arr = [...scores]
  switch (ordenar) {
    case 'nome':
      return arr.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
    case 'partido':
      return arr.sort((a, b) => a.partido.localeCompare(b.partido) || (b.idsTotal ?? 0) - (a.idsTotal ?? 0))
    case 'uf':
      return arr.sort((a, b) => a.uf.localeCompare(b.uf) || (b.idsTotal ?? 0) - (a.idsTotal ?? 0))
    case 'meses':
      return arr.sort((a, b) => (b.mesesAtivos ?? 0) - (a.mesesAtivos ?? 0))
    case 'ids_bruto':
      return arr.sort((a, b) => (b.idsTotalBruto ?? 0) - (a.idsTotalBruto ?? 0))
    case 'ids':
    default:
      return arr.sort(compararPorIds)
  }
}

ranking.get('/', async (c) => {
  const filter = (c.req.query('filter') ?? 'geral') as FilterPreset
  const status = c.req.query('status')
  const partido = c.req.query('partido')
  const uf = c.req.query('uf')
  const bloco = c.req.query('bloco')
  const mesesMin = Number(c.req.query('meses_min') ?? '0')
  const ordenar = c.req.query('ordenar') ?? 'ids'

  const pedida = await resolverLegislatura(c.env, c.req.query('legislatura'))
  if (!pedida.ok) return c.json({ error: pedida.erro }, 404)

  // Aba "Afastados" tem fonte distinta (sem score) e só existe para a legislatura corrente
  if (filter === 'afastados') {
    if (!pedida.corrente) return c.json({ error: `A lista de afastados só existe para a ${pedida.leg.numero}ª Legislatura enquanto ela é a corrente.` }, 404)
    const afastados = await getAfastadosFull(c.env)
    return c.json({
      total: afastados.length,
      filter,
      data: afastados,
      ...envelope(pedida),
    }, 200, {
      'Cache-Control': CACHE_RANKING,
    })
  }

  // Sem snapshot da corrente (da meia-noite da virada até a primeira coleta) a resposta é vazia: nunca cai na legislatura anterior.
  const snap = await snapshotDaLegislatura(c.env, pedida)
  // A posição é calculada sobre o ranking inteiro, antes de qualquer filtro.
  const scores = anotarScores(snap?.scores ?? [], await eleitoEmDe(c.env, pedida), mesesMinPosicaoDe(c.env, pedida.leg.numero))
  let result = applyFilterPreset(scores, filter)

  if (status) result = result.filter((s) => s.status === status)
  if (partido) result = result.filter((s) => s.partido.toUpperCase() === partido.toUpperCase())
  if (uf) result = result.filter((s) => s.uf === uf.toUpperCase())
  if (bloco) result = result.filter((s) => s.bloco.toLowerCase().includes(bloco.toLowerCase()))
  if (mesesMin > 0) result = result.filter((s) => (s.mesesAtivos ?? 0) >= mesesMin)

  result = ordenarScores(result, ordenar)

  return c.json({
    total: result.length,
    filter,
    ordenar,
    // Data real do snapshot, não do request: a apuração é semanal.
    computedAt: snap?.computedAt ?? null,
    metodologiaVersao: snap?.metodologiaVersao ?? null,
    // Quantos senadores têm posição (concorrem ao prêmio), em qualquer filtro.
    concorrentes: scores.filter((s) => s.posicao !== null).length,
    empty: scores.length === 0,
    data: result,
    ...envelope(pedida),
  }, 200, {
    'Cache-Control': CACHE_RANKING,
  })
})

/** GET /api/ranking.csv: um senador por linha, para abrir no Excel em português. */
export async function rankingCsv(c: import('hono').Context<{ Bindings: Env }>) {
  const pedida = await resolverLegislatura(c.env, c.req.query('legislatura'))
  if (!pedida.ok) return c.json({ error: pedida.erro }, 404)
  const cabecalhos = {
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename="${pedida.corrente ? 'ranking-ids' : `ranking-ids-leg${pedida.leg.numero}`}.csv"`,
    'Cache-Control': CACHE_RANKING,
  }
  // Legislatura encerrada: o arquivo permanente, byte a byte, com o hash que o site publica.
  if (pedida.arquivo?.status === 'encerrada') {
    const arq = await lerArquivo(c.env, pedida.leg.numero, 'csv')
    if (arq) return c.body(arq.json, 200, cabecalhos)
  }
  const snap = await snapshotDaLegislatura(c.env, pedida)
  const todos = anotarScores(snap?.scores ?? [], await eleitoEmDe(c.env, pedida), mesesMinPosicaoDe(c.env, pedida.leg.numero))
  const ordenados = [
    ...todos.filter((s) => s.posicao !== null).sort((a, b) => a.posicao! - b.posicao!),
    ...todos.filter((s) => s.posicao === null).sort(compararPorIds),
  ]
  const corpo = montarCsv(ordenados, { computedAt: snap?.computedAt ?? null, metodologiaVersao: snap?.metodologiaVersao ?? null })
  return c.body(corpo, 200, cabecalhos)
}

ranking.get('/meta', async (c) => {
  const pedida = await resolverLegislatura(c.env, c.req.query('legislatura'))
  if (!pedida.ok) return c.json({ error: pedida.erro }, 404)
  const snap = await snapshotDaLegislatura(c.env, pedida)
  const scores = snap?.scores ?? []
  const partidos = [...new Set(scores.map((s) => s.partido).filter(Boolean))].sort()
  const ufs = [...new Set(scores.map((s) => s.uf).filter(Boolean))].sort()
  const blocos = [...new Set(scores.map((s) => (s.bloco === 'S/Partido' ? 'Sem partido' : s.bloco)).filter(Boolean))].sort()
  const statuses = [...new Set(scores.map((s) => s.status).filter(Boolean))].sort() as string[]
  return c.json({
    computedAt: snap?.computedAt ?? null,
    metodologiaVersao: snap?.metodologiaVersao ?? null,
    partidos, ufs, blocos, statuses,
    filtros: [
      'geral', 'premio', 'ativos', 'titulares', 'suplentes',
      'recentes', 'encerrados', 'afastados',
    ],
    ordenacao: ['ids', 'ids_bruto', 'nome', 'partido', 'uf', 'meses'],
    premio: {
      legislatura: pedida.leg.numero,
      mesesMinimos: MESES_MIN_VITORIA,
      elegiveis: scores.filter((s) => concorreAoPremio(s)).length,
      total: scores.length,
    },
    ...envelope(pedida),
  }, 200, {
    'Cache-Control': CACHE_RANKING,
  })
})

// Endpoint admin para forçar recálculo (chamado pelo cron ou manualmente)
ranking.post('/recalcular', exigirAdmin, async (c) => {
  try {
    const leg = legislaturaCorrente(c.env)
    const scores = await computeRanking(c.env, { legislatura: leg.numero })
    await persistRanking(c.env, scores, { legislatura: leg.numero })  // síncrono — garante persistência antes de retornar
    return c.json({ ok: true, total: scores.length })
  } catch (err) {
    console.error('[ranking/recalcular] erro:', err)
    return c.json({ error: 'recalc failed' }, 500)
  }
})

export { ranking }
