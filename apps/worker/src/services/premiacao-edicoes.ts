import type { Env, IdsScore } from '../types'
import { getSenadorList } from './legis'
import {
  agora,
  dataOficialDoPremio,
  hojeBrasilia,
  idEdicao,
  legislatura as legislaturaDe,
  legislaturaCorrente,
  prefixoCertificado,
} from './legislatura'
import { CALCULO_COMPARAVEL_DESDE } from './posicao'
import type { Periodo } from './legis'
import { computeRanking, getRankingSnapshot, listSnapshots } from './ranking'
import {
  apurarScores,
  recorteDaLegislatura,
  reguaLegislatura,
  REGUA_ANO,
  NOMES_UF,
} from './premiacao'
import type { CategoriaApurada, EixoId, IndicadorBruto, Premiacao, Premiado, Regua } from './premiacao'
import { assinarCertificado, segredoCertificado, sha256Hex } from './assinatura'

/**
 * Edições do Prêmio Observatório do Senado.
 *
 * Duas famílias, ambas com as mesmas 39 categorias e o IDS recalculado no período da edição:
 *  - `leg<N>` (ex.: `leg57`): do início da legislatura ao último dia de novembro do último ano inteiro;
 *  - `leg<N>-<ano>` (ex.: `leg57-2025`): um ano legislativo, até o último dia de novembro dele.
 * O último dia de novembro é a data oficial do prêmio (`dataOficialDoPremio`): registro posterior não conta.
 * Antes dela, a edição da legislatura só tem prévia, sobre o ranking semanal mais recente.
 *
 * Fluxo: rascunho → (apurando) → apurada → aprovada → divulgada.
 * Até aprovar, dá para reapurar quantas vezes for preciso. Aprovar trava o
 * resultado (guardado com hash) e emite um certificado por vencedor. Divulgar
 * torna o resultado público; antes disso, só o admin e quem tem o código de um
 * certificado veem alguma coisa. Depois de aprovar, `emitirPodio` acrescenta os
 * certificados do 2º e do 3º lugar do Grande Prêmio, sem mexer nos demais.
 */

export type TipoEdicao = 'legislatura' | 'ano'
export type StatusEdicao = 'rascunho' | 'apurando' | 'apurada' | 'aprovada' | 'divulgada'

/** Primeira legislatura que o IDS mede. */
const PRIMEIRA_LEGISLATURA = 57

export interface DefinicaoEdicao {
  id: string
  tipo: TipoEdicao
  legislatura: number
  ano?: number
  /** "57ª Legislatura (2023–2027)", "Ano Legislativo 2025" */
  titulo: string
  /** Linha de apoio do certificado. */
  subtitulo: string
  /** Completa a descrição do Grande Prêmio. */
  recorte: string
  periodo: Periodo
  regua: Regua
  /** Prefixo dos códigos de certificado: "L57", "A25". */
  prefixo: string
}

const MESES_POR_EXTENSO = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']

/** "1º de fevereiro de 2023" a partir de AAAA-MM-DD. */
function diaPorExtenso(dia: string): string {
  const d = Number(dia.slice(8, 10))
  return `${d === 1 ? '1º' : d} de ${MESES_POR_EXTENSO[Number(dia.slice(5, 7)) - 1]} de ${dia.slice(0, 4)}`
}

/**
 * Definição de uma edição. Título, período, régua e prefixo saem da legislatura
 * (`legislatura(n)`); nada é fixo na 57ª. As edições anuais são as dos quatro
 * primeiros anos civis (o quinto é só janeiro); o primeiro começa no início da
 * legislatura, e não em 1º de janeiro. Todo período termina na data oficial do
 * prêmio, o último dia de novembro.
 */
export function definirEdicao(
  tipo: TipoEdicao,
  numero: number,
  ano?: number,
): DefinicaoEdicao {
  if (!Number.isInteger(numero) || numero < PRIMEIRA_LEGISLATURA) {
    throw new EdicaoInvalida(`a ${numero}ª Legislatura não é medida pelo IDS (a primeira é a ${PRIMEIRA_LEGISLATURA}ª)`)
  }
  const leg = legislaturaDe(numero)
  if (tipo === 'legislatura') {
    const fim = dataOficialDoPremio(leg)
    return {
      id: idEdicao(leg),
      tipo,
      legislatura: numero,
      titulo: `${numero}ª Legislatura (${leg.anos[0]}–${leg.anos[leg.anos.length - 1]})`,
      subtitulo: `Edição da Legislatura · registros de ${diaPorExtenso(leg.inicio)} a ${diaPorExtenso(fim)}`,
      recorte: recorteDaLegislatura(numero),
      periodo: { inicio: leg.inicio, fim },
      regua: reguaLegislatura(numero),
      prefixo: prefixoCertificado(leg),
    }
  }
  const anosDaEdicao = leg.anos.slice(0, -1)
  if (!ano || !anosDaEdicao.includes(ano)) {
    throw new EdicaoInvalida(`ano legislativo inválido para a ${numero}ª Legislatura: ${ano}`)
  }
  const ordinal = ano - leg.anos[0] + 1
  // O ano civil, aparado no início da legislatura: janeiro do primeiro ano ainda é da anterior.
  const inicio = `${ano}-01-01` < leg.inicio ? leg.inicio : `${ano}-01-01`
  return {
    id: idEdicao(leg, ano),
    tipo,
    legislatura: numero,
    ano,
    titulo: `Ano Legislativo ${ano}`,
    subtitulo: `${ordinal}ª Sessão Legislativa da ${numero}ª Legislatura`,
    recorte: `do ano legislativo de ${ano}`,
    periodo: { inicio, fim: dataOficialDoPremio(leg, ano) },
    regua: REGUA_ANO,
    prefixo: `A${String(ano).slice(2)}`,
  }
}

/** Todas as edições de uma legislatura: a dela e uma por ano legislativo. */
function edicoesDaLegislatura(numero: number): DefinicaoEdicao[] {
  return [
    definirEdicao('legislatura', numero),
    ...legislaturaDe(numero).anos.slice(0, -1).map((ano) => definirEdicao('ano', numero, ano)),
  ]
}

