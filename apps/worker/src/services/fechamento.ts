/**
 * Abertura e fechamento automáticos de legislatura (job diário).
 *
 * Abertura: a legislatura corrente sem snapshot ganha a primeira coleta, que se
 * repete todo dia nos primeiros `DIAS_COLETA_DIARIA_ABERTURA` dias (a lista do
 * Senado ainda se completa), e no dia em que a régua da legislatura muda (fase ou
 * meses mínimos), para o snapshot acompanhar a troca. Fora disso o cron semanal cuida do ranking.
 *
 * Fechamento: toda legislatura já terminada e ainda não `encerrada` é medida
 * com a janela exata, sem cache, a partir de `DIAS_FECHAMENTO_MINIMO` dias depois
 * do fim. O ranking congela quando duas coletas de dias seguidos dão o mesmo
 * hash, ou em `DIAS_FECHAMENTO_LIMITE` dias, com aviso. Congelar grava o
 * snapshot final, o arquivo permanente (ranking, CSV, painel de consulta e
 * manifesto), apura a edição do prêmio (que para em `apurada`) e avisa o
 * administrador. Nada fica pela metade: a linha só vira `encerrada` no último
 * passo, numa transação; antes disso um erro deixa `fechando` com `erro`.
 */
import { createHash } from 'node:crypto'
import type { Env, IdsScore } from '../types'
import type { AusenciaCeap } from './adm'
import type { PainelConsulta } from './consulta-publica'
import { atualizarPainelConsulta } from './consulta-publica'
import { getEleitoEmDaFonte } from './legis'
import {
  DIAS_COLETA_DIARIA_ABERTURA, DIAS_FECHAMENTO_LIMITE, DIAS_FECHAMENTO_MINIMO, HORAS_SNAPSHOT_RECENTE,
  JANELA_EXATA_NO_FECHAMENTO, agora, dataOficialDoPremio, diaBrasilia, hojeBrasilia, idEdicao, legislatura as legislaturaDe, legislaturaCorrente, mesesDaColeta, reguaVigente,
} from './legislatura'
import type { Legislatura } from './legislatura'
import { enviarEmail } from './newsletter'
import { esc } from './email-base'
import { chaveSnapshot } from './premiacao'
import { apurarEdicaoFinal } from './premiacao-edicoes'
import type { MudancaVencedor, ResultadoApuracaoFinal } from './premiacao-edicoes'
import { anotarScores, compararPorIds, mesesMinPosicaoDe } from './posicao'
import { computeRanking, getRankingSnapshot, persistRanking } from './ranking'
import { montarCsv } from './ranking-csv'

/** Primeira legislatura que o Observatório mede. */
const PRIMEIRA_LEGISLATURA = 57

export interface Coleta {
  /** Dia da coleta (AAAA-MM-DD, Brasília). */
  dia: string
  hash: string
  linhas: number
  /** Instante da coleta (ISO). */
  em: string
}

export interface OpcoesFechamento {
  /** Ensaio: deixa a coleta do fechamento ler e gravar o cache em disco. Ignorado em produção. */
  comCache?: boolean
  /** Pausa entre consultas do painel de voto e consulta (ms). */
  pausaConsultaMs?: number
}

/** Pontos de contato com o mundo de fora; os testes trocam por simulações. */
export interface Dependencias {
  /** Coleta da legislatura corrente (abertura): a mesma do cron semanal. */
  abertura(env: Env, leg: Legislatura): Promise<IdsScore[]>
  coletar(env: Env, leg: Legislatura, comCache: boolean, ausencia?: AusenciaCeap): Promise<IdsScore[]>
  painel(env: Env, pausaMs: number, leg: Legislatura): Promise<PainelConsulta>
  eleitoEm(env: Env, leg: Legislatura): Promise<Map<string, number>>
  apurar(env: Env, legislatura: number, snapshot: string): Promise<ResultadoApuracaoFinal>
  enviarEmail(env: Env, para: string, assunto: string, html: string, texto: string): Promise<{ ok: boolean; error?: string }>
}

export type AcaoLegislatura =
  | 'primeira-coleta' | 'coleta-de-abertura' | 'recente' | 'nada'
  | 'aguardando' | 'ja-coletado-hoje' | 'coletado' | 'congelada' | 'aviso-reenviado' | 'aviso-pendente' | 'erro'

export interface ResultadoLegislatura {
  legislatura: number
  acao: AcaoLegislatura
  detalhe?: string
}

