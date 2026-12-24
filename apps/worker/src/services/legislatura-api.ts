/**
 * Leitura por legislatura nas rotas públicas: resolve o parâmetro `?legislatura=N`,
 * escolhe o snapshot certo (corrente, fechando ou encerrada) e monta o envelope
 * que as respostas ganham (`legislatura`, `fase`, `publicaNota`, `arquivo`).
 *
 * Legislatura encerrada lê primeiro de `legislatura_arquivo` (gravado pelo job de
 * fechamento) e cai no snapshot do banco se a chave não existir. Formato de cada
 * chave: ver `ChaveArquivo`.
 */
import type { Env, IdsScore } from '../types'
import {
  DIAS_FECHAMENTO_MINIMO, diaBrasilia, hojeBrasilia, legislatura, legislaturaCorrente, reguaVigente,
} from './legislatura'
import type { FaseLegislatura, Legislatura } from './legislatura'
import { getRankingSnapshot } from './ranking'
import type { RankingSnapshot } from './ranking'

/**
 * Chaves de `legislatura_arquivo` e o que a coluna `json` guarda (o `sha256` é o
 * da própria coluna, byte a byte):
 * - `ranking`: JSON `{ legislatura, computedAt, metodologiaVersao, scores }`, com `scores` no formato
 *   de `IdsScore` (o mesmo que `getRankingSnapshot` devolve, notas inclusive), ordenados como o snapshot.
 * - `csv`: o texto do CSV como `/api/ranking.csv` o serve (com BOM e `\r\n`), não JSON.
 * - `consulta-publica`: JSON do `PainelConsulta` calculado sobre a janela fechada.
 * - `manifesto`: JSON livre do fechamento (hashes, coletas, avisos); a API não o lê.
 */
export type ChaveArquivo = 'ranking' | 'csv' | 'consulta-publica' | 'manifesto'

export interface LinhaArquivo {
  json: string
  sha256: string
  gravadoEm: string
}

/** Só "a tabela não existe" (banco ainda não migrado) é tratado como ausência; o resto sobe. */
export function semTabela(err: unknown): boolean {
  return /no such table/i.test(err instanceof Error ? err.message : String(err))
}

export async function lerArquivo(env: Env, numero: number, chave: ChaveArquivo): Promise<LinhaArquivo | null> {
  try {
    const r = await env.SENADO_DB.prepare(
      `SELECT json, sha256, gravado_em FROM legislatura_arquivo WHERE legislatura = ? AND chave = ?`,
    ).bind(numero, chave).first<{ json: string; sha256: string; gravado_em: string }>()
    return r ? { json: r.json, sha256: r.sha256, gravadoEm: r.gravado_em } : null
  } catch (err) {
    if (semTabela(err)) return null
    throw err
  }
}

export interface InfoArquivo {
  status: 'fechando' | 'encerrada'
  fechadaEm: string | null
  rankingSha256: string | null
  csvSha256: string | null
}

/** `fechado_em` guarda data e hora ISO (UTC); a API mostra o dia de Brasília, AAAA-MM-DD. */
export function diaDeFechamento(valor: string | null | undefined): string | null {
  if (!valor) return null
  if (/^\d{4}-\d{2}-\d{2}$/.test(valor)) return valor
  const iso = /[zZ]|[+-]\d\d:?\d\d$/.test(valor) ? valor : valor.replace(' ', 'T') + 'Z'
  const t = new Date(iso)
  return Number.isNaN(t.getTime()) ? null : diaBrasilia(t)
}

export interface LegislaturaPedida {
  leg: Legislatura
  corrente: boolean
  fase: FaseLegislatura
  publicaNota: boolean
  /** Nulo na corrente. */
  arquivo: InfoArquivo | null
  /** Snapshot final, na encerrada; nulo na corrente e enquanto fechando. */
  snapshotFinal: string | null
}

export type ResultadoPedido = ({ ok: true } & LegislaturaPedida) | { ok: false; erro: string }

interface LinhaLegislatura {
  status: string
  snapshot_final: string | null
  ranking_sha256: string | null
  csv_sha256: string | null
  fechado_em: string | null
}

async function linhaDaLegislatura(env: Env, numero: number): Promise<LinhaLegislatura | null> {
  try {
    return await env.SENADO_DB.prepare(
      `SELECT status, snapshot_final, ranking_sha256, csv_sha256, fechado_em FROM legislaturas WHERE numero = ?`,
    ).bind(numero).first<LinhaLegislatura>()
  } catch (err) {
    if (semTabela(err)) return null
    throw err
  }
}

