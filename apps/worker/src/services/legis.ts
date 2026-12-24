import type {
  Env,
  Senador,
  RawDimensions,
  SenadorStatus,
  Confianca,
  SenadorAfastado,
} from '../types'
import { lerCacheComRetorno } from './cache-legislatura'
import { avaliarAutorias, corteProposicoes } from './processos'
import { resumirAutorias } from './proposicoes'
import { comMemoria } from './memoria'
import {
  anosDaColeta, dataOficialDoPremio, eleitoEm, hojeBrasilia, legislatura, legislaturaCorrente, mesesDecorridos, MESES_REGUA_NOTA, periodoDaLegislatura,
} from './legislatura'
import type { Legislatura } from './legislatura'

const CACHE_TTL_SECONDS = 6 * 60 * 60 // 6h

/** A fonte deixa a sigla vazia, ou escreve "S/Partido", para quem está sem partido. */
export function nomePartido(sigla: unknown): string {
  const s = String(sigla ?? '').trim()
  return !s || s === 'S/Partido' ? 'Sem partido' : s
}

/**
 * Recorte de tempo dentro de uma legislatura, para apurar um ano legislativo
 * isolado (premiação anual). Sem período, todas as funções seguem medindo a
 * legislatura inteira, exatamente como o ranking semanal sempre mediu.
 */
export interface Periodo {
  /** YYYY-MM-DD, inclusive. */
  inicio: string
  /** YYYY-MM-DD, inclusive. */
  fim: string
}

/**
 * Opções de coleta que o ranking repassa à fonte. `janelaCompleta` inclui o
 * último ano civil da legislatura (só janeiro): é o que o fechamento usa; o
 * ranking semanal não o pede e soma o mesmo de sempre.
 */
export interface OpcoesColeta {
  periodo?: Periodo
  janelaCompleta?: boolean
}

/** Anos civis que a coleta soma (discursos, apartes e CEAP são anuais). */
export function anosDoPeriodo(env: Env, leg: Legislatura, opcoes: OpcoesColeta = {}): number[] {
  return anosDaColeta(leg, hojeBrasilia(env), opcoes)
}

/** Sufixo das chaves de cache que dependem da legislatura (`:L57`). */
export const sufixoLeg = (leg: Legislatura): string => `:L${leg.numero}`

/**
 * Mínimo de meses em exercício na legislatura para entrar na população de
 * referência das notas. Abaixo disso o parlamentar continua no ranking, com
 * score calculado contra essa distribuição. Para disputar o prêmio a régua é
 * outra: MESES_MIN_VITORIA (24), em premiacao.ts.
 *
 * 12 meses = um ano legislativo completo. Com o valor atual são 82 elegíveis
 * de 104 que exerceram o mandato; deixa de fora suplentes de passagem
 * relâmpago (3–4 meses) e os recém-empossados de 2026.
 */
export const MESES_MIN_PREMIO = MESES_REGUA_NOTA

/**
 * O parâmetro é `dataInicio`. Com outro nome a API não reclama: devolve só os 30
 * dias antes de `dataFim` nos discursos e o histórico inteiro nos apartes.
 */
export function urlPronunciamentos(base: string, codigo: string, tipo: 'discursos' | 'apartes', ano: number): string {
  return `${base}/senador/${encodeURIComponent(codigo)}/${tipo}.json?dataInicio=${ano}0101&dataFim=${ano}1231`
}

/** O `v2` descarta o cache gravado com o parâmetro errado. */
export const chavePronunciamentos = (codigo: string, tipo: 'discursos' | 'apartes', ano: number) =>
  `legis:${codigo}:${tipo}:v2:${ano}`

/** Conta cada pronunciamento uma vez e só dentro da janela, mesmo que a fonte devolva a mais. */
export function contarPronunciamentos(respostas: unknown[], caminho: string[], dentro: (data: string) => boolean): number {
  const vistos = new Set<string>()
  for (const r of respostas) {
    for (const item of extractList(r as Record<string, unknown>, caminho) as Record<string, unknown>[]) {
      if (dentro(String(item.DataPronunciamento ?? '').slice(0, 10))) vistos.add(String(item.CodigoPronunciamento))
    }
  }
  return vistos.size
}

function valores(resultados: PromiseSettledResult<unknown>[], oQue: string): unknown[] {
  return resultados.map((r) => {
    if (r.status !== 'fulfilled' || !r.value) throw new Error(`falha ao coletar ${oQue}`)
    return r.value
  })
}

async function cachedFetch(
  env: Env,
  cacheKey: string,
  url: string,
): Promise<unknown> {
  const cached = await lerCacheComRetorno(env, cacheKey, CACHE_TTL_SECONDS)
  if (cached !== null) return cached

  const RETRY_DELAYS_MS = [0, 500, 1500]
  let lastErr: unknown = null
  for (const delay of RETRY_DELAYS_MS) {
    if (delay > 0) await new Promise((r) => setTimeout(r, delay))
    try {
      const res = await fetch(url, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(30_000),
      })
      if (res.status >= 400 && res.status < 500 && res.status !== 429) {
        throw new Error(`LEGIS fetch failed: ${url} → ${res.status}`)
      }
      if (!res.ok) {
        lastErr = new Error(`LEGIS fetch transient: ${url} → ${res.status}`)
        continue
      }
      const data = await res.json()
      await env.SENADO_CACHE.put(cacheKey, JSON.stringify(data), {
        expirationTtl: CACHE_TTL_SECONDS,
      })
      return data
    } catch (err) {
      lastErr = err
    }
  }
  throw lastErr ?? new Error(`LEGIS fetch failed: ${url}`)
}