export interface ResumoJob {
  abertura: ResultadoLegislatura
  fechamentos: ResultadoLegislatura[]
  /** Houve erro que o dono precisa ver (coleta falhou, passo do congelamento falhou). */
  comErro: boolean
}

// ---------------------------------------------------------------------------
// Coleta

/** KV de uma coleta só: o que se lê foi gravado nela mesma, nunca por outra rodada. */
function kvDeUmaColeta() {
  const m = new Map<string, unknown>()
  return {
    get: async (k: string) => (m.has(k) ? m.get(k)! : null),
    put: async (k: string, v: string) => { m.set(k, JSON.parse(v)) },
    delete: async (k: string) => { m.delete(k) },
    list: async () => ({ keys: [] }),
  }
}

/**
 * Mede a legislatura encerrada. Sem `comCache` nenhum cache de disco é lido ou
 * gravado: o cache consolidado e o de cada busca vivem até 8 dias e fariam duas
 * coletas saírem iguais por construção. Um cache em memória, novo a cada coleta,
 * só evita baixar duas vezes a mesma fonte dentro dela.
 */
export async function coletarLegislatura(
  env: Env, leg: Legislatura, comCache: boolean, ausencia?: AusenciaCeap,
): Promise<IdsScore[]> {
  const e: Env = comCache ? env : { ...env, SENADO_CACHE: kvDeUmaColeta() as unknown as Env['SENADO_CACHE'] }
  return computeRanking(e, { legislatura: leg.numero, janelaCompleta: JANELA_EXATA_NO_FECHAMENTO, ausenciaCeapUltimoAno: ausencia })
}

const DEPENDENCIAS: Dependencias = {
  abertura: (env, leg) => computeRanking(env, { legislatura: leg.numero }),
  coletar: coletarLegislatura,
  painel: atualizarPainelConsulta,
  eleitoEm: getEleitoEmDaFonte,
  apurar: apurarEdicaoFinal,
  enviarEmail,
}

/**
 * JSON com chaves em ordem alfabética em qualquer nível; `undefined` some.
 * Com `casas`, os números não inteiros são arredondados a essa quantidade de casas e as
 * listas só de textos saem em ordem alfabética: o resultado serve a hash que não pode
 * depender da ordem em que a fonte devolveu a lista nem de ruído de ponto flutuante.
 */
export function jsonCanonico(valor: unknown, casas?: number): string {
  const ordenar = (v: unknown): unknown => {
    if (typeof v === 'number' && casas !== undefined && Number.isFinite(v) && !Number.isInteger(v)) {
      const f = 10 ** casas
      return Math.round(v * f) / f
    }
    if (Array.isArray(v)) {
      const itens = v.map(ordenar)
      return casas !== undefined && itens.every((x) => typeof x === 'string') ? [...(itens as string[])].sort() : itens
    }
    if (v && typeof v === 'object') {
      return Object.fromEntries(
        Object.entries(v as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, x]) => [k, ordenar(x)]),
      )
    }
    return v
  }
  return JSON.stringify(ordenar(valor))
}

export const sha256 = (texto: string): string => createHash('sha256').update(texto, 'utf8').digest('hex')

/**
 * Hash da coleta: SHA-256 do ranking em JSON canônico, senadores por código.
 * Nenhum campo de `IdsScore` de legislatura encerrada depende do dia da coleta
 * (`dataCorte` da tramitação, meses e cargos param no fim da legislatura).
 */
export function hashDoRanking(scores: IdsScore[]): string {
  const ordenados = [...scores].sort((a, b) => (a.senadorCod < b.senadorCod ? -1 : a.senadorCod > b.senadorCod ? 1 : 0))
  return sha256(jsonCanonico(ordenados, CASAS_DO_HASH))
}

/** Casas decimais que contam no hash das coletas; o texto guardado no arquivo não é arredondado. */
const CASAS_DO_HASH = 6

// ---------------------------------------------------------------------------
// Datas e banco