/** Instante e publicação de nota do snapshot mais recente da legislatura; nulo sem snapshot. */
async function ultimoSnapshotDaCorrente(env: Env, numero: number): Promise<{ computedAt: Date; publicaNota: boolean | null } | null> {
  let ts: string | null | undefined
  try {
    ts = (await env.SENADO_DB.prepare(
      `SELECT MAX(computed_at) AS ts FROM ranking_snapshots WHERE legislatura = ?`,
    ).bind(numero).first<{ ts: string | null }>())?.ts
  } catch (err) {
    // Banco ausente ou ainda sem a tabela: o envelope cai no relógio, como antes.
    if (!env.SENADO_DB || semTabela(err) || /no such column/i.test(err instanceof Error ? err.message : String(err))) return null
    throw err
  }
  if (!ts) return null
  const data = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(ts) ? ts : ts.replace(' ', 'T') + 'Z')
  if (Number.isNaN(data.getTime())) return null
  let publicaNota: boolean | null = null
  try {
    const r = await env.SENADO_DB.prepare(
      `SELECT publica_nota AS p FROM ranking_snapshots WHERE computed_at = ? AND legislatura = ? LIMIT 1`,
    ).bind(ts, numero).first<{ p: number | null }>()
    if (r && r.p != null) publicaNota = Number(r.p) !== 0
  } catch (err) {
    if (!/no such column/i.test(err instanceof Error ? err.message : String(err))) throw err
  }
  return { computedAt: data, publicaNota }
}

/** `?legislatura=` ausente vale a corrente. Inválido, futuro ou sem dado: `ok: false` com a mensagem do 404. */
export async function resolverLegislatura(env: Env, parametro: string | undefined): Promise<ResultadoPedido> {
  const hoje = hojeBrasilia(env)
  const atual = legislaturaCorrente(env)
  const pedida = parametro === undefined || parametro === '' ? atual.numero : parametro
  if (typeof pedida === 'string' && !/^\d{1,3}$/.test(pedida)) {
    return { ok: false, erro: `Legislatura inválida: "${parametro}". Informe o número, por exemplo ${atual.numero}.` }
  }
  const numero = Number(pedida)
  if (numero > atual.numero) {
    return { ok: false, erro: `A ${numero}ª Legislatura ainda não começou. A corrente é a ${atual.numero}ª.` }
  }
  if (numero === atual.numero) {
    // O envelope descreve o snapshot servido: a fase em vigor no dia em que ele foi calculado
    // e a coluna `publica_nota`. Sem snapshot (ou banco sem a coluna) vale o relógio.
    const regua = reguaVigente(atual, hoje)
    const snap = await ultimoSnapshotDaCorrente(env, atual.numero)
    if (snap) {
      const doDia = reguaVigente(atual, diaBrasilia(snap.computedAt))
      return { ok: true, leg: atual, corrente: true, fase: doDia.fase, publicaNota: snap.publicaNota ?? doDia.publicaNota, arquivo: null, snapshotFinal: null }
    }
    return { ok: true, leg: atual, corrente: true, fase: regua.fase, publicaNota: regua.publicaNota, arquivo: null, snapshotFinal: null }
  }
  const leg = legislatura(numero)
  const linha = await linhaDaLegislatura(env, numero)
  const encerrada = linha?.status === 'encerrada'
  if (!encerrada) {
    const algum = await env.SENADO_DB.prepare(`SELECT 1 AS x FROM ranking_snapshots WHERE legislatura = ? LIMIT 1`).bind(numero).first()
    if (!algum) return { ok: false, erro: `Não há dados da ${numero}ª Legislatura neste observatório.` }
  }
  // Legislatura anterior: a régua é a plena (nota, posição pelos 24 meses do prêmio).
  const regua = reguaVigente(leg, hoje)
  return {
    ok: true,
    leg,
    corrente: false,
    fase: regua.fase,
    publicaNota: regua.publicaNota,
    arquivo: {
      status: encerrada ? 'encerrada' : 'fechando',
      fechadaEm: encerrada ? diaDeFechamento(linha?.fechado_em) : null,
      rankingSha256: encerrada ? linha?.ranking_sha256 ?? null : null,
      csvSha256: encerrada ? linha?.csv_sha256 ?? null : null,
    },
    snapshotFinal: encerrada ? linha?.snapshot_final ?? null : null,
  }
}

