import type { Env, IdsScore, RawDimensions, Senador } from '../types'
import { lerCacheComRetorno } from './cache-legislatura'
import {
  getSenadorList,
  getRawDimensions,
  mesesAtivos,
  anosDoPeriodo,
  nomePartido,
} from './legis'
import type { Periodo } from './legis'
import { fotoHttps } from './legis'
import { hojeBrasilia, legislatura as legislaturaDe, legislaturaCorrente, reguaVigente, agora } from './legislatura'
import type { Legislatura } from './legislatura'
import { IDS_VERSAO, RAW_CACHE_PREFIX, chaveRaw, regularizarEfetividade, percentisEfetividade } from './proposicoes'
import {
  getCeapLegislatura,
  getCeapBreakdownLegislatura,
  getEscritoriosCount,
  getAuxiliosMoradia,
  normalizeNome,
} from './adm'
import type { AusenciaCeap } from './adm'

// IDS v5: avanços legislativos com evidência datada. Pesos globais preservados.
export const WEIGHTS = {
  produtividade: 0.20,
  efetividade: 0.24,
  participacao: 0.20,
  fiscalizacao: 0.13,
  ceap: 0.11,
  transparencia: 0.12,
}

// Sanity-check no startup do módulo
const _sumW = Object.values(WEIGHTS).reduce((a, b) => a + b, 0)
if (Math.abs(_sumW - 1) > 0.001) {
  console.warn(`[ranking] WEIGHTS soma ${_sumW}, esperado 1.0`)
}

/**
 * IDS v3: shrinkage Bayesiano para amostras pequenas (mandatos curtos).
 *
 * Cada dimensão é uma taxa: numerador / mesesAtivos. Para parlamentares com
 * poucos meses, essa taxa é instável (1 autoria em 1 mês = 1.0/mês, ranking
 * artificialmente alto). Aplicamos a fórmula:
 *
 *     taxa_ajustada = (numerador + media_taxa × K) / (mesesAtivos + K)
 *
 * onde K = 12 meses (1 ano legislativo). Com 30m o dado observado tem peso
 * de 71%; com 1m, 8%. Mandatos de poucos meses
 * (1 autoria em 1 mês, titular que voltou de licença) são neutralizados
 * sem desaparecer do ranking.
 *
 * Valor calibrado por simulação em 80 senadores; ver scripts/simulate_k.py.
 */
const SHRINKAGE_K = 12

function shrinkRate(
  numerador: number,
  meses: number,
  mediaTaxa: number,
): number {
  return (numerador + mediaTaxa * SHRINKAGE_K) / (meses + SHRINKAGE_K)
}

/**
 * Normaliza valores brutos em scores 0-100 via z-score → percentil normal.
 *
 * `referencia` define a população que fixa média e desvio: por decisão
 * editorial do prêmio da legislatura, apenas os elegíveis (≥12 meses de exercício)
 * formam a distribuição. Os demais continuam recebendo score — medido contra
 * essa mesma régua —, mas não a distorcem: ~20 mandatos curtíssimos, jogados
 * para perto da média pelo shrinkage, achatariam o desvio e mexeriam no
 * percentil de todos os outros senadores.
 *
 * Se mais de 50% dos valores de referência forem idênticos (típico de cascata
 * de fetches falhos), retorna tudo zero para que o dashboard falhe
 * visivelmente em vez de produzir percentis fabricados a partir de input
 * degenerado.
 */
/** Mais da metade dos valores idênticos: típico de cascata de fetches falhos. */
function distribuicaoDegenerada(base: number[]): boolean {
  if (base.length === 0) return true
  const counts = new Map<number, number>()
  for (const v of base) counts.set(v, (counts.get(v) ?? 0) + 1)
  return Math.max(...counts.values()) / base.length > 0.5
}

function zscorePercentil(
  values: number[],
  label = '',
  referencia?: boolean[],
): number[] {
  if (values.length === 0) return []

  const base = referencia
    ? values.filter((_, i) => referencia[i])
    : values
  const n = base.length
  if (n === 0) return values.map(() => 0)

  if (distribuicaoDegenerada(base)) {
    const counts = new Map<number, number>()
    for (const v of base) counts.set(v, (counts.get(v) ?? 0) + 1)
    const modeCount = Math.max(...counts.values())
    console.warn(
      `[ranking] distribuição degenerada em ${label || '?'}: ` +
        `${modeCount}/${n} valores idênticos — retornando zeros`,
    )
    return values.map(() => 0)
  }

  const mean = base.reduce((a, b) => a + b, 0) / n
  const variance = base.reduce((a, b) => a + (b - mean) ** 2, 0) / n
  const std = Math.sqrt(variance) || 1

  return values.map((v) => {
    const z = (v - mean) / std
    const p = 0.5 * (1 + erf(z / Math.SQRT2))
    return Math.round(Math.min(100, Math.max(0, p * 100)))
  })
}

function erf(x: number): number {
  const sign = x >= 0 ? 1 : -1
  x = Math.abs(x)
  const a1 = 0.254829592, a2 = -0.284496736, a3 = 1.421413741
  const a4 = -1.453152027, a5 = 1.061405429, p = 0.3275911
  const t = 1.0 / (1.0 + p * x)
  const y = 1.0 - ((((a5 * t + a4) * t + a3) * t + a2) * t + a1) * t * Math.exp(-x * x)
  return sign * y
}