function diasEntre(de: string, ate: string): number {
  return Math.round((Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / 86_400_000)
}

const NOMES_MES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']

/** `2027-02-21` vira "21 de fevereiro de 2027". */
export function dataPorExtenso(dia: string): string {
  const d = Number(dia.slice(8, 10))
  return `${d === 1 ? '1º' : d} de ${NOMES_MES[Number(dia.slice(5, 7)) - 1]} de ${dia.slice(0, 4)}`
}

interface LinhaLegislatura {
  numero: number
  status: 'aberta' | 'fechando' | 'encerrada'
  coletas: string | null
  aviso_em: string | null
  erro: string | null
  conclusao_aviso: string | null
  conclusao_avisada_em: string | null
}

async function lerLinha(env: Env, numero: number): Promise<LinhaLegislatura | null> {
  return env.SENADO_DB.prepare(
    `SELECT numero, status, coletas, aviso_em, erro, conclusao_aviso, conclusao_avisada_em FROM legislaturas WHERE numero = ?`,
  ).bind(numero).first<LinhaLegislatura>()
}

async function garantirLinha(env: Env, leg: Legislatura, status: 'aberta' | 'fechando'): Promise<LinhaLegislatura> {
  await env.SENADO_DB.prepare(
    `INSERT OR IGNORE INTO legislaturas (numero, inicio, fim, status) VALUES (?, ?, ?, ?)`,
  ).bind(leg.numero, leg.inicio, leg.fim, status).run()
  // Terminou a corrente: a linha `aberta` passa a `fechando`. `encerrada` nunca volta.
  if (status === 'fechando') {
    await env.SENADO_DB.prepare(`UPDATE legislaturas SET status = 'fechando' WHERE numero = ? AND status = 'aberta'`).bind(leg.numero).run()
  }
  return (await lerLinha(env, leg.numero))!
}

function lerColetas(linha: LinhaLegislatura): Coleta[] {
  if (!linha.coletas) return []
  const lista = JSON.parse(linha.coletas) as Coleta[]
  return [...lista].sort((a, b) => (a.dia < b.dia ? -1 : a.dia > b.dia ? 1 : 0))
}

async function gravarErro(env: Env, numero: number, erro: string | null): Promise<void> {
  await env.SENADO_DB.prepare(`UPDATE legislaturas SET erro = ? WHERE numero = ?`).bind(erro === null ? null : erro.slice(0, 500), numero).run()
}

const mensagem = (err: unknown): string => (err instanceof Error ? err.message : String(err))

// ---------------------------------------------------------------------------
// Abertura

/** A régua (fase e meses mínimos) do dia do snapshot é a de hoje? */
function mesmaRegua(leg: Legislatura, computedAt: string, hoje: string): boolean {
  const t = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(computedAt) ? computedAt : computedAt.replace(' ', 'T') + 'Z')
  if (Number.isNaN(t.getTime())) return false
  const a = reguaVigente(leg, diaBrasilia(t))
  const b = reguaVigente(leg, hoje)
  return a.fase === b.fase && a.mesesMinReferencia === b.mesesMinReferencia && a.mesesMinPosicao === b.mesesMinPosicao
}

/** Coleta de abertura da legislatura corrente (primeira coleta e repetição dos primeiros dias). */
export async function abrirLegislaturaCorrente(env: Env, deps: Dependencias = DEPENDENCIAS): Promise<ResultadoLegislatura> {
  const leg = legislaturaCorrente(env)
  const hoje = hojeBrasilia(env)
  const ultimo = await env.SENADO_DB.prepare(
    `SELECT MAX(computed_at) AS ts FROM ranking_snapshots WHERE legislatura = ?`,
  ).bind(leg.numero).first<{ ts: string | null }>()
  const ts = ultimo?.ts ?? null

  let acao: AcaoLegislatura
  if (!ts) {
    acao = 'primeira-coleta'
  } else if (diasEntre(leg.inicio, hoje) < DIAS_COLETA_DIARIA_ABERTURA) {
    const idade = agora(env).getTime() - Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(ts) ? ts : ts.replace(' ', 'T') + 'Z')
    if (idade >= 0 && idade < HORAS_SNAPSHOT_RECENTE * 3_600_000 && mesmaRegua(leg, ts, hoje)) return { legislatura: leg.numero, acao: 'recente' }
    acao = 'coleta-de-abertura'
  } else if (!mesmaRegua(leg, ts, hoje)) {
    // A régua mudou desde o último snapshot (7º, 13º ou 25º mês): coleta no dia da troca.
    acao = 'coleta-de-abertura'
  } else {
    return { legislatura: leg.numero, acao: 'nada' }
  }

  try {
    // Mesma coleta do cron semanal: usa o cache, que está quente ou é a primeira vez.
    const scores = await deps.abertura(env, leg)
    await persistRanking(env, scores, { legislatura: leg.numero })
    await garantirLinha(env, leg, 'aberta')
    console.log(`[fechamento] ${acao} da ${leg.rotulo}: ${scores.length} senadores`)
    return { legislatura: leg.numero, acao, detalhe: `${scores.length} senadores` }
  } catch (err) {
    console.error(`[fechamento] coleta de abertura da ${leg.rotulo} falhou:`, err)
    return { legislatura: leg.numero, acao: 'erro', detalhe: mensagem(err) }
  }
}

