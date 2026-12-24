import type { Env, IdsScore } from '../types'
import { concorreAoPremio } from './premiacao'
import { hojeBrasilia, legislatura, legislaturaCorrente, MESES_PREMIO, reguaVigente } from './legislatura'

/**
 * Meses de exercício que dão posição no ranking da legislatura hoje: 6 ou 12 na
 * legislatura nova (a régua da nota), 24 depois do 24º mês e na legislatura
 * encerrada (a régua do prêmio). Nulo na fase de registros, sem nota nem posição.
 */
export function mesesMinPosicaoDe(env: Pick<Env, 'ENVIRONMENT' | 'RELOGIO_SIMULADO'>, numeroLegislatura?: number): number | null {
  const leg = numeroLegislatura === undefined ? legislaturaCorrente(env) : legislatura(numeroLegislatura)
  return reguaVigente(leg, hojeBrasilia(env)).mesesMinPosicao
}

/**
 * Posição única no ranking: calculada aqui e só aqui, entre quem cumpre a régua
 * de posição da legislatura (`mesesMinPosicaoDe`: nos 24 meses do prêmio,
 * `concorreAoPremio`). Quem não cumpre, ou está sem nota, não tem posição (`null`).
 *
 * Ordem, do primeiro critério ao último:
 *   1. IDS (nota publicada, uma casa decimal), maior primeiro;
 *   2. IDS bruto, maior primeiro;
 *   3. meses de exercício, mais meses primeiro;
 *   4. nome, ordem alfabética em português;
 *   5. código do senador, para o resultado nunca depender da ordem de entrada.
 * Não há posições repetidas: com os mesmos critérios, a posição é a mesma em
 * qualquer rota, filtro ou ordenação.
 */
export function compararPorIds(a: IdsScore, b: IdsScore): number {
  return (
    (b.idsTotal ?? 0) - (a.idsTotal ?? 0) ||
    (b.idsTotalBruto ?? 0) - (a.idsTotalBruto ?? 0) ||
    (b.mesesAtivos ?? 0) - (a.mesesAtivos ?? 0) ||
    a.nome.localeCompare(b.nome, 'pt-BR') ||
    a.senadorCod.localeCompare(b.senadorCod)
  )
}

/**
 * Início da série comparável. Até 22/12/2026 ao meio-dia (15:00 UTC), os discursos e
 * apartes vinham com contagem errada e a presença no plenário só contava quem votou.
 * Comparar com um ranking anterior mostraria como subida ou queda o que foi só a
 * correção, e um prêmio apurado antes disso não pode ser aprovado.
 */
export const CALCULO_COMPARAVEL_DESDE = '2026-12-22T15:00:00'

/**
 * Quem tem posição: nota publicada, na coorte de referência e com `mesesMin` meses
 * de exercício. Sem `mesesMin` valem os 24 do prêmio. Nulo: ninguém.
 */
export function concorrentesOrdenados<T extends IdsScore>(scores: T[], mesesMin: number | null = MESES_PREMIO): T[] {
  if (mesesMin === null) return []
  return scores.filter((s) => s.idsTotal !== null && concorreAoPremio(s, mesesMin)).sort(compararPorIds)
}

/** código do senador → posição (1 a N). Quem não tem posição não está no mapa. */
export function posicoesDoPremio(scores: IdsScore[], mesesMin: number | null = MESES_PREMIO): Map<string, number> {
  return new Map(concorrentesOrdenados(scores, mesesMin).map((s, i) => [s.senadorCod, i + 1]))
}

export type ScorePublico = IdsScore & {
  posicao: number | null
  concorrePremio: boolean
  emExercicio: boolean
  eleitoEm?: number
}

/** Acrescenta os campos públicos de posição. `eleitoEm` por código; ausente quando a fonte não o trouxe. */
export function anotarScores(
  scores: IdsScore[],
  eleitoEm: Map<string, number> = new Map(),
  mesesMinPosicao: number | null = MESES_PREMIO,
): ScorePublico[] {
  const pos = posicoesDoPremio(scores, mesesMinPosicao)
  return scores.map((s) => {
    const ano = eleitoEm.get(s.senadorCod)
    return {
      ...s,
      posicao: pos.get(s.senadorCod) ?? null,
      // `concorrePremio` segue querendo dizer 24 meses, ainda que a posição venha da régua da nota.
      concorrePremio: s.idsTotal !== null && concorreAoPremio(s),
      emExercicio: s.emExercicio !== false,
      ...(ano ? { eleitoEm: ano } : {}),
    }
  })
}