function exerciciosArray(mand: Record<string, unknown>): Record<string, unknown>[] {
  const exercicios = mand?.Exercicios as Record<string, unknown> | undefined
  if (!exercicios) return []
  const lst = exercicios?.Exercicio
  return (Array.isArray(lst) ? lst : lst ? [lst] : []) as Record<string, unknown>[]
}

/**
 * Normaliza as duas formas em que a API entrega mandatos e devolve só os que
 * tocam a legislatura:
 *   - `lista/atual.json` → `Mandato` (objeto único, o mandato corrente)
 *   - `lista/legislatura/<N>.json` → `Mandatos.Mandato` (array com o histórico
 *     inteiro do parlamentar, inclusive mandatos de legislaturas antigas)
 *
 * Filtrar por número de legislatura aqui é o que impede a regressão do commit
 * 11e9e8e: Carlos Fávaro carrega um mandato 56→57 cujo exercício terminou em
 * 2020, e sem esse corte o mandato velho contamina o cálculo do atual.
 */
function mandatosDaLegislatura(
  parlamentar: Record<string, unknown>,
  leg: Legislatura,
): Record<string, unknown>[] {
  const single = parlamentar?.Mandato as Record<string, unknown> | undefined
  const multi = (parlamentar?.Mandatos as Record<string, unknown>)?.Mandato
  const brutos = (
    Array.isArray(multi) ? multi : multi ? [multi] : single ? [single] : []
  ) as Record<string, unknown>[]

  return brutos.filter((m) => {
    // Mandato de 8 anos aparece como Primeira+Segunda legislatura; basta uma bater
    const legs = [
      'PrimeiraLegislaturaDoMandato',
      'SegundaLegislaturaDoMandato',
    ].map((k) => String((m?.[k] as Record<string, unknown>)?.NumeroLegislatura ?? ''))
    if (legs.some((n) => n === String(leg.numero))) return true
    // Sem número de legislatura: só o `Mandato` corrente do atual.json cai aqui
    return legs.every((n) => n === '')
  })
}

/**
 * Ano da eleição da cadeira, por código de senador, a partir da lista da
 * legislatura: a primeira legislatura do mandato que toca `leg` diz o ano
 * (56 = eleito em 2018, 57 = 2022). Suplente herda o da cadeira porque o mandato
 * dele na fonte traz as mesmas legislaturas do titular.
 */
export function eleitoEmDaLista(data: unknown, leg: Legislatura): Map<string, number> {
  const mapa = new Map<string, number>()
  const lista = ((data as Record<string, unknown>)?.ListaParlamentarLegislatura as Record<string, unknown>)
  const parl = (lista?.Parlamentares as Record<string, unknown>)?.Parlamentar
  for (const p of (Array.isArray(parl) ? parl : parl ? [parl] : []) as Record<string, unknown>[]) {
    const cod = String((p?.IdentificacaoParlamentar as Record<string, unknown>)?.CodigoParlamentar ?? '')
    if (!cod) continue
    for (const m of mandatosDaLegislatura(p, leg)) {
      const n = Number((m?.PrimeiraLegislaturaDoMandato as Record<string, unknown>)?.NumeroLegislatura)
      // Mandato de 8 anos: a primeira legislatura é a anterior; de 4, a própria.
      if (n === leg.numero - 1 || n === leg.numero) { mapa.set(cod, eleitoEm(n)); break }
    }
  }
  return mapa
}

/** Lista da legislatura (`exercicio=S`): quem tomou posse em algum mandato dela. */
const chaveListaLegislatura = (leg: Legislatura) => `legis:senadores:lista${sufixoLeg(leg)}`
const urlListaLegislatura = (env: Env, leg: Legislatura) =>
  `${env.LEGIS_BASE_URL}/senador/lista/legislatura/${leg.numero}.json?exercicio=S`

// Uma memória por legislatura: o mapa de uma não serve à outra.
const eleitoEmEmMemoria = new Map<number, ReturnType<typeof comMemoria<Map<string, number>>>>()

/** Falha ou demora da fonte não é erro: devolve o último mapa bom, ou vazio, e o campo `eleitoEm` fica ausente. */
export async function getEleitoEm(env: Env, leg: Legislatura = legislaturaCorrente(env)): Promise<Map<string, number>> {
  let memoria = eleitoEmEmMemoria.get(leg.numero)
  if (!memoria) {
    memoria = comMemoria(
      async (e: Env) => eleitoEmDaLista(await cachedFetch(e, chaveListaLegislatura(leg), urlListaLegislatura(e, leg)), leg),
      { validadeMs: 6 * 3600_000, esperaMs: 1500, treguaMs: 60_000 },
    )
    eleitoEmEmMemoria.set(leg.numero, memoria)
  }
  return (await memoria(env)) ?? new Map()
}

/**
 * Ano da eleição lido direto da fonte, sem o prazo de rota pública de `getEleitoEm`:
 * o job de fechamento prefere esperar a gravar um CSV sem a coluna. Falha da fonte é erro.
 */
export async function getEleitoEmDaFonte(env: Env, leg: Legislatura): Promise<Map<string, number>> {
  return eleitoEmDaLista(await cachedFetch(env, chaveListaLegislatura(leg), urlListaLegislatura(env, leg)), leg)
}

export interface ResumoExercicio {
  /** Meses efetivamente em exercício dentro da janela da legislatura (mín. 1). */
  meses: number
  dataInicio: string
  /** Última DataFim de exercício — só preenchida para quem já saiu. */
  dataFim?: string
  emExercicio: boolean
  /** Houve ao menos um exercício real dentro da janela da legislatura. */
  temExercicio: boolean
  participacao: string
}

/**
 * Soma os meses efetivamente em exercício durante a legislatura e diz se o mandato
 * segue aberto. Trata uniforme titulares afastados/retornados (Renan Filho:
 * licenciado virou ministro e voltou), suplentes alternantes (Jussara Lima:
 * 4 exercícios desde 2023-02-06) e mandatos encerrados (Jorge Seif).
 *
 * A janela fecha no fim da legislatura: depois dele ninguém acumula mais
 * meses, de modo que o ranking do prêmio congela sozinho.
 */