// ---------------------------------------------------------------------------
// Fechamento

/** Legislaturas já terminadas que ainda não estão `encerradas`, a mais antiga primeiro. */
async function pendentesDeFechamento(env: Env): Promise<Legislatura[]> {
  const corrente = legislaturaCorrente(env).numero
  const pendentes: Legislatura[] = []
  for (let n = PRIMEIRA_LEGISLATURA; n < corrente; n++) {
    const linha = await lerLinha(env, n)
    // Encerrada com o aviso de conclusão ainda por sair também volta: o envio se repete.
    if (linha?.status !== 'encerrada' || (linha.conclusao_aviso && !linha.conclusao_avisada_em)) pendentes.push(legislaturaDe(n))
  }
  return pendentes
}

type Motivo = 'duas-coletas-iguais' | 'limite-de-dias'

/** Fecha, se for a hora, a legislatura `leg` (já terminada). */
export async function fecharLegislatura(
  env: Env,
  leg: Legislatura,
  opcoes: OpcoesFechamento = {},
  deps: Dependencias = DEPENDENCIAS,
): Promise<ResultadoLegislatura> {
  const hoje = hojeBrasilia(env)
  const dias = diasEntre(leg.fim, hoje)
  const linha = await garantirLinha(env, leg, 'fechando')
  if (linha.status === 'encerrada') {
    if (linha.conclusao_aviso && !linha.conclusao_avisada_em) {
      const saiu = await enviarAvisoDeConclusao(env, leg.numero, JSON.parse(linha.conclusao_aviso) as Aviso, deps)
      return { legislatura: leg.numero, acao: saiu ? 'aviso-reenviado' : 'aviso-pendente' }
    }
    return { legislatura: leg.numero, acao: 'nada' }
  }
  if (dias < DIAS_FECHAMENTO_MINIMO) {
    return { legislatura: leg.numero, acao: 'aguardando', detalhe: `faltam ${DIAS_FECHAMENTO_MINIMO - dias} dia(s)` }
  }

  let coletas = lerColetas(linha)
  if (coletas.some((c) => c.dia === hoje) && !linha.erro) {
    return { legislatura: leg.numero, acao: 'ja-coletado-hoje' }
  }

  // Do 30º dia em diante o fechamento não espera mais pela cota de janeiro do último ano.
  const ausencia: AusenciaCeap = { aceitar: dias >= DIAS_FECHAMENTO_LIMITE, ocorreu: false }
  let scores: IdsScore[]
  try {
    scores = await deps.coletar(env, leg, Boolean(opcoes.comCache), ausencia)
    if (scores.length === 0) throw new Error('coleta sem nenhum senador')
    const semNota = scores.filter((s) => s.idsTotal === null).length
    if (semNota > 0) throw new Error(`${semNota} senador(es) sem nota na coleta`)
  } catch (err) {
    return registrarFalha(env, leg, linha, dias, mensagem(err), deps)
  }

  const hash = hashDoRanking(scores)
  coletas = [...coletas.filter((c) => c.dia !== hoje), { dia: hoje, hash, linhas: scores.length, em: agora(env).toISOString() }]
    .sort((a, b) => (a.dia < b.dia ? -1 : 1))
  await env.SENADO_DB.prepare(`UPDATE legislaturas SET coletas = ? WHERE numero = ?`).bind(JSON.stringify(coletas), leg.numero).run()

  const anterior = [...coletas].reverse().find((c) => c.dia < hoje)
  const iguais = Boolean(anterior && diasEntre(anterior.dia, hoje) === 1 && anterior.hash === hash)
  const noLimite = dias >= DIAS_FECHAMENTO_LIMITE
  if (!iguais && !noLimite) {
    await gravarErro(env, leg.numero, null)
    console.log(`[fechamento] ${leg.rotulo}: coleta de ${hoje} (${hash.slice(0, 12)}), ainda sem duas iguais em dias seguidos`)
    return { legislatura: leg.numero, acao: 'coletado', detalhe: hash.slice(0, 12) }
  }

  try {
    await congelar(env, leg, scores, coletas, iguais ? 'duas-coletas-iguais' : 'limite-de-dias', deps, opcoes, ausencia.ocorreu)
    return { legislatura: leg.numero, acao: 'congelada', detalhe: iguais ? 'duas coletas iguais' : 'limite de dias' }
  } catch (err) {
    return registrarFalha(env, leg, linha, dias, mensagem(err), deps)
  }
}