/** Campos que as respostas de ranking, meta, senador e consulta pública ganham. */
export function envelope(p: LegislaturaPedida) {
  return { legislatura: p.leg.numero, fase: p.fase, publicaNota: p.publicaNota, arquivo: p.arquivo }
}

/** Snapshot da legislatura pedida: arquivo permanente se encerrada, senão o banco. */
export async function snapshotDaLegislatura(env: Env, p: LegislaturaPedida): Promise<RankingSnapshot | null> {
  if (p.arquivo?.status === 'encerrada') {
    const arq = await lerArquivo(env, p.leg.numero, 'ranking')
    if (arq) {
      const doc = JSON.parse(arq.json) as { computedAt?: string; metodologiaVersao?: string; scores?: IdsScore[] }
      if (!doc.computedAt || !Array.isArray(doc.scores) || !doc.scores.length) {
        throw new Error(`arquivo "ranking" da ${p.leg.numero}ª Legislatura está malformado`)
      }
      return { computedAt: doc.computedAt, scores: doc.scores, metodologiaVersao: doc.metodologiaVersao ?? doc.scores[0].metodologiaVersao ?? 'v4' }
    }
    return getRankingSnapshot(env, p.snapshotFinal ?? undefined, p.leg.numero)
  }
  // Corrente ou fechando: o mais recente daquela legislatura (sem cair em outra).
  return getRankingSnapshot(env, undefined, p.leg.numero)
}

/** Dia (AAAA-MM-DD) do fim da legislatura mais `DIAS_FECHAMENTO_MINIMO` dias. */
export function fechamentoPrevisto(leg: Legislatura): string {
  const d = new Date(`${leg.fim}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + DIAS_FECHAMENTO_MINIMO)
  return d.toISOString().slice(0, 10)
}

export interface LegislaturaArquivada {
  numero: number
  inicio: string
  fim: string
  status: 'fechando' | 'encerrada'
  fechadaEm: string | null
  snapshotFinal: string | null
  rankingSha256: string | null
  csvSha256: string | null
  fechamentoPrevisto: string
}

/** Toda legislatura anterior à corrente com snapshot (ou já encerrada), da mais nova à mais antiga. */
export async function legislaturasArquivadas(env: Env): Promise<LegislaturaArquivada[]> {
  const atual = legislaturaCorrente(env).numero
  const comSnapshot = (await env.SENADO_DB.prepare(
    `SELECT DISTINCT legislatura AS n FROM ranking_snapshots WHERE legislatura < ?`,
  ).bind(atual).all<{ n: number }>()).results ?? []
  const numeros = new Set(comSnapshot.map((r) => Number(r.n)))
  let linhas: Array<LinhaLegislatura & { numero: number }> = []
  try {
    linhas = (await env.SENADO_DB.prepare(
      `SELECT numero, status, snapshot_final, ranking_sha256, csv_sha256, fechado_em FROM legislaturas WHERE numero < ?`,
    ).bind(atual).all<LinhaLegislatura & { numero: number }>()).results ?? []
  } catch (err) {
    if (!semTabela(err)) throw err
  }
  const porNumero = new Map(linhas.map((l) => [Number(l.numero), l]))
  for (const l of linhas) if (l.status === 'encerrada') numeros.add(Number(l.numero))
  return [...numeros].sort((a, b) => b - a).map((n) => {
    const leg = legislatura(n)
    const l = porNumero.get(n)
    const encerrada = l?.status === 'encerrada'
    return {
      numero: n,
      inicio: leg.inicio,
      fim: leg.fim,
      status: encerrada ? 'encerrada' : 'fechando',
      fechadaEm: encerrada ? diaDeFechamento(l?.fechado_em) : null,
      snapshotFinal: encerrada ? l?.snapshot_final ?? null : null,
      rankingSha256: encerrada ? l?.ranking_sha256 ?? null : null,
      csvSha256: encerrada ? l?.csv_sha256 ?? null : null,
      fechamentoPrevisto: fechamentoPrevisto(leg),
    }
  })
}

/** Legislaturas anteriores à corrente em que o senador aparece num snapshot (para a dica do 404). */
export async function legislaturasDoSenador(env: Env, codigo: string): Promise<number[]> {
  const atual = legislaturaCorrente(env).numero
  const r = (await env.SENADO_DB.prepare(
    `SELECT DISTINCT legislatura AS n FROM ranking_snapshots WHERE senador_cod = ? AND legislatura < ? ORDER BY legislatura DESC`,
  ).bind(codigo, atual).all<{ n: number }>()).results ?? []
  return r.map((x) => Number(x.n))
}