/**
 * Recorte para apurar um ano legislativo (premiação anual).
 *
 * `mesesMinReferencia` faz no ano o papel que MESES_MIN_PREMIO faz na
 * legislatura: quem fica abaixo é pontuado, mas não entra na população que
 * fixa média e desvio.
 */
export interface PeriodoRanking extends Periodo {
  mesesMinReferencia: number
}

export interface OpcoesRanking {
  /** Número da legislatura medida; sem ele, a corrente. */
  legislatura?: number
  periodo?: PeriodoRanking
  /**
   * Inclui o último ano civil da legislatura (só janeiro) na coleta. O ranking
   * semanal não pede: soma o mesmo de sempre. O fechamento da legislatura pede.
   */
  janelaCompleta?: boolean
  /** Fechamento: o que fazer se a fonte ainda não publicou a cota do último ano. Ver `AusenciaCeap`. */
  ausenciaCeapUltimoAno?: AusenciaCeap
}

/**
 * Calcula o IDS da coorte.
 *
 * Sem `periodo`, mede a legislatura inteira: é o ranking semanal, que lê e grava o
 * cache consolidado (`raw:v5.2:<cod>:L<N>`). Com `periodo`, mede só aquele recorte, não toca
 * nele (que é da legislatura) e falha se faltar dado de qualquer
 * senador: o resultado vai virar prêmio, e prêmio não se apura sobre buraco.
 */