/** Grava o erro, mantém `fechando` e, a partir do limite, avisa o administrador uma vez. */
async function registrarFalha(
  env: Env, leg: Legislatura, linha: LinhaLegislatura, dias: number, erro: string, deps: Dependencias,
): Promise<ResultadoLegislatura> {
  console.error(`[fechamento] ${leg.rotulo} não fechou (dia ${dias} depois do fim): ${erro}`)
  await gravarErro(env, leg.numero, erro)
  if (dias >= DIAS_FECHAMENTO_LIMITE && !linha.aviso_em) {
    const aviso = avisoDeFalha(leg, hojeBrasilia(env), dias, erro)
    if (await avisarAdmin(env, aviso, deps)) {
      await env.SENADO_DB.prepare(`UPDATE legislaturas SET aviso_em = ? WHERE numero = ?`).bind(agora(env).toISOString(), leg.numero).run()
    }
  }
  return { legislatura: leg.numero, acao: 'erro', detalhe: erro }
}

/** Colunas da edição do prêmio que a apuração reescreve; guardadas para desfazer. */
const COLUNAS_EDICAO_APURADA = ['status', 'fonte', 'apuracao_json', 'apuracao_sha256', 'scores_json', 'emails_json', 'erro', 'apurado_em'] as const
type EstadoEdicao = Record<(typeof COLUNAS_EDICAO_APURADA)[number], string | null>

async function guardarEdicao(env: Env, id: string): Promise<EstadoEdicao | null> {
  return env.SENADO_DB.prepare(`SELECT ${COLUNAS_EDICAO_APURADA.join(', ')} FROM premiacao_edicoes WHERE id = ?`).bind(id).first<EstadoEdicao>()
}

async function restaurarEdicao(env: Env, id: string, antes: EstadoEdicao | null): Promise<void> {
  const estado: EstadoEdicao = antes ?? {
    status: 'rascunho', fonte: null, apuracao_json: null, apuracao_sha256: null, scores_json: null, emails_json: null, erro: null, apurado_em: null,
  }
  await env.SENADO_DB.prepare(
    `UPDATE premiacao_edicoes SET ${COLUNAS_EDICAO_APURADA.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`,
  ).bind(...COLUNAS_EDICAO_APURADA.map((c) => estado[c]), id).run()
}

/** Primeiro e último mês que a cota parlamentar soma no ranking final (a janela do fechamento). */
function janelaDaCota(leg: Legislatura): { de: string; ate: string } {
  const primeiro = leg.anos[0]
  const ultimo = leg.anos[leg.anos.length - 1]
  const [mesDe] = mesesDaColeta(leg, primeiro, true) ?? [1, 12]
  const [, mesAte] = mesesDaColeta(leg, ultimo, true) ?? [1, 12]
  return { de: `${NOMES_MES[mesDe - 1]} de ${primeiro}`, ate: `${NOMES_MES[mesAte - 1]} de ${ultimo}` }
}

/** Frase da janela da cota, igual no manifesto e no e-mail de conclusão. */
export function fraseDaCota(leg: Legislatura): string {
  const { de, ate } = janelaDaCota(leg)
  return `A cota parlamentar foi somada de ${de} a ${ate}.`
}

/** Frase quando a fonte ainda não tinha publicado a cota do último mês. */
export function fraseDaCotaNaoPublicada(leg: Legislatura): string {
  const { ate } = janelaDaCota(leg)
  return `A cota de ${ate} não tinha sido publicada pela fonte até o congelamento e foi tratada como zero para todos os senadores.`
}

/**
 * Ranking final: tudo o que depende da fonte (ano de eleição, painel de consulta) sai antes de
 * qualquer gravação; depois vêm o snapshot, as peças do arquivo, a apuração do prêmio e, por
 * último e numa transação, o status. Falha depois do snapshot o apaga e devolve a edição
 * do prêmio ao que era: nada fica órfão nem apurado sobre um snapshot que não é o final.
 */