/**
 * Edições que o seletor do admin pode criar: as da legislatura corrente e as da
 * imediatamente anterior (o prêmio dela só sai depois do fechamento). Edições de
 * legislaturas futuras não existem. Quem já foi divulgada fica de fora (o admin
 * não a recria, e `GET /admin/edicoes` já a lista entre as criadas).
 */
export async function edicoesPossiveis(env: Env): Promise<DefinicaoEdicao[]> {
  const corrente = legislaturaCorrente(env).numero
  const numeros = [corrente - 1, corrente].filter((n) => n >= PRIMEIRA_LEGISLATURA)
  const { results } = await env.SENADO_DB.prepare(
    `SELECT id FROM premiacao_edicoes WHERE status = 'divulgada'`,
  ).all<{ id: string }>().catch(() => ({ results: [] as { id: string }[] }))
  const divulgadas = new Set((results ?? []).map((r) => r.id))
  return numeros.flatMap(edicoesDaLegislatura).filter((d) => !divulgadas.has(d.id))
}

/**
 * Definição pelo id (`leg58`, `leg58-2027`), sem relógio. Só vale id no formato
 * que `definirEdicao` produz.
 */
export function definicaoPorId(id: string): DefinicaoEdicao {
  const m = /^leg(\d+)(?:-(\d{4}))?$/.exec(id)
  if (!m) throw new EdicaoInvalida(`edição desconhecida: ${id}`)
  const def = m[2] ? definirEdicao('ano', Number(m[1]), Number(m[2])) : definirEdicao('legislatura', Number(m[1]))
  if (def.id !== id) throw new EdicaoInvalida(`edição desconhecida: ${id}`)
  return def
}

export class EdicaoInvalida extends Error {
  constructor(msg: string) {
    super(msg)
    this.name = 'EdicaoInvalida'
  }
}

// ─── Persistência ───────────────────────────────────────────────────────────

interface EdicaoRow {
  id: string
  tipo: TipoEdicao
  legislatura: number
  ano: number | null
  titulo: string
  periodo_inicio: string
  periodo_fim: string
  status: StatusEdicao
  fonte: string | null
  apuracao_json: string | null
  apuracao_sha256: string | null
  scores_json?: string | null
  erro: string | null
  criado_em: string
  apurado_em: string | null
  aprovado_em: string | null
  divulgado_em: string | null
}

export interface Edicao {
  id: string
  tipo: TipoEdicao
  legislatura: number
  ano?: number
  titulo: string
  subtitulo: string
  periodo: Periodo
  /** O período ainda não acabou: o resultado mede um ano (ou legislatura) incompleto. */
  periodoEmCurso: boolean
  status: StatusEdicao
  fonte: string | null
  apuracaoSha256: string | null
  erro: string | null
  criadoEm: string
  apuradoEm: string | null
  aprovadoEm: string | null
  divulgadoEm: string | null
  regua: Regua
}

function toEdicao(env: Env, r: EdicaoRow): Edicao {
  const def = definicaoPorId(r.id)
  return {
    id: r.id,
    tipo: r.tipo,
    legislatura: r.legislatura,
    ano: r.ano ?? undefined,
    titulo: r.titulo,
    subtitulo: def.subtitulo,
    periodo: { inicio: r.periodo_inicio, fim: r.periodo_fim },
    periodoEmCurso: hojeBrasilia(env) <= r.periodo_fim,
    // Um 'apurando' sem job vivo é resto de reinício do serviço.
    status: r.status === 'apurando' && !emAndamento.has(r.id) ? 'rascunho' : r.status,
    fonte: r.fonte,
    apuracaoSha256: r.apuracao_sha256,
    erro:
      r.status === 'apurando' && !emAndamento.has(r.id)
        ? 'a apuração foi interrompida (serviço reiniciado); apure de novo'
        : r.erro,
    criadoEm: r.criado_em,
    apuradoEm: r.apurado_em,
    aprovadoEm: r.aprovado_em,
    divulgadoEm: r.divulgado_em,
    regua: def.regua,
  }
}

const COLUNAS_EDICAO = `id, tipo, legislatura, ano, titulo, periodo_inicio, periodo_fim,
  status, fonte, apuracao_json, apuracao_sha256, erro, criado_em, apurado_em,
  aprovado_em, divulgado_em`

async function lerEdicao(env: Env, id: string): Promise<EdicaoRow | null> {
  return env.SENADO_DB.prepare(
    `SELECT ${COLUNAS_EDICAO} FROM premiacao_edicoes WHERE id = ?`,
  )
    .bind(id)
    .first<EdicaoRow>()
}

export async function listarEdicoes(env: Env): Promise<Edicao[]> {
  const { results } = await env.SENADO_DB.prepare(
    `SELECT ${COLUNAS_EDICAO} FROM premiacao_edicoes ORDER BY periodo_fim DESC, tipo`,
  ).all<EdicaoRow>()
  return (results ?? []).map((r) => toEdicao(env, r))
}

export async function obterEdicao(
  env: Env,
  id: string,
): Promise<{ edicao: Edicao; apuracao: Premiacao | null } | null> {
  const row = await lerEdicao(env, id)
  if (!row) return null
  return {
    edicao: toEdicao(env, row),
    apuracao: row.apuracao_json ? (JSON.parse(row.apuracao_json) as Premiacao) : null,
  }
}

/** Scores usados na apuração — o ranking completo do período, para auditoria. */
export async function obterScores(env: Env, id: string): Promise<IdsScore[] | null> {
  const row = await env.SENADO_DB.prepare(
    `SELECT scores_json FROM premiacao_edicoes WHERE id = ?`,
  )
    .bind(id)
    .first<{ scores_json: string | null }>()
  return row?.scores_json ? (JSON.parse(row.scores_json) as IdsScore[]) : null
}