export async function computeRanking(
  env: Env,
  opcoes: OpcoesRanking = {},
): Promise<IdsScore[]> {
  const { periodo, janelaCompleta, ausenciaCeapUltimoAno } = opcoes
  const leg = opcoes.legislatura === undefined ? legislaturaCorrente(env) : legislaturaDe(opcoes.legislatura)
  const hoje = hojeBrasilia(env)
  const coleta = { periodo, janelaCompleta }
  // A régua da legislatura só vale para a coleta da legislatura inteira; o recorte
  // (ano legislativo) traz a própria referência e sempre publica nota.
  const regua = reguaVigente(leg, hoje)
  const semNota = !periodo && !regua.publicaNota
  const mesesMin = periodo ? periodo.mesesMinReferencia : regua.mesesMinReferencia ?? 0

  // 1. Lista de senadores em exercício (com data de início efetivo)
  const senadores: Senador[] = await getSenadorList(env, leg, periodo)
  console.log(`[ranking] ${senadores.length} senadores encontrados`)

  // 2. CEAP acumulado do recorte (total e breakdown por tipo)
  const anosCeap = anosDoPeriodo(env, leg, coleta)
  // Na fase de registros a cota ainda pode não ter nenhuma despesa publicada (a guarda do
  // ADM trata ano sem despesa como falha da fonte). Não há nota em jogo: segue sem o valor.
  const ceapOuVazio = async <T>(coleta: () => Promise<T>, vazio: T): Promise<T> =>
    semNota
      ? coleta().catch((err) => {
          console.warn(`[ranking] cota sem dados na fase de registros: ${(err as Error)?.message ?? String(err)}`)
          return vazio
        })
      : coleta()
  const ceapDaLegislatura = await ceapOuVazio(() => getCeapLegislatura(env, leg, anosCeap, janelaCompleta, ausenciaCeapUltimoAno, periodo), {})
  const ceapBreakdown = await ceapOuVazio(() => getCeapBreakdownLegislatura(env, leg, anosCeap, janelaCompleta, ausenciaCeapUltimoAno, periodo), {})
  // Legislatura já terminada: auxílio-moradia, imóvel funcional e escritórios vêm do
  // último ranking semanal dela. As listas da ADM são do dia da coleta, sem data: quem
  // saiu devolve o imóvel e fecha o escritório, e o ranking final mudaria (e o hash
  // também) sem nenhum dado da janela ter mudado.
  const fixos = leg.numero < legislaturaCorrente(env).numero ? await lerFixosDoUltimoRanking(env, leg) : null
  const escritoriosByName = fixos ? {} : await getEscritoriosCount(env)

  // 3. Auxílio moradia (snapshot atual). Falha deste endpoint não derruba o
  //    recálculo (em dez/2026 a ADM renomeou a rota e o cron parou 2 domingos):
  //    registra o erro e repete os valores do último snapshot persistido, em vez
  //    de gravar "não recebe" para todos.
  const auxiliosMoradia = fixos ? {} : await getAuxiliosMoradia(env).catch(async (err) => {
    console.error(
      `[ranking] auxílio-moradia indisponível, mantendo valores do último snapshot: ${
        (err as Error)?.message ?? String(err)
      }`,
    )
    const anteriores: Record<string, { auxilioMoradia: boolean; imovelFuncional: boolean }> = {}
    try {
      const { results } = await env.SENADO_DB.prepare(
        `SELECT nome, auxilio_moradia, imovel_funcional FROM ranking_snapshots
         WHERE legislatura = ?
           AND computed_at = (SELECT MAX(computed_at) FROM ranking_snapshots WHERE legislatura = ?)`,
      ).bind(leg.numero, leg.numero).all<{ nome: string; auxilio_moradia: number; imovel_funcional: number }>()
      for (const r of results ?? []) {
        anteriores[normalizeNome(r.nome)] = {
          auxilioMoradia: Boolean(r.auxilio_moradia),
          imovelFuncional: Boolean(r.imovel_funcional),
        }
      }
    } catch (dbErr) {
      console.error(`[ranking] sem snapshot anterior de auxílio-moradia: ${String(dbErr)}`)
    }
    return anteriores
  })

  // 4. Dimensões brutas — PRIMEIRO tenta KV consolidado (RAW_CACHE_PREFIX),
  //    só cai pra fetch direto se faltar (custa < 100 subreqs no caminho feliz)
  const rawMap: Record<string, RawDimensions> = {}
  const faltantes: string[] = []

  await Promise.all(
    senadores.map(async (s) => {
      // Recorte e janela completa medem outra coisa: não leem o cache da legislatura.
      if (periodo || janelaCompleta) {
        faltantes.push(s.codigo)
        return
      }
      const cached = await lerCacheComRetorno(env, chaveRaw(s.codigo, leg), 6 * 60 * 60)
      if (cached !== null && (cached as RawDimensions).tramitacao) {
        rawMap[s.codigo] = {
          ...(cached as RawDimensions),
          ceapTotalAno: ceapDaLegislatura[s.codigo] ?? 0,
        }
      } else {
        faltantes.push(s.codigo)
      }
    }),
  )

  const falhas: string[] = []
  if (faltantes.length > 0) {
    console.warn(
      `[ranking] ${faltantes.length} senadores sem cache ${RAW_CACHE_PREFIX} da ${leg.rotulo}: buscando agora`,
    )
    const BATCH = 5
    for (let i = 0; i < faltantes.length; i += BATCH) {
      const slice = faltantes.slice(i, i + BATCH)
      const results = await Promise.allSettled(
        slice.map((cod) =>
          getRawDimensions(env, cod, leg, {
            ...coleta,
            fimExercicio: senadores.find((s) => s.codigo === cod)?.dataFimExercicio,
          }),
        ),
      )
      for (let j = 0; j < slice.length; j++) {
        const r = results[j]
        if (r.status === 'fulfilled') {
          rawMap[slice[j]] = {
            ...r.value,
            ceapTotalAno: ceapDaLegislatura[slice[j]] ?? 0,
          }
          if (periodo || janelaCompleta) continue
          // Reaproveita execuções próximas; na semana seguinte a fonte é renovada.
          await env.SENADO_CACHE.put(
            chaveRaw(slice[j], leg),
            JSON.stringify(r.value),
            { expirationTtl: 6 * 60 * 60 }, // acompanha o TTL das fontes de tramitação
          )
        } else {
          falhas.push(slice[j])
        }
      }
    }
  }

  if (falhas.length > 0) {
    throw new Error(
      `dados indisponíveis para ${falhas.length} senador(es) no período ` +
        `${periodo?.inicio ?? leg.inicio}–${periodo?.fim ?? 'hoje'}: ${falhas.join(', ')}`,
    )
  }

  // 5. Vetores normalizados POR MÊS DE MANDATO
  const cods = senadores.map((s) => s.codigo)
  const mesesPorSen = senadores.map(
    (s) => s.mesesAtivos ?? mesesAtivos(s.dataInicioExercicio ?? leg.inicio, hoje),
  )

  // Fase de registros: só as contagens. Sem z-score, percentil nem shrinkage, porque
  // a referência ainda não tem meses de exercício para medir.
  const normalizacao = semNota ? null : (() => {
    // Taxas BRUTAS (sem shrinkage) — usadas para calcular médias do grupo e
    // também para registrar idsTotalBruto (transparência).
    const rawTaxa = {
      produtividade: cods.map(
        (c, i) => (rawMap[c]?.produtividadePonderada ?? 0) / mesesPorSen[i],
      ),
      efetividade: cods.map((c) => {
        const r = rawMap[c]
        return r && r.efetividadeBase > 0
          ? r.efetividadePonderada / r.efetividadeBase
          : 0
      }),
      participacao: cods.map((c) => {
        const r = rawMap[c]
        if (!r) return 0
        const plen =
          r.votacoesTotal > 0 ? r.votacoesPresentes / r.votacoesTotal : 0
        const com =
          (r.votacoesComissaoTotal ?? 0) > 0
            ? (r.votacoesComissaoPresentes ?? 0) /
              (r.votacoesComissaoTotal ?? 1)
            : plen
        return 0.6 * plen + 0.4 * com
      }),
      fiscalizacao: cods.map((c, i) => {
        const r = rawMap[c]
        if (!r) return 0
        const base = r.relatoriasTotal / mesesPorSen[i]
        const ajuste = 1 / (1 + 0.3 * r.cargosLideranca)
        return base * ajuste
      }),
      ceap: cods.map((c, i) => {
        const total = (rawMap[c]?.ceapTotalAno ?? 0) / mesesPorSen[i]
        const bd = ceapBreakdown[c]
        const pctDivulg = bd && bd.total > 0 ? bd.divulgacao / bd.total : 0
        const fatorDivulg = 1 - 0.6 * pctDivulg
        return -total / Math.max(fatorDivulg, 0.4)
      }),
      transparencia: cods.map((c, i) => {
        const r = rawMap[c]
        if (!r) return 0
        return (r.discursosTotal + 0.5 * r.apartesTotal) / mesesPorSen[i]
      }),
    }

    // Elegíveis ao prêmio da legislatura: definem a distribuição de referência
    // (média do shrinkage e z-score). Quem exerceu menos que o mínimo continua
    // pontuado contra essa régua, mas fora da disputa do prêmio.
    const elegiveis = mesesPorSen.map((m) => m >= mesesMin)
    const nElegiveis = elegiveis.filter(Boolean).length
    console.log(
      `[ranking] ${nElegiveis}/${cods.length} elegíveis ao prêmio ` +
        `(≥${mesesMin} meses de exercício ` +
        `${periodo ? `em ${periodo.inicio}–${periodo.fim}` : `na ${leg.rotulo}`})`,
    )

    // Referência vazia daria média e desvio de uma população inexistente e notas
    // zeradas publicadas como se fossem medidas: falha em vez de gravar.
    if (nElegiveis === 0) {
      throw new Error(
        `ranking: nenhum senador com ${mesesMin} meses de exercício para formar a referência ` +
          `${periodo ? `de ${periodo.inicio}–${periodo.fim}` : `da ${leg.rotulo}`}; a nota não pode ser calculada`,
      )
    }

    // Médias do grupo por dimensão (média das taxas brutas dos elegíveis)
    const mediaElegiveis = (v: number[]): number => {
      if (nElegiveis === 0) return v.reduce((a, b) => a + b, 0) / (v.length || 1)
      return v.reduce((acc, x, i) => acc + (elegiveis[i] ? x : 0), 0) / nElegiveis
    }
    const medias = {
      produtividade: mediaElegiveis(rawTaxa.produtividade),
      // Quem não tem proposta normativa não informa a distribuição de sucesso.
      efetividade: (() => {
        const base = cods.map((c, i) => ({ r: rawMap[c].tramitacao, elegivel: elegiveis[i] }))
          .filter((x) => x.elegivel && x.r.normativas > 0)
        return base.reduce((acc, x) => acc + x.r.proporcao, 0) / (base.length || 1)
      })(),
      participacao: mediaElegiveis(rawTaxa.participacao),
      fiscalizacao: mediaElegiveis(rawTaxa.fiscalizacao),
      ceap: mediaElegiveis(rawTaxa.ceap),
      transparencia: mediaElegiveis(rawTaxa.transparencia),
    }

    // IDS v3: aplica shrinkage por dimensão. Numerador/denominador respeitam
    // a forma matemática original (taxa por mês, ou razão de pesos para efetividade).
    const vetor = {
      produtividade: cods.map((c, i) =>
        shrinkRate(
          rawMap[c]?.produtividadePonderada ?? 0,
          mesesPorSen[i],
          medias.produtividade,
        ),
      ),
      efetividade: cods.map((c) => regularizarEfetividade(rawMap[c].tramitacao, medias.efetividade)),
      participacao: cods.map((c, i) =>
        shrinkRate(
          rawTaxa.participacao[i] * mesesPorSen[i],
          mesesPorSen[i],
          medias.participacao,
        ),
      ),
      fiscalizacao: cods.map((c, i) => {
        const r = rawMap[c]
        const num = (r?.relatoriasTotal ?? 0) / (1 + 0.3 * (r?.cargosLideranca ?? 0))
        return shrinkRate(num, mesesPorSen[i], medias.fiscalizacao)
      }),
      ceap: cods.map((c, i) => {
        const r = rawMap[c]
        const bd = ceapBreakdown[c]
        const pctDivulg = bd && bd.total > 0 ? bd.divulgacao / bd.total : 0
        const fatorDivulg = Math.max(1 - 0.6 * pctDivulg, 0.4)
        const num = -(r?.ceapTotalAno ?? 0) / fatorDivulg
        return shrinkRate(num, mesesPorSen[i], medias.ceap)
      }),
      transparencia: cods.map((c, i) => {
        const r = rawMap[c]
        const num = (r?.discursosTotal ?? 0) + 0.5 * (r?.apartesTotal ?? 0)
        return shrinkRate(num, mesesPorSen[i], medias.transparencia)
      }),
    }

    const dimsDeDistribuicao = ['produtividade', 'participacao', 'fiscalizacao', 'ceap', 'transparencia'] as const
    if (dimsDeDistribuicao.every((d) => distribuicaoDegenerada(vetor[d].filter((_, i) => elegiveis[i])))) {
      throw new Error(
        `ranking: a referência de ${nElegiveis} senador(es) ficou degenerada em todas as dimensões ` +
          `(valores idênticos); a nota não pode ser calculada`,
      )
    }

    const norm = {
      produtividade: zscorePercentil(vetor.produtividade, 'produtividade', elegiveis),
      efetividade: percentisEfetividade(vetor.efetividade, elegiveis, cods.map((c) => rawMap[c].tramitacao.normativas > 0)),
      participacao: zscorePercentil(vetor.participacao, 'participacao', elegiveis),
      fiscalizacao: zscorePercentil(vetor.fiscalizacao, 'fiscalizacao', elegiveis),
      ceap: zscorePercentil(vetor.ceap, 'ceap', elegiveis),
      transparencia: zscorePercentil(vetor.transparencia, 'transparencia', elegiveis),
    }

    // Versão BRUTA das dimensões (sem shrinkage), só para registrar idsTotalBruto.
    // Não vai pro ranking principal; é exibida no detalhe de cada senador.
    const normBruto = {
      produtividade: zscorePercentil(rawTaxa.produtividade, 'produtividade_bruto', elegiveis),
      efetividade: percentisEfetividade(rawTaxa.efetividade, elegiveis, cods.map((c) => rawMap[c].tramitacao.normativas > 0)),
      participacao: zscorePercentil(rawTaxa.participacao, 'participacao_bruto', elegiveis),
      fiscalizacao: zscorePercentil(rawTaxa.fiscalizacao, 'fiscalizacao_bruto', elegiveis),
      ceap: zscorePercentil(rawTaxa.ceap, 'ceap_bruto', elegiveis),
      transparencia: zscorePercentil(rawTaxa.transparencia, 'transparencia_bruto', elegiveis),
    }
    return { vetor, norm, normBruto, elegiveis }
  })()

  // 6. Compõe IDS final
  const resultado: IdsScore[] = senadores
    .map((s, i) => {
      // Fase de registros: sem normalização não há nota nem dimensão.
      const norm = normalizacao?.norm
      const normBruto = normalizacao?.normBruto
      const idsTotal = norm
        ? norm.produtividade[i] * WEIGHTS.produtividade +
          norm.efetividade[i] * WEIGHTS.efetividade +
          norm.participacao[i] * WEIGHTS.participacao +
          norm.fiscalizacao[i] * WEIGHTS.fiscalizacao +
          norm.ceap[i] * WEIGHTS.ceap +
          norm.transparencia[i] * WEIGHTS.transparencia
        : null

      const idsTotalBruto = normBruto
        ? normBruto.produtividade[i] * WEIGHTS.produtividade +
          normBruto.efetividade[i] * WEIGHTS.efetividade +
          normBruto.participacao[i] * WEIGHTS.participacao +
          normBruto.fiscalizacao[i] * WEIGHTS.fiscalizacao +
          normBruto.ceap[i] * WEIGHTS.ceap +
          normBruto.transparencia[i] * WEIGHTS.transparencia
        : undefined

      const r = rawMap[s.codigo]
      const fx = fixos?.get(s.codigo)
      const aux = fx ?? auxiliosMoradia[normalizeNome(s.nome)] ?? {
        auxilioMoradia: false,
        imovelFuncional: false,
      }
      const bd = ceapBreakdown[s.codigo]
      const escCount = fx ? fx.escritoriosCount : escritoriosByName[normalizeNome(s.nome)] ?? 0
      const pctDiv = bd && bd.total > 0 ? bd.divulgacao / bd.total : 0

      return {
        metodologiaVersao: IDS_VERSAO,
        tramitacao: r.tramitacao,
        efetividadeAjustada: normalizacao?.vetor.efetividade[i],
        senadorCod: s.codigo,
        nome: s.nome,
        partido: s.partido,
        uf: s.uf,
        bloco: s.bloco,
        fotoUrl: s.fotoUrl,
        dataInicioExercicio: s.dataInicioExercicio ?? leg.inicio,
        mesesAtivos: mesesPorSen[i],
        mesesPremio: s.mesesPremio ?? mesesPorSen[i],
        idsTotal: idsTotal === null ? null : Math.round(idsTotal * 10) / 10,
        dimProdutividade: norm?.produtividade[i] ?? null,
        dimEfetividade: norm?.efetividade[i] ?? null,
        dimParticipacao: norm?.participacao[i] ?? null,
        dimFiscalizacao: norm?.fiscalizacao[i] ?? null,
        dimCeap: norm?.ceap[i] ?? null,
        dimTransparencia: norm?.transparencia[i] ?? null,
        autoriasTotal: r?.autoriasTotal ?? 0,
        autoriasAprovadas: r?.autoriasAprovadas ?? 0,
        votacaoPresentes: r?.votacoesPresentes ?? 0,
        votacoesTotal: r?.votacoesTotal ?? 0,
        votacoesComissaoPresentes: r?.votacoesComissaoPresentes ?? 0,
        votacoesComissaoTotal: r?.votacoesComissaoTotal ?? 0,
        relatoriasTotal: r?.relatoriasTotal ?? 0,
        discursosTotal: r?.discursosTotal ?? 0,
        apartesTotal: r?.apartesTotal ?? 0,
        ceapTotalAno: r?.ceapTotalAno ?? 0,
        ceapDivulgacao: bd?.divulgacao ?? 0,
        ceapEscritorio: bd?.escritorio ?? 0,
        ceapLocomocao: bd?.locomocao ?? 0,
        ceapConsultoria: bd?.consultoria ?? 0,
        ceapOutros: bd?.outros ?? 0,
        pctDivulgacao: Math.round(pctDiv * 1000) / 10,
        escritoriosCount: escCount,
        cargosLideranca: r?.cargosLideranca ?? 0,
        cargosTitulos: r?.cargosTitulos ?? [],
        auxilioMoradia: aux.auxilioMoradia,
        imovelFuncional: aux.imovelFuncional,
        status: s.status,
        confianca: s.confianca,
        idsTotalBruto: idsTotalBruto === undefined ? undefined : Math.round(idsTotalBruto * 10) / 10,
        emExercicio: s.emExercicio !== false,
        dataFimExercicio: s.dataFimExercicio,
        elegivelPremio: normalizacao ? normalizacao.elegiveis[i] : false,
      }
    })
    .sort((a, b) =>
      a.idsTotal === null || b.idsTotal === null ? a.nome.localeCompare(b.nome, 'pt-BR') : b.idsTotal - a.idsTotal,
    )
  calculadoPara.set(resultado, leg.numero)
  return resultado
}