async function congelar(
  env: Env,
  leg: Legislatura,
  scores: IdsScore[],
  coletas: Coleta[],
  motivo: Motivo,
  deps: Dependencias,
  opcoes: OpcoesFechamento,
  cotaNaoPublicada: boolean,
): Promise<void> {
  const hoje = hojeBrasilia(env)

  // 1. O que vem da rede, antes de gravar qualquer coisa.
  const eleitoEm = await deps.eleitoEm(env, leg)
  if (eleitoEm.size === 0) throw new Error('ano de eleição indisponível na fonte: o CSV sairia incompleto')
  const painel = JSON.stringify(await deps.painel(env, opcoes.pausaConsultaMs ?? 1500, leg))

  // 2. Snapshot final. `podarRankings` só o protege depois da linha `encerrada`, mas
  //    é sempre o mais recente da legislatura, e a poda guarda os recentes.
  const maxSnapshot = () => env.SENADO_DB.prepare(`SELECT MAX(computed_at) AS ts FROM ranking_snapshots WHERE legislatura = ?`)
    .bind(leg.numero).first<{ ts: string | null }>().then((r) => r?.ts ?? null)
  const antesDoSnapshot = await maxSnapshot()
  const edicaoId = idEdicao(leg)
  const edicaoAntes = await guardarEdicao(env, edicaoId)
  let apurou = false
  let nosso: string | null = null
  try {
    await persistRanking(env, scores, { legislatura: leg.numero })
    const depois = await maxSnapshot()
    nosso = depois !== antesDoSnapshot ? depois : null // gravado já, antes de qualquer conferência
    const snap = await getRankingSnapshot(env, undefined, leg.numero)
    if (!snap || snap.scores.length !== scores.length) throw new Error('snapshot final não confere com a coleta')

    // 3. Peças do arquivo, todas calculadas antes de gravar qualquer uma.
    const ranking = JSON.stringify({ legislatura: leg.numero, computedAt: snap.computedAt, metodologiaVersao: snap.metodologiaVersao, scores: snap.scores })
    const anotados = anotarScores(snap.scores, eleitoEm, mesesMinPosicaoDe(env, leg.numero))
    const csv = montarCsv(
      [
        ...anotados.filter((s) => s.posicao !== null).sort((a, b) => a.posicao! - b.posicao!),
        ...anotados.filter((s) => s.posicao === null).sort(compararPorIds),
      ],
      { computedAt: snap.computedAt, metodologiaVersao: snap.metodologiaVersao },
    )

    // 4. Prêmio (D4), o último passo antes da transação: reapura e para em `apurada`; se já aprovado ou divulgado, só compara.
    const apuracao = await deps.apurar(env, leg.numero, snap.computedAt)
    apurou = apuracao.resultado === 'apurada'

    const pecas = { ranking, csv, 'consulta-publica': painel }
    const manifesto = JSON.stringify({
      legislatura: leg.numero,
      fechadoEm: agora(env).toISOString(),
      motivo,
      janela: { inicio: leg.inicio, fim: leg.fim, janelaExata: JANELA_EXATA_NO_FECHAMENTO },
      cotaParlamentar: {
        descricao: fraseDaCota(leg),
        ultimoMesNaoPublicado: cotaNaoPublicada,
        ...(cotaNaoPublicada ? { observacao: fraseDaCotaNaoPublicada(leg) } : {}),
      },
      metodologiaVersao: snap.metodologiaVersao,
      snapshotFinal: snap.computedAt,
      senadores: snap.scores.length,
      coletas,
      arquivos: Object.fromEntries(Object.entries(pecas).map(([k, v]) => [k, { sha256: sha256(v), bytes: Buffer.byteLength(v, 'utf8') }])),
      premio: apuracao.resultado === 'apurada'
        ? { resultado: 'apurada', edicao: apuracao.edicao.id }
        : { resultado: 'comparada', edicao: apuracao.edicao.id, iguais: apuracao.iguais, mudancas: apuracao.mudancas.length },
    })
    const gravadoEm = agora(env).toISOString()
    const aviso = JSON.stringify(avisoDeConclusao(leg, hoje, motivo, apuracao, cotaNaoPublicada))

    // 5. Tudo ou nada: arquivo, ranking fixado para o prêmio e linha `encerrada` (com o aviso a enviar).
    const grava = env.SENADO_DB.prepare(
      `INSERT OR REPLACE INTO legislatura_arquivo (legislatura, chave, json, sha256, gravado_em) VALUES (?, ?, ?, ?, ?)`,
    )
    await env.SENADO_DB.batch([
      ...Object.entries({ ...pecas, manifesto }).map(([chave, texto]) => grava.bind(leg.numero, chave, texto, sha256(texto), gravadoEm)),
      env.SENADO_DB.prepare(
        `INSERT INTO premiacao_config (chave, valor, atualizado_em) VALUES (?, ?, ?)
         ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor, atualizado_em = excluded.atualizado_em`,
      ).bind(chaveSnapshot(leg.numero), snap.computedAt, gravadoEm),
      env.SENADO_DB.prepare(
        `UPDATE legislaturas
            SET status = 'encerrada', snapshot_final = ?, ranking_sha256 = ?, csv_sha256 = ?,
                metodologia_versao = ?, fechado_em = ?, erro = NULL, conclusao_aviso = ?, conclusao_avisada_em = NULL
          WHERE numero = ?`,
      ).bind(snap.computedAt, sha256(ranking), sha256(csv), snap.metodologiaVersao, gravadoEm, aviso, leg.numero),
    ])
    console.log(`[fechamento] ${leg.rotulo} encerrada em ${hoje} (${motivo}); snapshot final ${snap.computedAt}`)
  } catch (err) {
    // Desfaz o que este congelamento gravou; a próxima tentativa recomeça limpa.
    try {
      if (apurou) await restaurarEdicao(env, edicaoId, edicaoAntes)
      if (nosso) await env.SENADO_DB.prepare(`DELETE FROM ranking_snapshots WHERE legislatura = ? AND computed_at = ?`).bind(leg.numero, nosso).run()
    } catch (desfazer) {
      console.error(`[fechamento] ${leg.rotulo}: não consegui desfazer o congelamento que falhou:`, desfazer)
    }
    throw err
  }

  // 6. Aviso. Se não sair, a legislatura segue encerrada (o dado está certo) e o job reenvia nas execuções seguintes.
  const linha = await lerLinha(env, leg.numero)
  if (linha?.conclusao_aviso) await enviarAvisoDeConclusao(env, leg.numero, JSON.parse(linha.conclusao_aviso) as Aviso, deps)
}

