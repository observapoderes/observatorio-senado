// Dados do ranking lidos no build (servidor), para gerar uma página por senador.
// Sem a API, o build falha de propósito: publicar o site sem as páginas dos senadores seria pior.
import { legislaturaCorrenteDoBuild } from './legislatura-build'
import type { LegislaturaCorrente } from './legislatura'
import { mediasDoSenado, type MediasDoSenado } from './senador'
import type { IdsScore, RankingResponse } from './types'

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'https://api.observasenado.org'

let memo: Promise<RankingResponse> | null = null

/** Uma leitura do ranking por processo de build, repetida por todas as páginas. O parâmetro evita ranking guardado de um build antigo. */
export function rankingDoBuild(): Promise<RankingResponse> {
  memo ??= (async () => {
    let res: Response
    try {
      res = await fetch(`${API_URL}/api/ranking?build=${Date.now()}`, { cache: 'force-cache', signal: AbortSignal.timeout(60_000) })
    } catch (e) {
      throw new Error(`Build interrompido: a API do ranking (${API_URL}/api/ranking) não respondeu (${(e as Error).message}). As páginas dos senadores precisam dela. Suba a API ou defina NEXT_PUBLIC_API_URL.`)
    }
    if (!res.ok) throw new Error(`Build interrompido: ${API_URL}/api/ranking respondeu ${res.status}. As páginas dos senadores precisam do ranking.`)
    const r = (await res.json()) as RankingResponse
    const leg = await legislaturaCorrenteDoBuild()
    conferirRanking(r, leg)
    return r
  })()
  return memo
}

/** Menos linhas que isto, com nota, é cálculo incompleto; na fase de registros basta uma (a coorte começa pequena). */
export const PISO_COM_NOTA = 50
export const PISO_SEM_NOTA = 1

/**
 * Guarda do build: publicar páginas de senador com ranking incompleto seria pior que não publicar.
 * Em fase com nota, vale a guarda de sempre (piso de linhas, concorrentes e posições). Na fase de registros não há
 * nota nem posição: exige só a coorte (ao menos uma linha) e que a resposta seja da legislatura do build.
 * A posição só é exigida quando a régua de posição já existe (`mesesMinPosicao`) e ao menos um senador a cumpre.
 */
export function conferirRanking(r: RankingResponse, leg: Pick<LegislaturaCorrente, 'numero' | 'publicaNota' | 'mesesMinPosicao'>): void {
  if (typeof r.legislatura === 'number' && r.legislatura !== leg.numero) {
    throw new Error(`Build interrompido: o ranking é da ${r.legislatura}ª Legislatura e o site foi montado para a ${leg.numero}ª. Repita o build.`)
  }
  const piso = leg.publicaNota ? PISO_COM_NOTA : PISO_SEM_NOTA
  if (!Array.isArray(r.data) || r.data.length < piso) {
    throw new Error(`Build interrompido: o ranking veio com ${r.data?.length ?? 0} senadores; o esperado é a coorte da legislatura inteira${leg.publicaNota ? ' (108)' : ''}.`)
  }
  if (!leg.publicaNota) return
  // API de versão anterior à do site não manda a posição: as páginas sairiam dizendo que ninguém concorre.
  const haRegua = leg.mesesMinPosicao !== null
  if (haRegua && (!(Number(r.concorrentes) > 0) || !r.data.some((s) => typeof s.posicao === 'number'))) {
    throw new Error('Build interrompido: o ranking veio sem as posições. Publique a API antes do site.')
  }
  if (!r.data.some((s) => typeof s.idsTotal === 'number')) throw new Error('Build interrompido: o ranking veio sem nota para ninguém, embora a fase publique nota.')
}

export interface DadosDoBuild {
  senador: IdsScore | null
  medias: MediasDoSenado | null
  concorrentes: number | undefined
  computedAt: string | null
}

export async function dadosDoSenador(codigo: string): Promise<DadosDoBuild> {
  const r = await rankingDoBuild()
  const { mesesMinPremio, mesesMinPosicao, publicaNota } = await legislaturaCorrenteDoBuild()
  const senador = r.data.find((s) => s.senadorCod === codigo) ?? null
  return {
    senador: senador ? { ...senador, concorrentes: r.concorrentes, computedAt: r.computedAt ?? null, metodologiaVersao: senador.metodologiaVersao ?? r.metodologiaVersao ?? undefined } : null,
    medias: publicaNota ? mediasDoSenado(r.data, mesesMinPremio, mesesMinPosicao) : null,
    concorrentes: r.concorrentes,
    computedAt: r.computedAt ?? null,
  }
}