function resumoExercicio(
  env: Env,
  parlamentar: Record<string, unknown>,
  leg: Legislatura,
  janela: Periodo = periodoDaLegislatura(leg),
): ResumoExercicio {
  const hoje = hojeBrasilia(env)
  const limite = hoje < janela.fim ? hoje : janela.fim
  // Janela já fechada: mandato que correu até o último dia dela (`DataFim >= fim`,
  // como o das cadeiras que acabam com a legislatura) segue "em exercício" no fim.
  const janelaFechada = hoje >= janela.fim
  const inicioJanela = janela.inicio
  const mandatos = mandatosDaLegislatura(parlamentar, leg)

  let meses = 0
  let temExercicio = false
  let emExercicio = false
  let menorInicio = ''
  let maiorFim = ''
  let participacao = ''

  for (const mand of mandatos) {
    const desc = String(mand?.DescricaoParticipacao ?? '')
    const arr = exerciciosArray(mand)

    if (arr.length === 0) {
      // Titular sem exercícios listados → assume a legislatura inteira (dado incompleto
      // da API, comportamento herdado do IDS v3)
      if (desc === 'Titular') {
        meses += monthsBetween(inicioJanela, limite)
        temExercicio = true
        emExercicio = true
        participacao = participacao || desc
      }
      continue
    }

    for (const e of arr) {
      const iniBruto = String(e?.DataInicio ?? '')
      if (!iniBruto) continue
      const fimBruto = String(e?.DataFim ?? '')
      // Intervalo inteiramente fora da janela da legislatura (mandato anterior ou
      // exercício futuro): ignora sem marcar temExercicio
      if ((fimBruto && fimBruto < inicioJanela) || iniBruto > limite) continue

      const ini = iniBruto < inicioJanela ? inicioJanela : iniBruto
      const fim = !fimBruto || fimBruto > limite ? limite : fimBruto
      if (fim < ini) continue

      temExercicio = true
      meses += monthsBetween(ini, fim)
      participacao = desc || participacao
      if (!menorInicio || ini < menorInicio) menorInicio = ini

      if (!fimBruto || fimBruto > limite || (janelaFechada && fimBruto >= limite)) {
        emExercicio = true
      } else if (fimBruto > maiorFim) {
        maiorFim = fimBruto
      }
    }
  }

  // Titular sempre datado do início da legislatura (parity com o IDS v3)
  const dataInicio =
    participacao === 'Titular' ? inicioJanela : menorInicio || inicioJanela

  return {
    meses: Math.max(meses, 1),
    dataInicio,
    dataFim: emExercicio ? undefined : maiorFim || undefined,
    emExercicio,
    temExercicio,
    participacao,
  }
}

/**
 * Meses de exercício contados até a data oficial do prêmio da legislatura. Enquanto
 * a janela não passa dela, são os próprios meses da janela. Depois, é a mesma conta
 * de `resumoExercicio` com o fim na data oficial, igual à da apuração do prêmio, para
 * o ranking e o prêmio dizerem o mesmo sobre quem concorre.
 */
function mesesAteOPremio(
  env: Env,
  parlamentar: Record<string, unknown>,
  leg: Legislatura,
  resumo: ResumoExercicio,
  janela: Periodo = periodoDaLegislatura(leg),
): number {
  const oficial = dataOficialDoPremio(leg)
  const hoje = hojeBrasilia(env)
  const limite = hoje < janela.fim ? hoje : janela.fim
  if (limite <= oficial) return resumo.meses
  if (janela.inicio > oficial) return 0
  const ateOficial = resumoExercicio(env, parlamentar, leg, { inicio: janela.inicio, fim: oficial })
  return ateOficial.temExercicio ? ateOficial.meses : 0
}

function monthsBetween(startIso: string, endIso: string): number {
  const start = new Date(startIso + 'T00:00:00Z')
  const end = new Date(endIso + 'T00:00:00Z')
  const diff =
    (end.getUTCFullYear() - start.getUTCFullYear()) * 12 +
    (end.getUTCMonth() - start.getUTCMonth())
  return Math.max(diff, 0)
}

/** Meses de `dataInicio` até `hoje` (AAAA-MM-DD, em Brasília); usado em /admin/warmup e como reserva no ranking. */
export function mesesAtivos(dataInicio: string, hoje: string): number {
  return monthsBetween(dataInicio, hoje) || 1
}

/**
 * Retorna o conjunto de códigos de senadores afastados (ex.: licenciados como
 * ministros). São excluídos do ranking principal — não exercem o mandato hoje.
 *
 * Cruza com lista/atual.json para evitar excluir senadores que aparecem em
 * /lista/afastados por mandato anterior mas estão em exercício atualmente
 * (ex.: cod 6295 — Carlos Fávaro, término da 2ª legislatura mas reeleito).
 */
async function getAfastadosCods(env: Env): Promise<Set<string>> {
  const [lista, emExData] = await Promise.all([
    getAfastadosFull(env),
    cachedFetch(
      env,
      'legis:senadores:lista:atual',
      `${env.LEGIS_BASE_URL}/senador/lista/atual.json`,
    ) as Promise<Record<string, unknown>>,
  ])

  const parlamentaresAtivos =
    (
      (emExData?.ListaParlamentarEmExercicio as Record<string, unknown>)
        ?.Parlamentares as Record<string, unknown>
    )?.Parlamentar ?? []
  const arr = Array.isArray(parlamentaresAtivos)
    ? parlamentaresAtivos
    : [parlamentaresAtivos]
  const emExercicioCods = new Set(
    (arr as Record<string, unknown>[])
      .map((p) =>
        String(
          (p?.IdentificacaoParlamentar as Record<string, unknown>)
            ?.CodigoParlamentar ?? '',
        ),
      )
      .filter(Boolean),
  )

  // lista/atual.json é autoritativo: quem está em exercício nunca deve ser
  // excluído mesmo que apareça em /lista/afastados por mandato anterior
  return new Set(
    lista.map((s) => s.codigo).filter((cod) => !emExercicioCods.has(cod)),
  )
}