export async function criarEdicao(env: Env, id: string): Promise<Edicao> {
  const def = definicaoPorId(id)
  if (def.legislatura > legislaturaCorrente(env).numero) {
    throw new EdicaoInvalida(`a ${def.legislatura}ª Legislatura ainda não começou`)
  }
  await env.SENADO_DB.prepare(
    `INSERT OR IGNORE INTO premiacao_edicoes
       (id, tipo, legislatura, ano, titulo, periodo_inicio, periodo_fim, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'rascunho')`,
  )
    .bind(def.id, def.tipo, def.legislatura, def.ano ?? null, def.titulo,
      def.periodo.inicio, def.periodo.fim)
    .run()
  return toEdicao(env, (await lerEdicao(env, id))!)
}

// ─── Apuração ───────────────────────────────────────────────────────────────

/** Jobs vivos neste processo. A apuração anual leva minutos (cache frio). */
const emAndamento = new Set<string>()

/** E-mail oficial de um vencedor, lido do cadastro do Senado na apuração. */
export interface EmailGuardado {
  email: string
  /** Forma oficial de tratamento ("Senador", "Senadora"), lida junto. */
  tratamento?: string
  /** Quando o cadastro foi lido (ISO). */
  lidoEm: string
  /** A aprovação usou este valor porque o cadastro já não trazia o senador. */
  usadoNaAprovacao?: boolean
}
export type EmailsGuardados = Record<string, EmailGuardado>

/** E-mails guardados na última apuração da edição (nunca vão para a resposta pública). */
export async function lerEmailsGuardados(env: Env, id: string): Promise<EmailsGuardados> {
  try {
    const row = await env.SENADO_DB.prepare(`SELECT emails_json FROM premiacao_edicoes WHERE id = ?`)
      .bind(id)
      .first<{ emails_json: string | null }>()
    return row?.emails_json ? (JSON.parse(row.emails_json) as EmailsGuardados) : {}
  } catch {
    return {}
  }
}

/**
 * Lê o cadastro dos vencedores e junta ao que já estava guardado: quem o cadastro
 * traz é atualizado, quem já saiu dele mantém o que foi lido antes. Falha da
 * fonte não derruba a apuração.
 */
async function colherEmails(env: Env, def: DefinicaoEdicao, apuracao: Premiacao, anteriores: EmailsGuardados): Promise<EmailsGuardados> {
  const cadastro = await getSenadorList(env, legislaturaDe(def.legislatura)).catch((err) => {
    console.warn(`[premiacao] cadastro indisponível para guardar e-mails de ${def.id}:`, (err as Error).message)
    return null
  })
  const lidoEm = agora(env).toISOString()
  const guardados: EmailsGuardados = {}
  for (const cat of apuracao.categorias) {
    const cod = cat.vencedor.senadorCod
    if (cod in guardados) continue
    const oficial = cadastro?.find((s) => s.codigo === cod)
    const email = oficial?.email?.trim()
    if (email) guardados[cod] = { email, tratamento: oficial?.formaTratamento, lidoEm }
    else if (anteriores[cod]) guardados[cod] = { ...anteriores[cod], usadoNaAprovacao: undefined }
  }
  return guardados
}

/**
 * Apura e grava. Falha restaura o status anterior (reapuração que falha não apaga
 * a apuração anterior) e relança o erro.
 */
async function rodarApuracao(
  env: Env,
  id: string,
  opts: { snapshot?: string },
  statusAnterior: StatusEdicao,
): Promise<Premiacao> {
  try {
    const def = definicaoPorId(id)
    const { apuracao, scores, fonte } = await apurar(env, def, opts)
    const json = JSON.stringify(apuracao)
    const emails = await colherEmails(env, def, apuracao, await lerEmailsGuardados(env, id))
    await env.SENADO_DB.prepare(
      `UPDATE premiacao_edicoes
          SET status = 'apurada', fonte = ?, apuracao_json = ?, apuracao_sha256 = ?,
              scores_json = ?, emails_json = ?, erro = NULL, apurado_em = ?,
              periodo_inicio = ?, periodo_fim = ?
        WHERE id = ?`,
    )
      // O período gravado é sempre o da apuração guardada: a aprovação confere os dois.
      .bind(fonte, json, await sha256Hex(json), JSON.stringify(scores), JSON.stringify(emails),
        agora(env).toISOString(), def.periodo.inicio, def.periodo.fim, id)
      .run()
    console.log(`[premiacao] ${id} apurada (${apuracao.categorias.length} categorias)`)
    return apuracao
  } catch (err) {
    console.error(`[premiacao] apuração de ${id} falhou:`, err)
    await env.SENADO_DB.prepare(
      `UPDATE premiacao_edicoes SET status = ?, erro = ? WHERE id = ?`,
    )
      .bind(statusAnterior, String((err as Error).message ?? err).slice(0, 500), id)
      .run()
    throw err
  } finally {
    emAndamento.delete(id)
  }
}

/**
 * Dispara a apuração em segundo plano e volta na hora.
 *
 * O túnel corta requisições longas, e a edição recalcula o IDS do período.
 * O admin acompanha pelo status da edição (`apurando` → `apurada`). Não aceita
 * escolher ranking guardado: passada a data oficial, só o recálculo conta os
 * registros até ela (antes dela, a edição da legislatura mostra a prévia do ranking semanal).
 */
export async function iniciarApuracao(
  env: Env,
  id: string,
): Promise<Edicao> {
  const row = await lerEdicao(env, id)
  if (!row) throw new EdicaoInvalida(`edição ${id} não existe`)
  if (row.status === 'aprovada' || row.status === 'divulgada') {
    throw new EdicaoInvalida('edição já aprovada; cancele a aprovação para reapurar')
  }
  if (emAndamento.has(id)) throw new EdicaoInvalida('apuração já em andamento')

  const statusAnterior: StatusEdicao = row.apuracao_json ? 'apurada' : 'rascunho'
  emAndamento.add(id)
  await env.SENADO_DB.prepare(
    `UPDATE premiacao_edicoes SET status = 'apurando', erro = NULL WHERE id = ?`,
  )
    .bind(id)
    .run()

  void rodarApuracao(env, id, {}, statusAnterior).catch(() => {})

  return toEdicao(env, (await lerEdicao(env, id))!)
}