/** Campos do dia da coleta, tomados do último ranking gravado da legislatura. */
async function lerFixosDoUltimoRanking(
  env: Env,
  leg: Legislatura,
): Promise<Map<string, { auxilioMoradia: boolean; imovelFuncional: boolean; escritoriosCount: number }>> {
  const fixos = new Map<string, { auxilioMoradia: boolean; imovelFuncional: boolean; escritoriosCount: number }>()
  const { results } = await env.SENADO_DB.prepare(
    `SELECT senador_cod, auxilio_moradia, imovel_funcional, escritorios_count FROM ranking_snapshots
     WHERE legislatura = ?
       AND computed_at = (SELECT MAX(computed_at) FROM ranking_snapshots WHERE legislatura = ?)`,
  ).bind(leg.numero, leg.numero).all<{ senador_cod: string; auxilio_moradia: number; imovel_funcional: number; escritorios_count: number }>()
  for (const r of results ?? []) {
    fixos.set(String(r.senador_cod), {
      auxilioMoradia: Boolean(r.auxilio_moradia),
      imovelFuncional: Boolean(r.imovel_funcional),
      escritoriosCount: Number(r.escritorios_count ?? 0),
    })
  }
  console.log(`[ranking] ${leg.rotulo} encerrada: auxílio-moradia, imóvel e escritórios de ${fixos.size} senadores vêm do último ranking gravado`)
  return fixos
}