/**
 * Lista detalhada dos senadores afastados (com motivo, datas) para a aba
 * "Afastados" do ranking. Não há score IDS aqui — só estado atual.
 */
/** A API do Senado devolve foto em http://; a saída da API sempre usa https. */
export function fotoHttps(url: string): string {
  return url.replace(/^http:\/\//i, 'https://')
}

export async function getAfastadosFull(env: Env): Promise<SenadorAfastado[]> {
  try {
    const data = (await cachedFetch(
      env,
      'legis:senadores:afastados:atual',
      `${env.LEGIS_BASE_URL}/senador/lista/afastados`,
    )) as Record<string, unknown>
    const lista =
      (
        (data?.AfastamentoAtual as Record<string, unknown>)
          ?.Parlamentares as Record<string, unknown>
      )?.Parlamentar ?? []
    const arr = Array.isArray(lista) ? lista : [lista]
    return (arr as Record<string, unknown>[])
      .map((p) => {
        const id = p?.IdentificacaoParlamentar as Record<string, unknown>
        const mand = (p?.Mandato as Record<string, unknown>) ?? {}
        const participacao = String(mand?.DescricaoParticipacao ?? '')
        // Lista oficial mistura titulares licenciados (ministros) com suplentes
        // sem exercício corrente. Para suplentes, motivo é o do último exercício
        // encerrado. Para titulares licenciados, vem de Mandato.Afastamentos.
        const af = (mand?.Afastamentos as Record<string, unknown>) ?? {}
        const afItens = af?.Afastamento
        const afArr = (Array.isArray(afItens) ? afItens : afItens ? [afItens] : []) as Record<string, unknown>[]
        const afAtual = afArr.find((a) => !a?.DataFimAfastamento)

        const ex = (mand?.Exercicios as Record<string, unknown>) ?? {}
        const exItens = ex?.Exercicio
        const exArr = (Array.isArray(exItens) ? exItens : exItens ? [exItens] : []) as Record<string, unknown>[]
        const exUltimo = exArr.length > 0 ? exArr[exArr.length - 1] : undefined

        let motivo = ''
        let dataInicio = ''
        let dataFim: string | undefined
        if (afAtual) {
          motivo = String(afAtual.DescricaoCausaAfastamento ?? 'Licenciado')
          dataInicio = String(afAtual.DataInicioAfastamento ?? '')
        } else if (participacao !== 'Titular') {
          motivo =
            exUltimo
              ? String(exUltimo.DescricaoCausaAfastamento ?? 'Não está em exercício')
              : 'Aguardando convocação'
          dataInicio = String(exUltimo?.DataFim ?? '')
          dataFim = undefined
        } else if (exUltimo?.DataFim) {
          motivo = String(exUltimo.DescricaoCausaAfastamento ?? 'Fora de exercício')
          dataInicio = String(exUltimo.DataFim ?? '')
        } else {
          motivo = 'Afastado'
        }

        return {
          codigo: String(id?.CodigoParlamentar ?? ''),
          nome: String(id?.NomeParlamentar ?? ''),
          partido: nomePartido(id?.SiglaPartidoParlamentar),
          uf: String(mand?.UfParlamentar ?? id?.UfParlamentar ?? ''),
          fotoUrl: fotoHttps(String(id?.UrlFotoParlamentar ?? '')),
          motivo,
          dataInicio,
          dataFim,
        }
      })
      .filter((s) => s.codigo !== '')
  } catch {
    return []
  }
}

/**
 * Determina o status taxonômico do parlamentar para fins de ranking/filtro.
 * Não considera afastamento (esse caso é tratado fora do ranking principal).
 */
export function computeStatus(
  participacao: string,
  meses: number,
  /** Meses decorridos da legislatura: ela limita o que "pleno" pode exigir. Sem ele, vale 30. */
  mesesDaLegislatura = Infinity,
): SenadorStatus {
  if (meses < 6) return 'recente'
  const isTitular = participacao === 'Titular'
  if (isTitular) {
    // Titular pleno: esteve na legislatura quase desde o começo (até 30 meses, ou todos menos um).
    return meses >= Math.min(30, mesesDaLegislatura - 1) ? 'titular_pleno' : 'titular_voltou'
  }
  return meses >= 12 ? 'suplente_efetivo' : 'suplente_recente'
}

/**
 * Confiança estatística do score: alta ≥24m, média 12-23m, baixa <12m.
 * Reflete o quanto o histórico permite avaliar com segurança.
 */
export function computeConfianca(meses: number): Confianca {
  if (meses >= 24) return 'alta'
  if (meses >= 12) return 'media'
  return 'baixa'
}

/** Registro da lista da legislatura transformado em senador da coorte. */
function senadorDaLista(
  env: Env,
  p: Record<string, unknown>,
  leg: Legislatura,
  periodo: Periodo | undefined,
  resumoLeg: ResumoExercicio,
  emExercicio: boolean,
): Senador | null {
  const id = (p?.IdentificacaoParlamentar as Record<string, unknown>) ?? {}
  const codigo = String(id?.CodigoParlamentar ?? '')
  // O período só recorta os meses. Quem saiu em 2025 continua na apuração de 2024.
  const resumo = periodo ? resumoExercicio(env, p, leg, periodo) : resumoLeg
  if (!codigo || !resumo.temExercicio) return null

  // A lista da legislatura não traz Bloco e nem sempre traz UF na
  // identificação — o mandato é a fonte confiável da UF.
  const uf =
    String(id?.UfParlamentar ?? '') ||
    String(mandatosDaLegislatura(p, leg)[0]?.UfParlamentar ?? '')
  const partido = nomePartido(id?.SiglaPartidoParlamentar)

  return {
    codigo,
    nome: String(id?.NomeParlamentar ?? id?.NomeCompletoParlamentar ?? ''),
    partido,
    uf,
    bloco: partido,
    fotoUrl: fotoHttps(String(id?.UrlFotoParlamentar ?? '')),
    email: String(id?.EmailParlamentar ?? ''),
    formaTratamento: String(id?.FormaTratamento ?? '').trim() || undefined,
    dataInicioExercicio: resumo.dataInicio,
    mesesAtivos: resumo.meses,
    mesesPremio: mesesAteOPremio(env, p, leg, resumo, periodo),
    // Mantém a taxonomia existente (titular/suplente) e sinaliza o mandato
    // encerrado só por `emExercicio`: campo novo, que clientes antigos
    // ignoram. Emitir um `status` inédito aqui quebrou o site publicado.
    status: computeStatus(resumo.participacao, resumo.meses, mesesDecorridos(leg, hojeBrasilia(env))),
    confianca: computeConfianca(resumo.meses),
    emExercicio,
    dataFimExercicio: emExercicio ? undefined : resumoLeg.dataFim,
  }
}

function parlamentaresDaLista(data: Record<string, unknown>): Record<string, unknown>[] {
  const lista =
    (
      (data?.ListaParlamentarLegislatura as Record<string, unknown>)
        ?.Parlamentares as Record<string, unknown>
    )?.Parlamentar ?? []
  return (Array.isArray(lista) ? lista : [lista]) as Record<string, unknown>[]
}

/**
 * Coorte da legislatura que já deixou o exercício: suplente que devolveu a cadeira
 * ao titular, titular licenciado, renúncia, morte. Continuam no ranking porque
 * o prêmio é da legislatura inteira — quem trabalhou 3 anos e saiu em abril
 * não pode simplesmente desaparecer da avaliação.
 *
 * `exercicio=S` reduz os 245 registros da legislatura aos 123 que chegaram a
 * tomar posse em algum mandato; o filtro por exercício real dentro da janela
 * corta o resto (Major Olimpio e Arolde de Oliveira, por exemplo, morreram na
 * Leg 56 mas carregam mandato que formalmente alcança a 57).
 *
 * Aferido em 2026-08-08 (57ª): 104 com exercício real, dos quais 23 já encerrados.
 */
async function getEncerrados(
  env: Env,
  leg: Legislatura,
  emExercicioCods: Set<string>,
  periodo?: Periodo,
): Promise<Senador[]> {
  let data: Record<string, unknown>
  try {
    data = (await cachedFetch(env, chaveListaLegislatura(leg), urlListaLegislatura(env, leg))) as Record<string, unknown>
  } catch (err) {
    // Degrada para o ranking só com quem está em exercício em vez de derrubar
    // o cálculo inteiro — melhor um ranking incompleto que nenhum.
    console.error('[legis] lista da legislatura indisponível:', err)
    return []
  }

  const encerrados: Senador[] = []
  for (const p of parlamentaresDaLista(data)) {
    const codigo = String((p?.IdentificacaoParlamentar as Record<string, unknown>)?.CodigoParlamentar ?? '')
    if (!codigo || emExercicioCods.has(codigo)) continue
    // Quem é "encerrado" se decide pela legislatura inteira.
    const resumoLeg = resumoExercicio(env, p, leg)
    if (!resumoLeg.temExercicio || resumoLeg.emExercicio) continue
    const s = senadorDaLista(env, p, leg, periodo, resumoLeg, false)
    if (s) encerrados.push(s)
  }
  return encerrados
}

/**
 * Coorte de uma legislatura que já terminou, montada só pela lista dela: depois
 * da posse seguinte `lista/atual.json` é da legislatura nova e quem estava em
 * exercício no último dia não aparece mais lá. Partido, UF, bloco e foto vêm do
 * último ranking gravado da legislatura quando existir (a lista traz o partido
 * de hoje, não o do fim do mandato).
 */
async function getCoorteEncerrada(env: Env, leg: Legislatura, periodo?: Periodo): Promise<Senador[]> {
  const data = (await cachedFetch(env, chaveListaLegislatura(leg), urlListaLegislatura(env, leg))) as Record<string, unknown>
  const gravados = new Map<string, { partido: string; uf: string; bloco: string; foto_url: string }>()
  try {
    const { results } = await env.SENADO_DB.prepare(
      `SELECT senador_cod, partido, uf, bloco, foto_url FROM ranking_snapshots
       WHERE legislatura = ?
         AND computed_at = (SELECT MAX(computed_at) FROM ranking_snapshots WHERE legislatura = ?)`,
    ).bind(leg.numero, leg.numero).all<{ senador_cod: string; partido: string; uf: string; bloco: string; foto_url: string }>()
    for (const r of results ?? []) gravados.set(String(r.senador_cod), r)
  } catch (err) {
    console.error('[legis] sem ranking gravado para completar a coorte encerrada:', err)
  }

  const coorte: Senador[] = []
  for (const p of parlamentaresDaLista(data)) {
    const resumoLeg = resumoExercicio(env, p, leg)
    if (!resumoLeg.temExercicio) continue
    const s = senadorDaLista(env, p, leg, periodo, resumoLeg, resumoLeg.emExercicio)
    if (!s) continue
    const g = gravados.get(s.codigo)
    if (g) {
      s.partido = g.partido || s.partido
      s.uf = g.uf || s.uf
      s.bloco = g.bloco || s.bloco
      s.fotoUrl = g.foto_url || s.fotoUrl
    }
    coorte.push(s)
  }
  console.log(`[legis] coorte da ${leg.rotulo} (encerrada): ${coorte.length} senadores, ${gravados.size} com dados do último ranking`)
  return coorte
}

/**
 * Universo do ranking: a coorte da legislatura, não o retrato de hoje.
 * Quem está em exercício vem de `lista/atual.json` (única fonte com bloco e
 * e-mail); quem já saiu entra por `getEncerrados`. Legislatura já terminada
 * tem caminho próprio (`getCoorteEncerrada`). Sem `leg`, vale a corrente.
 */
export async function getSenadorList(
  env: Env,
  leg: Legislatura = legislaturaCorrente(env),
  periodo?: Periodo,
): Promise<Senador[]> {
  if (leg.numero < legislaturaCorrente(env).numero) return getCoorteEncerrada(env, leg, periodo)

  const [data, afastadosCods] = await Promise.all([
    cachedFetch(
      env,
      'legis:senadores:lista:atual',
      `${env.LEGIS_BASE_URL}/senador/lista/atual.json`,
    ) as Promise<Record<string, unknown>>,
    getAfastadosCods(env),
  ])

  const lista =
    (
      (data?.ListaParlamentarEmExercicio as Record<string, unknown>)
        ?.Parlamentares as Record<string, unknown>
    )?.Parlamentar ?? []

  const ativos = (lista as Record<string, unknown>[])
    .map((p) => {
      const id = p?.IdentificacaoParlamentar as Record<string, unknown>
      const resumo = resumoExercicio(env, p, leg, periodo)
      return {
        temExercicio: resumo.temExercicio,
        codigo: String(id?.CodigoParlamentar ?? ''),
        nome: String(id?.NomeParlamentar ?? id?.NomeCompletoParlamentar ?? ''),
        partido: nomePartido(id?.SiglaPartidoParlamentar),
        uf: String(id?.UfParlamentar ?? ''),
        bloco: String(
          (id?.Bloco as Record<string, unknown>)?.NomeBloco ??
            id?.SiglaPartidoParlamentar ??
            '',
        ),
        fotoUrl: fotoHttps(String(id?.UrlFotoParlamentar ?? '')),
        email: String(id?.EmailParlamentar ?? ''),
        formaTratamento: String(id?.FormaTratamento ?? '').trim() || undefined,
        dataInicioExercicio: resumo.dataInicio,
        mesesAtivos: resumo.meses,
        mesesPremio: mesesAteOPremio(env, p, leg, resumo, periodo),
        status: computeStatus(resumo.participacao, resumo.meses, mesesDecorridos(leg, hojeBrasilia(env))),
        confianca: computeConfianca(resumo.meses),
        emExercicio: true,
      }
    })
    .filter((s) => s.codigo !== '' && !afastadosCods.has(s.codigo))
    // Quem não teve exercício na janela não é da coorte: num ano legislativo,
    // o suplente que só assumiu depois; na virada, os que saem com a legislatura
    // anterior e ainda constam em lista/atual.json.
    .filter((s) => s.temExercicio)
    .map(({ temExercicio: _t, ...s }) => s)

  // Exclui TODOS que aparecem no atual.json, inclusive os cortados como
  // afastados: quem já foi avaliado por lá não pode voltar como "encerrado".
  const naListaAtual = new Set(
    (lista as Record<string, unknown>[])
      .map((p) =>
        String(
          (p?.IdentificacaoParlamentar as Record<string, unknown>)
            ?.CodigoParlamentar ?? '',
        ),
      )
      .filter(Boolean),
  )
  const encerrados = await getEncerrados(env, leg, naListaAtual, periodo)
  console.log(
    `[legis] coorte da ${leg.rotulo}: ${ativos.length} em exercício + ${encerrados.length} encerrados`,
  )

  return [...ativos, ...encerrados]
}

/**
 * Presença numa votação nominal do plenário, pelo registro da fonte. Conta quem
 * votou (também em votação secreta, que vem como "Votou"), quem se absteve, quem
 * presidia a sessão (art. 51 do Regimento: em regra não vota) e quem estava
 * presente sem registrar voto. Nas comissões a regra é a mesma ("P").
 * Licença, missão, atividade parlamentar fora do plenário e falta não contam.
 */
export function estavaPresente(sigla: string, descricao = ''): boolean {
  const s = sigla.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  return ['votou', 'sim', 'nao', 'abstencao', 'obstrucao'].includes(s) || s.startsWith('p-') || s.startsWith('presidente') ||
    descricao.trim().toLowerCase().startsWith('presente')
}

export async function getRawDimensions(
  env: Env,
  codigo: string,
  leg: Legislatura = legislaturaCorrente(env),
  opcoes: OpcoesColeta = {},
): Promise<RawDimensions> {
  const base = env.LEGIS_BASE_URL
  const { periodo } = opcoes
  const hojeDia = hojeBrasilia(env)
  const anos = anosDoPeriodo(env, leg, opcoes)
  // Piso na abertura da legislatura (ou do período) e teto no menor entre hoje
  // e o fim dela (ou do período). As fontes são as mesmas (e o mesmo cache);
  // muda só o recorte.
  const inicioJanela = periodo?.inicio ?? leg.inicio
  const fimJanela = periodo?.fim ?? (hojeDia < leg.fim ? hojeDia : leg.fim)
  const dentro = (dt: string) => dt >= inicioJanela && dt.slice(0, 10) <= fimJanela

  // Discursos e apartes: iterar por ano (API quebra com janelas > 1 ano). Falha
  // não vira zero: interrompe a apuração do senador, como nas autorias.
  const discursosPromises = anos.map((ano) =>
    cachedFetch(env, chavePronunciamentos(codigo, 'discursos', ano), urlPronunciamentos(base, codigo, 'discursos', ano)),
  )
  const apartesPromises = anos.map((ano) =>
    cachedFetch(env, chavePronunciamentos(codigo, 'apartes', ano), urlPronunciamentos(base, codigo, 'apartes', ano)),
  )

  const [
    relatoriasResult,
    votacoesResult,
    votacoesComissaoResult,
    liderancasResult,
    cargosResult,
    ...discursosEApartes
  ] = await Promise.allSettled([
    cachedFetch(
      env,
      `legis:${codigo}:relatorias${sufixoLeg(leg)}`,
      `${base}/senador/${encodeURIComponent(codigo)}/relatorias.json`,
    ),
    cachedFetch(
      env,
      `legis:${codigo}:votacoes${sufixoLeg(leg)}`,
      `${base}/senador/${encodeURIComponent(codigo)}/votacoes.json`,
    ),
    cachedFetch(
      env,
      `legis:${codigo}:votacaoComissao`,
      `${base}/votacaoComissao/parlamentar/${encodeURIComponent(codigo)}.json`,
    ).catch(() => null),
    cachedFetch(
      env,
      `legis:${codigo}:liderancas`,
      `${base}/senador/${encodeURIComponent(codigo)}/liderancas.json`,
    ).catch(() => null),
    cachedFetch(
      env,
      `legis:${codigo}:cargos`,
      `${base}/senador/${encodeURIComponent(codigo)}/cargos.json`,
    ).catch(() => null),
    ...discursosPromises,
    ...apartesPromises,
  ])

  const discursosPorAno = discursosEApartes.slice(0, anos.length)
  const apartesPorAno = discursosEApartes.slice(anos.length)

  // Fonte obrigatória: falhas impedem a publicação de uma apuração parcial.
  const autorias = resumirAutorias(
    await avaliarAutorias(env, codigo, periodo, leg),
    corteProposicoes(leg, hojeDia, periodo),
  )

  // ----- Relatorias -----
  let relatoriasTotal = 0
  if (relatoriasResult.status === 'fulfilled' && relatoriasResult.value) {
    const val = relatoriasResult.value as Record<string, unknown>
    const mat = val?.MateriasRelatoriaParlamentar as Record<string, unknown>
    const parl = mat?.Parlamentar as Record<string, unknown>
    const itens = extractList(parl ?? mat ?? val, ['Relatorias', 'Relatoria'])
    relatoriasTotal = itens.filter((r) => {
      const dt = String((r as Record<string, unknown>)?.DataDesignacao ?? '')
      return dentro(dt)
    }).length
  }

  // ----- Votações -----
  let votacoesPresentes = 0
  let votacoesTotal = 0
  if (votacoesResult.status === 'fulfilled' && votacoesResult.value) {
    const val = votacoesResult.value as Record<string, unknown>
    const parl = (val?.VotacaoParlamentar as Record<string, unknown>)
      ?.Parlamentar as Record<string, unknown>
    const itens = extractList(parl ?? val, ['Votacoes', 'Votacao'])
    const daLegislatura = itens.filter((v) => {
      const dt = String(
        ((v as Record<string, unknown>)?.SessaoPlenaria as Record<string, unknown>)
          ?.DataSessao ?? '',
      )
      return dentro(dt)
    })
    votacoesTotal = daLegislatura.length
    votacoesPresentes = daLegislatura.filter((v) => {
      const voto = v as Record<string, unknown>
      return estavaPresente(String(voto?.SiglaDescricaoVoto ?? ''), String(voto?.DescricaoVoto ?? ''))
    }).length
  }

  // ----- Votações em Comissão -----
  let votacoesComissaoPresentes = 0
  let votacoesComissaoTotal = 0
  if (votacoesComissaoResult.status === 'fulfilled' && votacoesComissaoResult.value) {
    const val = votacoesComissaoResult.value as Record<string, unknown>
    const vc = val?.VotacoesComissao as Record<string, unknown>
    const itens = extractList(vc ?? val, ['Votacoes', 'Votacao'])
    for (const v of itens as Record<string, unknown>[]) {
      const dt = String(v?.DataHoraInicioReuniao ?? '').slice(0, 10)
      if (!dentro(dt)) continue
      votacoesComissaoTotal += 1
      // Procurar voto do parlamentar dentro da lista
      const votos = v?.Votos as Record<string, unknown>
      const lista = votos ? extractList(votos, ['Voto']) : []
      for (const vt of lista as Record<string, unknown>[]) {
        if (String(vt?.CodigoParlamentar ?? '') === codigo) {
          const qv = String(vt?.QualidadeVoto ?? '').toUpperCase()
          // S=Sim, N=Não, A=Abst, P=Presente não votou
          if (qv === 'S' || qv === 'N' || qv === 'A' || qv === 'P') {
            votacoesComissaoPresentes += 1
          }
          break
        }
      }
    }
  }

  // ----- Discursos -----
  const discursosTotal = contarPronunciamentos(
    valores(discursosPorAno, `discursos de ${codigo}`),
    ['DiscursosParlamentar', 'Parlamentar', 'Pronunciamentos', 'Pronunciamento'],
    dentro,
  )

  // ----- Apartes -----
  const apartesTotal = contarPronunciamentos(
    valores(apartesPorAno, `apartes de ${codigo}`),
    ['ApartesParlamentar', 'Parlamentar', 'Apartes', 'Aparte'],
    dentro,
  )

  // ----- Cargos de liderança (ajuste estrutural Fiscalização) -----
  // Conta lideranças e cargos exercidos na legislatura — ativos contam
  // peso 1.0; cargos já encerrados (mas dentro da legislatura) contam 0.4,
  // pois ainda evidenciam acesso estrutural a relatorias durante o período.
  const cargosTitulos: string[] = []
  let cargosPeso = 0 // soma contínua para o ajuste
  // Num período fechado, "ativo" é quem ainda ocupava o cargo no fim dele.
  const corteCargos = periodo?.fim ?? leg.fim
  const hoje = corteCargos < hojeDia ? corteCargos : hojeDia

  // Janela já fechada (legislatura encerrada ou período passado): quem ocupava o
  // cargo até o último dia dela, `fim >= corte`, ainda o ocupava no fim.
  const janelaFechada = hojeDia >= corteCargos

  function classificarPeriodo(
    inicio: string,
    fim: string,
  ): 'ativo' | 'passado' | 'fora' {
    // Começou depois do corte (Mesa e comissões da legislatura seguinte): não é desta.
    // Sem `periodo` o corte é o fim da legislatura, não "hoje", para o semanal não mudar.
    if (inicio && inicio.slice(0, 10) > (periodo ? hoje : corteCargos)) return 'fora'
    const aberto = (f: string) => !f || (janelaFechada ? f >= hoje : f > hoje)
    if (!inicio || inicio < inicioJanela) {
      // Pode ainda estar ativo embora tenha começado antes — vale como ativo
      if (aberto(fim)) return 'ativo'
      // Terminável antes ou durante a leg
      if (fim >= inicioJanela) return 'passado'
      return 'fora'
    }
    // Iniciado na legislatura
    if (aberto(fim)) return 'ativo'
    return 'passado'
  }

  if (liderancasResult.status === 'fulfilled' && liderancasResult.value) {
    const val = liderancasResult.value as Record<string, unknown>
    const lid = val?.LiderancaParlamentar as Record<string, unknown>
    const parl = lid?.Parlamentar as Record<string, unknown>
    const itens = extractList(parl ?? lid ?? val, ['Liderancas', 'Lideranca'])
    const titulosVistos = new Set<string>()
    for (const it of itens as Record<string, unknown>[]) {
      const dataIni = String(it?.DataInicio ?? it?.DataDesignacao ?? '')
      const dataFim = String(it?.DataFim ?? it?.DataTermino ?? '')
      const periodo = classificarPeriodo(dataIni, dataFim)
      if (periodo === 'fora') continue
      const desc = String(
        it?.DescricaoTipoLideranca ?? it?.DescricaoCargo ?? 'Liderança',
      )
      const partidoSigla = String(
        (it?.Partido as Record<string, unknown>)?.SiglaPartido ?? '',
      )
      const blocoNome = String(
        (it?.Bloco as Record<string, unknown>)?.ApelidoBloco ??
          (it?.Bloco as Record<string, unknown>)?.NomeBloco ?? '',
      )
      const entidade = partidoSigla || blocoNome
      const sufixo = periodo === 'ativo' ? '' : ' (encerrado)'
      const titulo = entidade ? `${desc} — ${entidade}${sufixo}` : `${desc}${sufixo}`
      if (titulosVistos.has(titulo)) continue
      titulosVistos.add(titulo)
      cargosTitulos.push(titulo)
      cargosPeso += periodo === 'ativo' ? 1.0 : 0.4
    }
  }

  if (cargosResult.status === 'fulfilled' && cargosResult.value) {
    const val = cargosResult.value as Record<string, unknown>
    const car = val?.CargoParlamentar as Record<string, unknown>
    const parl = car?.Parlamentar as Record<string, unknown>
    const itens = extractList(parl ?? car ?? val, ['Cargos', 'Cargo'])
    for (const it of itens as Record<string, unknown>[]) {
      const desc = String(it?.DescricaoCargo ?? '')
      const dl = desc.toLowerCase()
      // Só contar cargos com poder estrutural (presidência, vice, mesa, secretaria)
      const relevante =
        dl.includes('presidente') ||
        dl.includes('mesa') ||
        dl.includes('vice') ||
        dl.includes('secret')
      if (!relevante) continue
      const dataIni = String(it?.DataInicio ?? '')
      const dataFim = String(it?.DataFim ?? '')
      const periodo = classificarPeriodo(dataIni, dataFim)
      if (periodo === 'fora') continue
      const orgao = String(
        (it?.IdentificacaoComissao as Record<string, unknown>)
          ?.NomeComissao ??
          it?.NomeOrgao ??
          '',
      )
      const titulo = orgao ? `${desc} — ${orgao}` : desc
      // Cargo que começou antes da legislatura e não traz data de fim: o registro
      // não diz se segue valendo, então a tela não o chama de "hoje".
      const semFim = periodo === 'ativo' && !dataFim && (!dataIni || dataIni < inicioJanela)
      const sufixo = periodo !== 'ativo' ? ' (encerrado)' : semFim ? ' (sem data de fim)' : ''
      cargosTitulos.push(titulo + sufixo)
      cargosPeso += periodo === 'ativo' ? 1.0 : 0.4
    }
  }

  const cargosLideranca = Math.round(cargosPeso * 10) / 10

  return {
    ...autorias,
    votacoesPresentes,
    votacoesTotal,
    votacoesComissaoPresentes,
    votacoesComissaoTotal,
    relatoriasTotal,
    discursosTotal,
    apartesTotal,
    cargosLideranca,
    cargosTitulos: cargosTitulos.slice(0, 10), // máx 10 (inclui histórico recente)
    ceapTotalAno: 0,
  }
}

function extractList(
  obj: Record<string, unknown> | undefined,
  path: string[],
): unknown[] {
  if (!obj) return []
  let cur: unknown = obj
  for (const key of path) {
    if (cur && typeof cur === 'object') {
      cur = (cur as Record<string, unknown>)[key]
    } else {
      return []
    }
  }
  if (!cur) return []
  return Array.isArray(cur) ? cur : [cur]
}