export interface MudancaVencedor {
  categoriaId: string
  titulo: string
  atual: { senadorCod: string; nome: string; valor: number } | null
  novo: { senadorCod: string; nome: string; valor: number } | null
}

export type ResultadoApuracaoFinal =
  | { resultado: 'apurada'; edicao: Edicao }
  | { resultado: 'comparada'; edicao: Edicao; snapshot: string; iguais: number; mudancas: MudancaVencedor[] }

/** Compara os vencedores de duas apurações da mesma edição, por categoria. */
export function compararVencedores(atual: Premiacao, nova: Premiacao): { iguais: number; mudancas: MudancaVencedor[] } {
  const cat = (p: Premiacao) => new Map(p.categorias.map((c) => [c.id, c]))
  const a = cat(atual)
  const n = cat(nova)
  const ref = (c: CategoriaApurada | undefined) => c ? { senadorCod: c.vencedor.senadorCod, nome: c.vencedor.nome, valor: c.vencedor.valor } : null
  let iguais = 0
  const mudancas: MudancaVencedor[] = []
  for (const id of new Set([...a.keys(), ...n.keys()])) {
    const x = a.get(id)
    const y = n.get(id)
    if (x && y && x.vencedor.senadorCod === y.vencedor.senadorCod) iguais++
    else mudancas.push({ categoriaId: id, titulo: (y ?? x)!.titulo, atual: ref(x), novo: ref(y) })
  }
  return { iguais, mudancas }
}

/**
 * Conferência do prêmio no fechamento de uma legislatura encerrada. O prêmio conta os
 * registros até a data oficial (30 de novembro) e deve estar aprovado antes do fim da
 * legislatura: com a edição `aprovada` ou `divulgada` (decisão D4), não reapura nem grava
 * nada e devolve a comparação com os vencedores que o snapshot final daria.
 *
 * Se a edição ainda não foi aprovada, cria a que faltar e grava a apuração sobre o snapshot
 * final, parando em `apurada`. É só reserva para o admin ver: `aprovarEdicao` recusa apuração
 * vinda de ranking guardado, e o admin apura de novo (com o corte na data oficial) antes de aprovar.
 */
export async function apurarEdicaoFinal(
  env: Env,
  legislatura: number,
  snapshot: string,
): Promise<ResultadoApuracaoFinal> {
  const def = definirEdicao('legislatura', legislatura)
  const fimDaLegislatura = legislaturaDe(legislatura).fim
  if (fimDaLegislatura >= hojeBrasilia(env)) {
    throw new EdicaoInvalida(`a ${legislatura}ª Legislatura ainda não terminou (fim em ${fimDaLegislatura})`)
  }
  await criarEdicao(env, def.id)
  const row = (await lerEdicao(env, def.id))!
  if (row.status === 'aprovada' || row.status === 'divulgada') {
    const { apuracao } = await apurar(env, def, { snapshot })
    const atual = JSON.parse(row.apuracao_json!) as Premiacao
    return {
      resultado: 'comparada',
      edicao: toEdicao(env, row),
      snapshot,
      ...compararVencedores(atual, apuracao),
    }
  }
  if (emAndamento.has(def.id)) throw new EdicaoInvalida('apuração já em andamento')
  const statusAnterior: StatusEdicao = row.apuracao_json ? 'apurada' : 'rascunho'
  emAndamento.add(def.id)
  await env.SENADO_DB.prepare(`UPDATE premiacao_edicoes SET status = 'apurando', erro = NULL WHERE id = ?`).bind(def.id).run()
  await rodarApuracao(env, def.id, { snapshot }, statusAnterior)
  return { resultado: 'apurada', edicao: toEdicao(env, (await lerEdicao(env, def.id))!) }
}

async function apurar(
  env: Env,
  def: DefinicaoEdicao,
  opts: { snapshot?: string },
): Promise<{ apuracao: Premiacao; scores: IdsScore[]; fonte: string }> {
  const apuradoEm = agora(env).toISOString()
  // Ranking guardado só em dois casos: a conferência do fechamento (`apurarEdicaoFinal`, que
  // informa o snapshot) e a prévia antes da data oficial, quando o período ainda corre e vale o
  // ranking semanal. Passada a data oficial, a edição recalcula o IDS só com os registros até ela.
  if (def.tipo === 'legislatura' && (opts.snapshot || hojeBrasilia(env) <= def.periodo.fim)) {
    // O ranking é sempre o da legislatura da edição, nunca o da corrente.
    const doperiodo = await listSnapshots(env, def.legislatura)
    // Sem snapshot pedido: o mais recente que passe no piso de sanidade.
    let alvo = opts.snapshot
    if (alvo) {
      if (!doperiodo.some((s) => s.computedAt === alvo)) {
        throw new Error(`snapshot ${alvo} não existe na ${def.legislatura}ª Legislatura`)
      }
    } else {
      const aptos = doperiodo.filter((s) => s.total >= def.regua.minLinhas)
      if (aptos.length === 0) throw new Error('nenhum snapshot do ranking passa no piso de linhas')
      alvo = aptos[0].computedAt
    }
    const snap = await getRankingSnapshot(env, alvo, def.legislatura)
    if (!snap) throw new Error(`snapshot ${alvo} não existe`)
    const apuracao = apurarScores(snap.scores, {
      edicao: def.id,
      legislatura: def.legislatura,
      recorte: def.recorte,
      snapshot: snap.computedAt,
      congelado: true,
      regua: def.regua,
      apuradoEm,
    })
    return { apuracao, scores: snap.scores, fonte: `snapshot:${snap.computedAt}` }
  }

  const calculadoEm = apuradoEm
  const scores = await computeRanking(env, {
    legislatura: def.legislatura,
    periodo: { ...def.periodo, mesesMinReferencia: def.regua.mesesMinReferencia },
  })
  const apuracao = apurarScores(scores, {
    edicao: def.id,
    legislatura: def.legislatura,
    ano: def.ano,
    recorte: def.recorte,
    snapshot: calculadoEm,
    congelado: true,
    regua: def.regua,
    apuradoEm,
  })
  return { apuracao, scores, fonte: `calculo:${calculadoEm}` }
}