/** Envia o aviso de conclusão e, se saiu, marca `conclusao_avisada_em`. */
async function enviarAvisoDeConclusao(env: Env, numero: number, aviso: Aviso, deps: Dependencias): Promise<boolean> {
  const saiu = await avisarAdmin(env, aviso, deps).catch((err) => {
    console.error('[fechamento] envio do aviso de conclusão falhou:', err)
    return false
  })
  if (saiu) {
    await env.SENADO_DB.prepare(`UPDATE legislaturas SET conclusao_avisada_em = ? WHERE numero = ?`).bind(agora(env).toISOString(), numero).run()
  }
  return saiu
}

// ---------------------------------------------------------------------------
// E-mails ao administrador

interface Aviso { assunto: string; paragrafos: string[] }

const LINK_PREMIACAO = 'https://observasenado.org/admin/premiacao/'

const rotuloLeg = (leg: Legislatura): string => `${leg.numero}ª Legislatura`

function avisoDeConclusao(leg: Legislatura, hoje: string, motivo: Motivo, apuracao: ResultadoApuracaoFinal, cotaNaoPublicada: boolean): Aviso {
  const A = rotuloLeg(leg)
  const abertura = `O fechamento automático da ${A} terminou em ${dataPorExtenso(hoje)}.`
  const congelado = motivo === 'duas-coletas-iguais'
    ? `O ranking final, com os registros até ${dataPorExtenso(leg.fim)}, está congelado.`
    : `O ranking final, com os registros até ${dataPorExtenso(leg.fim)}, está congelado no prazo limite de ${DIAS_FECHAMENTO_LIMITE} dias depois do fim da legislatura, sem que duas coletas em dias seguidos dessem o mesmo resultado. O Senado pode ter lançado registros depois da última coleta.`
  const cota = cotaNaoPublicada ? `${fraseDaCota(leg)} ${fraseDaCotaNaoPublicada(leg)}` : fraseDaCota(leg)
  const rodape = 'Observatório do Senado'
  const oficial = dataOficialDoPremio(leg)

  if (apuracao.resultado === 'apurada') {
    return {
      assunto: motivo === 'duas-coletas-iguais'
        ? `Ranking final da ${A} congelado; prêmio ainda não aprovado`
        : `Ranking final da ${A} congelado sem duas coletas iguais; prêmio ainda não aprovado`,
      paragrafos: [
        abertura,
        congelado,
        cota,
        `O prêmio da ${A} conta os registros até ${dataPorExtenso(oficial)}, data oficial do prêmio, e ainda não foi aprovado. A apuração gravada agora usa o ranking final e serve só de conferência: no painel, apure de novo, para o sistema recalcular com o corte na data oficial, e então aprove:\n${LINK_PREMIACAO}`,
        'O sistema ainda não divulgou o resultado nem enviou nada aos vencedores. A aprovação trava o resultado e emite um certificado por vencedor.',
        rodape,
      ],
    }
  }

  const divulgada = apuracao.edicao.status === 'divulgada'
  const aprovada = divulgada ? 'divulgada' : 'aprovada'
  const aprovado = divulgada ? 'divulgado' : 'aprovado'
  const parte = apuracao.mudancas.length === 0
    ? `Os vencedores do ranking final são os mesmos da edição já ${aprovada}: ${apuracao.iguais} categoria(s) conferem e nada precisa ser feito.`
    : `A edição do prêmio da ${A} já estava ${aprovada}, e o ranking final dá resultado diferente em ${apuracao.mudancas.length} categoria(s):\n${apuracao.mudancas.map(descreverMudanca).join('\n')}`
  return {
    assunto: apuracao.mudancas.length === 0
      ? `Ranking final da ${A} congelado; prêmio já ${aprovado} confere`
      : `Ranking final da ${A} congelado; prêmio já ${aprovado} difere do ranking final`,
    paragrafos: [
      abertura,
      congelado,
      cota,
      parte,
      ...(apuracao.mudancas.length === 0 ? [] : [
        `O prêmio conta os registros até ${dataPorExtenso(oficial)}, data oficial do prêmio, e o ranking final inclui o que veio depois: a diferença é esperada e não muda o resultado ${aprovado}. O sistema não alterou a edição nem os certificados. O painel fica em:\n${LINK_PREMIACAO}`,
      ]),
      rodape,
    ],
  }
}