/** Legislatura para a qual cada resultado de `computeRanking` foi calculado. */
const calculadoPara = new WeakMap<IdsScore[], number>()

export interface OpcoesPersistencia {
  /** Legislatura do snapshot. Sem ela vale a corrente. */
  legislatura?: number
  /**
   * Falso na fase de registros: as notas gravadas são só contagens, não se publicam.
   * Sem ele vale o que `reguaVigente` diz para a legislatura no dia de hoje.
   */
  publicaNota?: boolean
}

export async function persistRanking(
  env: Env,
  scores: IdsScore[],
  opcoes: OpcoesPersistencia = {},
): Promise<void> {
  const legislatura = opcoes.legislatura ?? legislaturaCorrente(env).numero
  // O cálculo e o rótulo têm de ser da mesma legislatura: gravar a coorte de uma
  // como se fosse de outra faria o "mais recente" de todas as rotas mentir.
  const calculada = calculadoPara.get(scores)
  if (calculada !== undefined && calculada !== legislatura) {
    throw new Error(`ranking calculado para a ${calculada}ª legislatura não pode ser gravado como da ${legislatura}ª`)
  }
  const publicaNota = opcoes.publicaNota ?? reguaVigente(legislaturaDe(legislatura), hojeBrasilia(env)).publicaNota
  if (publicaNota && scores.some((s) => s.idsTotal === null)) {
    throw new Error(`ranking da ${legislatura}ª legislatura sem nota não pode ser gravado como publicado`)
  }
  const computedAt = agora(env).toISOString()

  const stmt = env.SENADO_DB.prepare(
    `INSERT INTO ranking_snapshots
     (computed_at, senador_cod, nome, partido, uf, bloco, foto_url,
      data_inicio_exercicio, meses_ativos, auxilio_moradia, imovel_funcional,
      ids_total, dim_produtividade, dim_efetividade, dim_participacao,
      dim_fiscalizacao, dim_ceap, dim_transparencia,
      autorias_total, autorias_aprovadas, votacoes_presentes, votacoes_total,
      votacoes_comissao_presentes, votacoes_comissao_total,
      relatorias_total, discursos_total, apartes_total,
      cargos_lideranca, cargos_titulos,
      ceap_total_ano, ceap_divulgacao, ceap_escritorio, ceap_locomocao,
      ceap_consultoria, ceap_outros, pct_divulgacao, escritorios_count,
      status, confianca, ids_total_bruto,
      em_exercicio, data_fim_exercicio, elegivel_premio,
      metodologia_versao, tramitacao_json, efetividade_ajustada,
      legislatura, publica_nota, meses_premio)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )

  // Um único batch transacional: nunca deixar metade de um novo snapshot.
  await env.SENADO_DB.batch(
    scores.map((s) =>
      stmt.bind(
        computedAt,
        s.senadorCod, s.nome, s.partido, s.uf, s.bloco, s.fotoUrl ?? '',
        s.dataInicioExercicio ?? legislaturaDe(legislatura).inicio,
        s.mesesAtivos ?? 0,
        s.auxilioMoradia ? 1 : 0,
        s.imovelFuncional ? 1 : 0,
        // Colunas NOT NULL: sem nota publicada grava 0 e `publica_nota = 0` manda na leitura.
        publicaNota ? s.idsTotal : 0, publicaNota ? s.dimProdutividade : 0, publicaNota ? s.dimEfetividade : 0,
        publicaNota ? s.dimParticipacao : 0, publicaNota ? s.dimFiscalizacao : 0, publicaNota ? s.dimCeap : 0,
        publicaNota ? s.dimTransparencia : 0,
        s.autoriasTotal, s.autoriasAprovadas, s.votacaoPresentes, s.votacoesTotal,
        s.votacoesComissaoPresentes ?? 0, s.votacoesComissaoTotal ?? 0,
        s.relatoriasTotal, s.discursosTotal, s.apartesTotal,
        s.cargosLideranca ?? 0,
        JSON.stringify(s.cargosTitulos ?? []),
        s.ceapTotalAno,
        s.ceapDivulgacao ?? 0, s.ceapEscritorio ?? 0,
        s.ceapLocomocao ?? 0, s.ceapConsultoria ?? 0,
        s.ceapOutros ?? 0, s.pctDivulgacao ?? 0,
        s.escritoriosCount ?? 0,
        s.status ?? null, s.confianca ?? null, publicaNota ? s.idsTotalBruto ?? null : null,
        s.emExercicio === false ? 0 : 1,
        s.dataFimExercicio ?? null,
        s.elegivelPremio === false ? 0 : 1,
        s.metodologiaVersao ?? 'v4',
        s.tramitacao ? JSON.stringify(s.tramitacao) : null,
        publicaNota ? s.efetividadeAjustada ?? null : null,
        legislatura, publicaNota ? 1 : 0,
        s.mesesPremio ?? null,
      ),
    ),
  )
  console.log(`[ranking] ${scores.length} scores persistidos em ${computedAt}`)

  await podarRankings(env)
}

/**
 * Quantos rankings recentes ficam sempre, além do que a regra abaixo protege.
 */
export const RANKINGS_RECENTES = 30

/**
 * Poda `ranking_snapshots` sem perder o que se cita ou se usa:
 *  - nunca apaga o ranking fixado para o prêmio (`premiacao_config`) nem os
 *    usados por edição (`premiacao_edicoes.snapshot`);
 *  - guarda o último de cada semana (segunda a domingo, em UTC);
 *  - os 30 mais recentes continuam, sejam quais forem.
 * Devolve quantos instantes foram apagados.
 */
export async function podarRankings(env: Env, recentes = RANKINGS_RECENTES): Promise<number> {
  const linhas = (await env.SENADO_DB.prepare(
    `SELECT DISTINCT computed_at AS ts, legislatura AS leg FROM ranking_snapshots ORDER BY computed_at DESC`,
  ).all<{ ts: string; leg: number }>()).results ?? []
  const instantes = [...new Set(linhas.map((r) => String(r.ts)))]

  // Cada legislatura tem os próprios recentes e o próprio "último da semana".
  const protegidos = new Set<string>()
  const porLeg = new Map<number, string[]>()
  for (const r of linhas) {
    const l = porLeg.get(Number(r.leg)) ?? []
    l.push(String(r.ts))
    porLeg.set(Number(r.leg), l) // lista decrescente
  }
  for (const lista of porLeg.values()) {
    for (const ts of lista.slice(0, recentes)) protegidos.add(ts)
    const ultimoDaSemana = new Map<string, string>()
    for (const ts of lista) {
      const semana = semanaUtc(ts)
      if (!ultimoDaSemana.has(semana)) ultimoDaSemana.set(semana, ts)
    }
    for (const ts of ultimoDaSemana.values()) protegidos.add(ts)
  }

  // Tabelas do prêmio podem não existir em banco antigo: sem elas, não há o que proteger.
  for (const consulta of [
    `SELECT valor AS ts FROM premiacao_config WHERE chave LIKE 'snapshot_leg%'`,
    // Ranking final de legislatura encerrada: não se apaga nunca.
    `SELECT snapshot_final AS ts FROM legislaturas WHERE snapshot_final IS NOT NULL`,
    `SELECT DISTINCT substr(fonte, 10) AS ts FROM premiacao_edicoes WHERE fonte LIKE 'snapshot:%'`,
  ]) {
    try {
      for (const r of (await env.SENADO_DB.prepare(consulta).all<{ ts: string }>()).results ?? []) {
        if (r.ts) protegidos.add(String(r.ts))
      }
    } catch { /* tabela ausente */ }
  }

  const apagar = instantes.filter((ts) => !protegidos.has(ts))
  for (const ts of apagar) {
    await env.SENADO_DB.prepare(`DELETE FROM ranking_snapshots WHERE computed_at = ?`).bind(ts).run()
  }
  return apagar.length
}

/** Segunda-feira (UTC) da semana do instante, como AAAA-MM-DD. */
function semanaUtc(ts: string): string {
  const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(ts) ? ts : ts.replace(' ', 'T') + 'Z')
  const dia = (d.getUTCDay() + 6) % 7
  d.setUTCDate(d.getUTCDate() - dia)
  return d.toISOString().slice(0, 10)
}

/** Um snapshot de ranking com a data real em que foi calculado. */
export interface RankingSnapshot {
  computedAt: string
  scores: IdsScore[]
  metodologiaVersao: string
}

export function rowToScore(r: Record<string, unknown>): IdsScore {
  // Sem `publica_nota` (banco antigo) vale publicada, como as linhas de antes da coluna.
  const semNota = r.publica_nota != null && Number(r.publica_nota) === 0
  const nota = (v: unknown): number | null => (semNota ? null : Number(v))
  let cargosTitulos: string[] = []
  try {
    cargosTitulos = JSON.parse(String(r.cargos_titulos ?? '[]'))
  } catch {
    cargosTitulos = []
  }

  let tramitacao: IdsScore['tramitacao']
  if (r.tramitacao_json) tramitacao = JSON.parse(String(r.tramitacao_json)) as IdsScore['tramitacao']
  return {
    metodologiaVersao: String(r.metodologia_versao ?? 'v4'),
    tramitacao,
    efetividadeAjustada: semNota || r.efetividade_ajustada == null ? undefined : Number(r.efetividade_ajustada),
    senadorCod: String(r.senador_cod),
    nome: String(r.nome),
    partido: nomePartido(r.partido),
    uf: String(r.uf ?? ''),
    bloco: String(r.bloco ?? ''),
    fotoUrl: fotoHttps(String(r.foto_url ?? '')),
    dataInicioExercicio: String(r.data_inicio_exercicio ?? legislaturaDe(Number(r.legislatura ?? 57)).inicio),
    mesesAtivos: Number(r.meses_ativos ?? 0),
    mesesPremio: r.meses_premio != null ? Number(r.meses_premio) : undefined,
    auxilioMoradia: Boolean(r.auxilio_moradia),
    imovelFuncional: Boolean(r.imovel_funcional),
    idsTotal: nota(r.ids_total),
    dimProdutividade: nota(r.dim_produtividade),
    dimEfetividade: nota(r.dim_efetividade),
    dimParticipacao: nota(r.dim_participacao),
    dimFiscalizacao: nota(r.dim_fiscalizacao),
    dimCeap: nota(r.dim_ceap),
    dimTransparencia: nota(r.dim_transparencia),
    autoriasTotal: Number(r.autorias_total),
    autoriasAprovadas: Number(r.autorias_aprovadas),
    votacaoPresentes: Number(r.votacoes_presentes),
    votacoesTotal: Number(r.votacoes_total),
    relatoriasTotal: Number(r.relatorias_total),
    discursosTotal: Number(r.discursos_total),
    apartesTotal: Number(r.apartes_total ?? 0),
    votacoesComissaoPresentes: Number(r.votacoes_comissao_presentes ?? 0),
    votacoesComissaoTotal: Number(r.votacoes_comissao_total ?? 0),
    ceapTotalAno: Number(r.ceap_total_ano),
    ceapDivulgacao: Number(r.ceap_divulgacao ?? 0),
    ceapEscritorio: Number(r.ceap_escritorio ?? 0),
    ceapLocomocao: Number(r.ceap_locomocao ?? 0),
    ceapConsultoria: Number(r.ceap_consultoria ?? 0),
    ceapOutros: Number(r.ceap_outros ?? 0),
    pctDivulgacao: Number(r.pct_divulgacao ?? 0),
    escritoriosCount: Number(r.escritorios_count ?? 0),
    cargosLideranca: Number(r.cargos_lideranca ?? 0),
    cargosTitulos,
    status: (r.status ?? undefined) as IdsScore['status'],
    confianca: (r.confianca ?? undefined) as IdsScore['confianca'],
    idsTotalBruto: !semNota && r.ids_total_bruto != null ? Number(r.ids_total_bruto) : undefined,
    // Snapshots anteriores ao IDS v4 não têm as colunas: default = em
    // exercício e elegível, que era o universo do ranking na época.
    emExercicio: r.em_exercicio != null ? Boolean(Number(r.em_exercicio)) : true,
    dataFimExercicio: (r.data_fim_exercicio ?? undefined) as string | undefined,
    elegivelPremio:
      r.elegivel_premio != null ? Boolean(Number(r.elegivel_premio)) : true,
  }
}

/**
 * Lê um snapshot do ranking devolvendo também o `computed_at` real.
 *
 * `computedAt` fixa um snapshot específico — é o que a premiação usa para não
 * mudar de vencedor a cada recálculo do cron. Sem ele, lê o mais recente.
 * Devolve null quando o snapshot pedido não existe (ou a tabela está vazia).
 */
export async function getRankingSnapshot(
  env: Env,
  computedAt?: string,
  legislatura?: number,
): Promise<RankingSnapshot | null> {
  let ts = computedAt
  if (!ts) {
    // Só o "mais recente" depende da legislatura; um instante pedido já é único.
    const latest = await env.SENADO_DB.prepare(
      `SELECT MAX(computed_at) as ts FROM ranking_snapshots WHERE legislatura = ?`,
    ).bind(legislatura ?? legislaturaCorrente(env).numero).first<{ ts: string }>()
    ts = latest?.ts ?? undefined
  }
  if (!ts) return null

  // Com a legislatura pedida, só as linhas dela: duas legislaturas gravadas no mesmo instante
  // (relógio simulado, ou jobs que rodam juntos) não podem se misturar.
  const rows = await (legislatura === undefined
    ? env.SENADO_DB.prepare(`SELECT * FROM ranking_snapshots WHERE computed_at = ? ORDER BY ids_total DESC`).bind(ts)
    : env.SENADO_DB.prepare(`SELECT * FROM ranking_snapshots WHERE computed_at = ? AND legislatura = ? ORDER BY ids_total DESC`).bind(ts, legislatura)
  ).all<Record<string, unknown>>()

  const scores = (rows.results ?? []).map(rowToScore)
  if (scores.length === 0) return null

  const versoes = new Set(scores.map((s) => s.metodologiaVersao))
  if (versoes.size !== 1) throw new Error('snapshot mistura metodologias incompatíveis')
  return { computedAt: ts, scores, metodologiaVersao: scores[0].metodologiaVersao ?? 'v4' }
}

/** Lista os snapshots disponíveis, do mais recente para o mais antigo. */
export async function listSnapshots(
  env: Env,
  legislatura?: number,
): Promise<{ computedAt: string; total: number }[]> {
  const rows = await env.SENADO_DB.prepare(
    `SELECT computed_at, COUNT(*) as total FROM ranking_snapshots
     WHERE legislatura = ? GROUP BY computed_at ORDER BY computed_at DESC`,
  ).bind(legislatura ?? legislaturaCorrente(env).numero).all<{ computed_at: string; total: number }>()

  return (rows.results ?? []).map((r) => ({
    computedAt: String(r.computed_at),
    total: Number(r.total),
  }))
}

export async function getLatestRanking(env: Env, legislatura?: number): Promise<IdsScore[]> {
  const snap = await getRankingSnapshot(env, undefined, legislatura)
  return snap?.scores ?? []
}