// ─── Aprovação e certificados ───────────────────────────────────────────────

/** Conteúdo impresso no certificado. Imutável depois de emitido. */
export interface DadosCertificado {
  codigo: string
  edicao: {
    id: string
    tipo: TipoEdicao
    titulo: string
    subtitulo: string
    periodo: Periodo
    apuracaoSha256: string
    metodologiaVersao?: string
    /** Data em que a apuração rodou. Ausente nos certificados emitidos antes de dez/2026. */
    apuradoEm?: string
  }
  categoria: {
    id: string
    eixo: EixoId
    titulo: string
    descricao: string
    /** "Brasil", "Região Nordeste", "Bahia", "Tema: CEAP". */
    ambito: string
    concorrentes: number
  }
  /** Colocação no Grande Prêmio (2 ou 3). Ausente no certificado de quem venceu a categoria. */
  posicao?: number
  senador: {
    codigo: string
    nome: string
    /** Forma oficial do Senado: "Senador", "Senadora". */
    tratamento: string
    partido: string
    uf: string
  }
  idsTotal: number
  valor: number
  indicador: IndicadorBruto
  houveDesempate: boolean
  /** YYYY-MM-DD, data da emissão: a da aprovação ou, no 2º e no 3º lugar, a da emissão complementar. */
  emitidoEm: string
}

/** "Destaque Nordeste" para quem venceu; "2º lugar no Grande Prêmio" para quem ficou no pódio. */
export function tituloDoReconhecimento(d: DadosCertificado): string {
  return d.posicao ? `${d.posicao}º lugar no ${d.categoria.titulo}` : d.categoria.titulo
}

export interface Certificado {
  codigo: string
  edicaoId: string
  categoriaId: string
  senadorCod: string
  dados: DadosCertificado
  pdfSha256: string | null
  pdfGerado: boolean
  emitidoEm: string
  email: string | null
  emailOficial: string | null
  enviadoEm: string | null
  envios: number
  envioErro: string | null
  revogadoEm: string | null
  motivoRevogacao: string | null
}

interface CertRow {
  codigo: string
  edicao_id: string
  categoria_id: string
  senador_cod: string
  dados_json: string
  assinatura: string
  pdf_sha256: string | null
  tem_pdf: number
  emitido_em: string
  email: string | null
  email_oficial: string | null
  enviado_em: string | null
  envios: number
  envio_erro: string | null
  revogado_em: string | null
  motivo_revogacao: string | null
}

const COLUNAS_CERT = `codigo, edicao_id, categoria_id, senador_cod, dados_json, assinatura,
  pdf_sha256, (pdf_base64 IS NOT NULL) AS tem_pdf, emitido_em, email, email_oficial,
  enviado_em, envios, envio_erro, revogado_em, motivo_revogacao`

function toCert(r: CertRow): Certificado {
  return {
    codigo: r.codigo,
    edicaoId: r.edicao_id,
    categoriaId: r.categoria_id,
    senadorCod: r.senador_cod,
    dados: JSON.parse(r.dados_json) as DadosCertificado,
    pdfSha256: r.pdf_sha256,
    pdfGerado: Boolean(r.tem_pdf),
    emitidoEm: r.emitido_em,
    email: r.email,
    emailOficial: r.email_oficial,
    enviadoEm: r.enviado_em,
    envios: r.envios ?? 0,
    envioErro: r.envio_erro,
    revogadoEm: r.revogado_em,
    motivoRevogacao: r.motivo_revogacao,
  }
}

/** Crockford base32 sem I, L, O, U: legível em voz alta e no papel. */
const ALFABETO = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'

function blocoAleatorio(n: number): string {
  const bytes = new Uint8Array(n)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (b) => ALFABETO[b & 31]).join('')
}

/** Ex.: OS-L57-7K3M-Q9XA. 40 bits aleatórios: inviável de adivinhar. */
function novoCodigo(prefixo: string): string {
  return `OS-${prefixo}-${blocoAleatorio(4)}-${blocoAleatorio(4)}`
}

/** Normaliza o que a pessoa digitou: caixa, espaços, O→0, I/L→1. */
export function normalizarCodigo(bruto: string): string {
  const partes = bruto.toUpperCase().replace(/\s+/g, '').split('-')
  if (partes.length !== 4) return partes.join('-')
  // Só os blocos aleatórios: o prefixo (L57, A25) tem letras de verdade.
  for (const i of [2, 3]) {
    partes[i] = partes[i].replace(/O/g, '0').replace(/[IL]/g, '1')
  }
  return partes.join('-')
}

function ambito(cat: CategoriaApurada): string {
  if (cat.eixo === 'grande_premio') return 'Nacional'
  if (cat.eixo === 'regional') return `Região ${cat.titulo.replace('Destaque ', '')}`
  if (cat.eixo === 'estadual') return cat.uf ? NOMES_UF[cat.uf] ?? cat.uf : cat.titulo
  return 'Temático'
}