function descreverMudanca(m: MudancaVencedor): string {
  const ref = (v: MudancaVencedor['atual']) => (v ? `${v.nome} (${v.valor})` : 'sem vencedor')
  return `- ${m.titulo}: na edição, ${ref(m.atual)}; no ranking final, ${ref(m.novo)}`
}

function avisoDeFalha(leg: Legislatura, hoje: string, dias: number, erro: string): Aviso {
  const A = rotuloLeg(leg)
  return {
    assunto: `Fechamento da ${A} falhando; ranking final ainda não foi congelado`,
    paragrafos: [
      `O fechamento automático da ${A} não conseguiu concluir em ${dataPorExtenso(hoje)}, ${dias} dias depois do fim da legislatura.`,
      `Motivo: ${erro}`,
      'O job tenta de novo todo dia e este aviso não se repete. Enquanto o ranking final não congelar, o arquivo da legislatura segue marcado como em fechamento no site.',
      'Observatório do Senado',
    ],
  }
}

/** Envia ao administrador. Sem destinatário ou chave, registra no log e segue. */
async function avisarAdmin(env: Env, aviso: Aviso, deps: Dependencias): Promise<boolean> {
  const para = env.ADMIN_PREVIEW_EMAIL
  if (!para) {
    console.warn(`[fechamento] sem ADMIN_PREVIEW_EMAIL: aviso não enviado (${aviso.assunto})`)
    return false
  }
  const texto = aviso.paragrafos.join('\n\n')
  const html = aviso.paragrafos.map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('')
  const r = await deps.enviarEmail(env, para, aviso.assunto, html, texto)
  if (!r.ok) console.error(`[fechamento] aviso ao administrador não saiu (${aviso.assunto}): ${r.error ?? 'erro desconhecido'}`)
  return r.ok
}

// ---------------------------------------------------------------------------
// Job

/** O que o job diário faz: abertura da corrente e fechamento das pendentes. */
export async function executarJob(
  env: Env,
  opcoes: OpcoesFechamento = {},
  deps: Dependencias = DEPENDENCIAS,
): Promise<ResumoJob> {
  if (opcoes.comCache && env.ENVIRONMENT === 'production') {
    console.warn('[fechamento] --com-cache ignorado em produção: a coleta do fechamento nunca lê cache')
    opcoes = { ...opcoes, comCache: false }
  }
  const abertura = await abrirLegislaturaCorrente(env, deps)
  const fechamentos: ResultadoLegislatura[] = []
  for (const leg of await pendentesDeFechamento(env)) {
    try {
      fechamentos.push(await fecharLegislatura(env, leg, opcoes, deps))
    } catch (err) {
      console.error(`[fechamento] ${leg.rotulo}: erro inesperado:`, err)
      await gravarErro(env, leg.numero, mensagem(err)).catch(() => {})
      fechamentos.push({ legislatura: leg.numero, acao: 'erro', detalhe: mensagem(err) })
    }
  }
  return { abertura, fechamentos, comErro: abertura.acao === 'erro' || fechamentos.some((f) => f.acao === 'erro') }
}