/** Conteúdo impresso no certificado de um vencedor ou de outro premiado do pódio. Serve à emissão e à minuta. */
export function dadosDoCertificado(
  def: DefinicaoEdicao,
  apuracao: Premiacao,
  sha: string,
  cat: CategoriaApurada,
  formaTratamento: string | undefined,
  codigo: string,
  emitidoEm: string,
  v: Premiado = cat.vencedor,
): DadosCertificado {
  const noPodio = v.posicao > 1
  return {
    codigo,
    edicao: {
      id: def.id,
      tipo: def.tipo,
      titulo: def.titulo,
      subtitulo: def.subtitulo,
      periodo: def.periodo,
      apuracaoSha256: sha,
      metodologiaVersao: apuracao.metodologiaVersao,
      apuradoEm: apuracao.apuradoEm,
    },
    categoria: {
      id: cat.id,
      eixo: cat.eixo,
      titulo: cat.titulo,
      descricao: cat.descricao,
      ambito: ambito(cat),
      concorrentes: cat.elegiveis,
    },
    ...(noPodio ? { posicao: v.posicao } : {}),
    senador: {
      codigo: v.senadorCod,
      nome: v.nome,
      tratamento: formaTratamento ?? 'Senador(a)',
      partido: v.partido,
      uf: v.uf,
    },
    idsTotal: v.idsTotal,
    valor: v.valor,
    indicador: v.indicador,
    houveDesempate: noPodio
      ? cat.podio.some((p) => p.senadorCod !== v.senadorCod && p.valor === v.valor)
      : cat.houveDesempate,
    emitidoEm,
  }
}

/**
 * Aprova a apuração: trava o resultado e emite um certificado por vencedor.
 *
 * O e-mail pré-preenchido é o institucional publicado pelo Senado; o admin
 * pode trocá-lo antes de enviar. O tratamento ("Senador"/"Senadora") também
 * vem do cadastro oficial, nunca do nome.
 */
export async function aprovarEdicao(env: Env, id: string): Promise<Edicao> {
  const atual = await obterEdicao(env, id)
  if (!atual) throw new EdicaoInvalida(`edição ${id} não existe`)
  if (atual.edicao.status !== 'apurada' || !atual.apuracao) {
    throw new EdicaoInvalida(`só uma edição apurada pode ser aprovada (status: ${atual.edicao.status})`)
  }
  if ((atual.edicao.apuradoEm ?? '') < CALCULO_COMPARAVEL_DESDE) {
    throw new EdicaoInvalida('apuração anterior à correção do cálculo de 22/12/2026: apure de novo antes de aprovar')
  }
  const def = definicaoPorId(id)
  // Passada a data oficial, só vale a apuração recalculada com os registros até ela.
  if (hojeBrasilia(env) > def.periodo.fim && atual.edicao.fonte?.startsWith('snapshot:')) {
    throw new EdicaoInvalida(`esta apuração veio de um ranking guardado, sem o corte na data oficial (${def.periodo.fim}): apure de novo antes de aprovar`)
  }
  if (atual.edicao.periodo.inicio !== def.periodo.inicio || atual.edicao.periodo.fim !== def.periodo.fim) {
    throw new EdicaoInvalida(`a apuração guardada é de outro período (até ${atual.edicao.periodo.fim}); apure de novo para contar os registros até ${def.periodo.fim}`)
  }
  const apuracao = atual.apuracao
  const sha = atual.edicao.apuracaoSha256!

  // Cadastro oficial: e-mail e forma de tratamento. A lista do período não
  // importa aqui; quem venceu está na coorte da legislatura. Se o cadastro já
  // não traz o senador (saiu do exercício) ou a fonte falhou, vale o que a
  // apuração guardou.
  const cadastro = new Map(
    (await getSenadorList(env, legislaturaDe(def.legislatura)).catch(() => [])).map((s) => [s.codigo, s]),
  )
  const guardados = await lerEmailsGuardados(env, id)
  const usados = new Set<string>()

  const emitidoEm = hojeBrasilia(env)
  const stmts = []
  for (const cat of apuracao.categorias) {
    const v = cat.vencedor
    const oficial = cadastro.get(v.senadorCod)
    const guardado = guardados[v.senadorCod]
    const codigo = novoCodigo(def.prefixo)
    const tratamento = oficial?.formaTratamento ?? guardado?.tratamento
    const dados = dadosDoCertificado(def, apuracao, sha, cat, tratamento, codigo, emitidoEm)
    const json = JSON.stringify(dados)
    const doCadastro = oficial?.email?.trim() || null
    const email = doCadastro || guardado?.email || null
    if (!doCadastro && guardado?.email) usados.add(v.senadorCod)
    stmts.push(
      env.SENADO_DB.prepare(
        `INSERT INTO premiacao_certificados
           (codigo, edicao_id, categoria_id, senador_cod, dados_json, assinatura,
            emitido_em, email, email_oficial)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(codigo, id, cat.id, v.senadorCod, json,
        await assinarCertificado(segredoCertificado(env), codigo, json), emitidoEm, email, email),
    )
  }
  if (usados.size > 0) {
    const marcados: EmailsGuardados = { ...guardados }
    for (const cod of usados) marcados[cod] = { ...marcados[cod], usadoNaAprovacao: true }
    stmts.push(
      env.SENADO_DB.prepare(`UPDATE premiacao_edicoes SET emails_json = ? WHERE id = ?`)
        .bind(JSON.stringify(marcados), id),
    )
  }
  stmts.push(
    env.SENADO_DB.prepare(
      `UPDATE premiacao_edicoes SET status = 'aprovada', aprovado_em = ? WHERE id = ?`,
    ).bind(agora(env).toISOString(), id),
  )
  for (const s of stmts) await s.run()
  return toEdicao(env, (await lerEdicao(env, id))!)
}

export interface EmissaoDoPodio {
  /** Códigos criados agora. */
  emitidos: string[]
  /** Códigos que já existiam: rodar de novo não emite outro. */
  existentes: string[]
}

/**
 * Emissão complementar: certificados do 2º e do 3º lugar do Grande Prêmio de uma
 * edição já aprovada ou divulgada. Só acrescenta linhas. O resultado travado, o
 * hash dele e os certificados dos vencedores não mudam.
 *
 * A coluna `categoria_id` guarda `grande_premio:2` e `grande_premio:3`: a unicidade
 * por edição e categoria impede emitir a mesma colocação duas vezes. Destinatário e
 * tratamento são os do certificado que o senador já tem na edição; sem nenhum, os
 * do cadastro oficial.
 */
export async function emitirPodio(env: Env, id: string): Promise<EmissaoDoPodio> {
  const row = await lerEdicao(env, id)
  if (!row) throw new EdicaoInvalida(`edição ${id} não existe`)
  if ((row.status !== 'aprovada' && row.status !== 'divulgada') || !row.apuracao_json) {
    throw new EdicaoInvalida(`o 2º e o 3º lugar só recebem certificado depois da aprovação (status: ${row.status})`)
  }
  const sha = await sha256Hex(row.apuracao_json)
  if (sha !== row.apuracao_sha256) throw new EdicaoInvalida('o resultado guardado não confere com o hash da aprovação')
  const def = definicaoPorId(id)
  const apuracao = JSON.parse(row.apuracao_json) as Premiacao
  const gp = apuracao.categorias.find((c) => c.eixo === 'grande_premio')
  if (!gp) throw new EdicaoInvalida('a edição não tem Grande Prêmio')

  const certs = await listarCertificados(env, id)
  const emissao: EmissaoDoPodio = { emitidos: [], existentes: [] }
  const emitidoEm = hojeBrasilia(env)
  let cadastro: Awaited<ReturnType<typeof getSenadorList>> | null = null
  for (const premiado of gp.podio.filter((p) => p.posicao > 1)) {
    const categoriaId = `${gp.id}:${premiado.posicao}`
    const existente = certs.find((c) => c.categoriaId === categoriaId)
    if (existente) {
      emissao.existentes.push(existente.codigo)
      continue
    }
    const outro = certs.find((c) => c.senadorCod === premiado.senadorCod)
    if (!outro) cadastro ??= await getSenadorList(env, legislaturaDe(def.legislatura)).catch(() => [])
    const oficial = outro ? undefined : cadastro?.find((s) => s.codigo === premiado.senadorCod)
    const tratamento = outro?.dados.senador.tratamento ?? oficial?.formaTratamento
    if (!tratamento) {
      throw new EdicaoInvalida(`o cadastro do Senado não trouxe a forma de tratamento de ${premiado.nome}; tente de novo`)
    }
    const emailOficial = outro?.emailOficial ?? (oficial?.email?.trim() || null)
    const codigo = novoCodigo(def.prefixo)
    const json = JSON.stringify(dadosDoCertificado(def, apuracao, sha, gp, tratamento, codigo, emitidoEm, premiado))
    const r = await env.SENADO_DB.prepare(
      `INSERT INTO premiacao_certificados
         (codigo, edicao_id, categoria_id, senador_cod, dados_json, assinatura,
          emitido_em, email, email_oficial)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (edicao_id, categoria_id) DO NOTHING`,
    )
      .bind(codigo, id, categoriaId, premiado.senadorCod, json,
        await assinarCertificado(segredoCertificado(env), codigo, json), emitidoEm,
        outro?.email ?? emailOficial, emailOficial)
      .run()
    if (r.meta?.changes) emissao.emitidos.push(codigo)
    // Outro pedido emitiu a mesma colocação entre a leitura e a gravação: vale o que ficou no banco.
    else emissao.existentes.push((await listarCertificados(env, id)).find((c) => c.categoriaId === categoriaId)!.codigo)
  }
  return emissao
}

/**
 * Desfaz a aprovação, apagando os certificados. Só enquanto nenhum saiu por
 * e-mail: certificado entregue não some, se revoga.
 */
export async function cancelarAprovacao(env: Env, id: string): Promise<Edicao> {
  const row = await lerEdicao(env, id)
  if (!row || row.status !== 'aprovada') {
    throw new EdicaoInvalida('só uma edição aprovada e não divulgada pode ter a aprovação cancelada')
  }
  const enviados = await env.SENADO_DB.prepare(
    `SELECT COUNT(*) AS n FROM premiacao_certificados WHERE edicao_id = ? AND enviado_em IS NOT NULL`,
  )
    .bind(id)
    .first<{ n: number }>()
  if ((enviados?.n ?? 0) > 0) {
    throw new EdicaoInvalida(
      `${enviados!.n} certificado(s) já enviados; revogue-os individualmente em vez de cancelar`,
    )
  }
  await env.SENADO_DB.prepare(`DELETE FROM premiacao_certificados WHERE edicao_id = ?`).bind(id).run()
  await env.SENADO_DB.prepare(
    `UPDATE premiacao_edicoes SET status = 'apurada', aprovado_em = NULL WHERE id = ?`,
  )
    .bind(id)
    .run()
  return toEdicao(env, (await lerEdicao(env, id))!)
}

/** Divulga (ou recolhe) o resultado público de uma edição aprovada. */
export async function definirDivulgacao(env: Env, id: string, divulgar: boolean): Promise<Edicao> {
  const row = await lerEdicao(env, id)
  if (!row) throw new EdicaoInvalida(`edição ${id} não existe`)
  const esperado: StatusEdicao = divulgar ? 'aprovada' : 'divulgada'
  if (row.status !== esperado) {
    throw new EdicaoInvalida(
      divulgar ? 'só uma edição aprovada pode ser divulgada' : 'a edição não está divulgada',
    )
  }
  await env.SENADO_DB.prepare(
    `UPDATE premiacao_edicoes SET status = ?, divulgado_em = ? WHERE id = ?`,
  )
    .bind(divulgar ? 'divulgada' : 'aprovada', divulgar ? agora(env).toISOString() : null, id)
    .run()
  return toEdicao(env, (await lerEdicao(env, id))!)
}

export async function listarCertificados(env: Env, edicaoId: string): Promise<Certificado[]> {
  const { results } = await env.SENADO_DB.prepare(
    `SELECT ${COLUNAS_CERT} FROM premiacao_certificados WHERE edicao_id = ? ORDER BY rowid`,
  )
    .bind(edicaoId)
    .all<CertRow>()
  return (results ?? []).map(toCert)
}

export async function obterCertificado(env: Env, codigo: string): Promise<Certificado | null> {
  const row = await env.SENADO_DB.prepare(
    `SELECT ${COLUNAS_CERT} FROM premiacao_certificados WHERE codigo = ?`,
  )
    .bind(codigo)
    .first<CertRow>()
  return row ? toCert(row) : null
}

export const EMAIL_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

/** Define o destinatário de todos os certificados do senador na edição. */
export async function definirEmail(
  env: Env,
  edicaoId: string,
  senadorCod: string,
  email: string,
): Promise<number> {
  const limpo = email.trim()
  if (limpo && (!EMAIL_VALIDO.test(limpo) || limpo.length > 200)) {
    throw new EdicaoInvalida(`e-mail inválido: ${limpo}`)
  }
  const r = await env.SENADO_DB.prepare(
    `UPDATE premiacao_certificados SET email = ? WHERE edicao_id = ? AND senador_cod = ?`,
  )
    .bind(limpo || null, edicaoId, senadorCod)
    .run()
  return r.meta?.changes ?? 0
}

export async function revogarCertificado(env: Env, codigo: string, motivo: string): Promise<void> {
  if (!motivo.trim()) throw new EdicaoInvalida('informe o motivo da revogação')
  const r = await env.SENADO_DB.prepare(
    `UPDATE premiacao_certificados SET revogado_em = ?, motivo_revogacao = ?
      WHERE codigo = ? AND revogado_em IS NULL`,
  )
    .bind(agora(env).toISOString(), motivo.trim().slice(0, 300), codigo)
    .run()
  if (!r.meta?.changes) throw new EdicaoInvalida('certificado inexistente ou já revogado')
}

export async function registrarEnvio(
  env: Env,
  codigos: string[],
  resultado: { ok: boolean; erro?: string },
): Promise<void> {
  for (const codigo of codigos) {
    await env.SENADO_DB.prepare(
      resultado.ok
        ? `UPDATE premiacao_certificados
              SET enviado_em = ?, envios = envios + 1, envio_erro = NULL WHERE codigo = ?`
        : `UPDATE premiacao_certificados SET envio_erro = ? WHERE codigo = ?`,
    )
      .bind(resultado.ok ? agora(env).toISOString() : (resultado.erro ?? 'falha'), codigo)
      .run()
  }
}

// ─── PDF guardado ───────────────────────────────────────────────────────────

/** PDF já emitido, se houver. O hash publicado na verificação é o deste arquivo. */
export async function lerPdf(env: Env, codigo: string): Promise<Uint8Array | null> {
  const row = await env.SENADO_DB.prepare(
    `SELECT pdf_base64 FROM premiacao_certificados WHERE codigo = ?`,
  )
    .bind(codigo)
    .first<{ pdf_base64: string | null }>()
  return row?.pdf_base64 ? new Uint8Array(Buffer.from(row.pdf_base64, 'base64')) : null
}

export async function guardarPdf(env: Env, codigo: string, pdf: Uint8Array): Promise<string> {
  const sha = await sha256Hex(pdf)
  await env.SENADO_DB.prepare(
    `UPDATE premiacao_certificados SET pdf_base64 = ?, pdf_sha256 = ?
      WHERE codigo = ? AND pdf_base64 IS NULL`,
  )
    .bind(Buffer.from(pdf).toString('base64'), sha, codigo)
    .run()
  return sha
}

// ─── Verificação pública ────────────────────────────────────────────────────

export interface Verificacao {
  codigo: string
  situacao: 'valido' | 'revogado' | 'adulterado'
  motivoRevogacao?: string
  revogadoEm?: string
  emitidoEm: string
  edicao: DadosCertificado['edicao'] & { divulgada: boolean }
  categoria: DadosCertificado['categoria']
  /** Colocação no Grande Prêmio (2 ou 3). Ausente para quem venceu a categoria. */
  posicao?: number
  senador: Omit<DadosCertificado['senador'], 'codigo'>
  idsTotal: number
  indicador: IndicadorBruto
  pdfSha256: string | null
}

/**
 * O que qualquer pessoa vê ao conferir um código. Só os dados impressos no
 * próprio certificado: nada de e-mail, pódio ou outros vencedores.
 */
export async function verificarCertificado(env: Env, bruto: string): Promise<Verificacao | null> {
  const codigo = normalizarCodigo(bruto)
  const row = await env.SENADO_DB.prepare(
    `SELECT c.codigo, c.dados_json, c.assinatura, c.pdf_sha256, c.emitido_em,
            c.revogado_em, c.motivo_revogacao, e.status AS status_edicao
       FROM premiacao_certificados c
       JOIN premiacao_edicoes e ON e.id = c.edicao_id
      WHERE c.codigo = ?`,
  )
    .bind(codigo)
    .first<{
      codigo: string
      dados_json: string
      assinatura: string
      pdf_sha256: string | null
      emitido_em: string
      revogado_em: string | null
      motivo_revogacao: string | null
      status_edicao: StatusEdicao
    }>()
  if (!row) return null

  const integro =
    (await assinarCertificado(segredoCertificado(env), row.codigo, row.dados_json)) === row.assinatura
  const d = JSON.parse(row.dados_json) as DadosCertificado
  return {
    codigo: row.codigo,
    situacao: !integro ? 'adulterado' : row.revogado_em ? 'revogado' : 'valido',
    motivoRevogacao: row.motivo_revogacao ?? undefined,
    revogadoEm: row.revogado_em ?? undefined,
    emitidoEm: row.emitido_em,
    edicao: { ...d.edicao, divulgada: row.status_edicao === 'divulgada' },
    categoria: d.categoria,
    posicao: d.posicao,
    senador: {
      nome: d.senador.nome,
      tratamento: d.senador.tratamento,
      partido: d.senador.partido,
      uf: d.senador.uf,
    },
    idsTotal: d.idsTotal,
    indicador: d.indicador,
    pdfSha256: row.pdf_sha256,
  }
}

/** Resultado público: só de edições divulgadas. */
export async function edicaoDivulgada(
  env: Env,
  id: string,
): Promise<{ edicao: Edicao; apuracao: Premiacao } | null> {
  const r = await obterEdicao(env, id)
  if (!r || r.edicao.status !== 'divulgada' || !r.apuracao) return null
  return { edicao: r.edicao, apuracao: r.apuracao }
}
