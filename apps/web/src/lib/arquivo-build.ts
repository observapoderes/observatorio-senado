// Arquivo das legislaturas encerradas, lido no build (servidor): uma página por legislatura e por senador do ranking dela.
// Se a API lista uma legislatura arquivada e não devolve o ranking dela, o build falha: melhor não publicar que publicar arquivo vazio.
import { legislaturaDoBuild } from './legislatura-build'
import type { LegislaturaArquivada } from './legislatura'
import { mediasDoSenado, type MediasDoSenado } from './senador'
import type { IdsScore, RankingResponse } from './types'

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'https://api.observasenado.org'

const memo = new Map<number, Promise<RankingResponse>>()

/** Confere o ranking de uma legislatura arquivada; lança erro claro se veio vazio ou de outra legislatura. */
export function conferirRankingArquivado(r: RankingResponse, numero: number): void {
  if (typeof r.legislatura === 'number' && r.legislatura !== numero) {
    throw new Error(`Build interrompido: a API devolveu o ranking da ${r.legislatura}ª Legislatura no pedido da ${numero}ª.`)
  }
  if (!Array.isArray(r.data) || r.data.length === 0) {
    throw new Error(`Build interrompido: a API lista a ${numero}ª Legislatura como arquivada, mas o ranking dela veio vazio. Publicar o arquivo sem ranking seria pior que não publicar.`)
  }
}

/** Uma leitura do ranking de cada legislatura arquivada por processo de build. */
export function rankingArquivadoDoBuild(numero: number): Promise<RankingResponse> {
  let p = memo.get(numero)
  if (!p) {
    p = (async () => {
      let res: Response
      try {
        res = await fetch(`${API_URL}/api/ranking?legislatura=${numero}&build=${Date.now()}`, { cache: 'force-cache', signal: AbortSignal.timeout(60_000) })
      } catch (e) {
        throw new Error(`Build interrompido: a API não respondeu ao ranking da ${numero}ª Legislatura (${(e as Error).message}).`)
      }
      if (!res.ok) throw new Error(`Build interrompido: ${API_URL}/api/ranking?legislatura=${numero} respondeu ${res.status}. A legislatura consta como arquivada.`)
      const r = (await res.json()) as RankingResponse
      conferirRankingArquivado(r, numero)
      return r
    })()
    memo.set(numero, p)
  }
  return p
}

/** As legislaturas arquivadas que a API lista. Cada uma exige o ranking dela (a guarda roda aqui). */
export async function arquivadasDoBuild(): Promise<LegislaturaArquivada[]> {
  const { arquivadas } = await legislaturaDoBuild()
  await Promise.all(arquivadas.map((a) => rankingArquivadoDoBuild(a.numero)))
  return arquivadas
}

export async function arquivoDoBuild(numero: string | number): Promise<LegislaturaArquivada | null> {
  return (await arquivadasDoBuild()).find((a) => String(a.numero) === String(numero)) ?? null
}

export interface DadosArquivados {
  senador: IdsScore | null
  medias: MediasDoSenado | null
  computedAt: string | null
}

export async function dadosDoSenadorArquivado(numero: number, codigo: string, mesesMinPremio: number): Promise<DadosArquivados> {
  const r = await rankingArquivadoDoBuild(numero)
  const senador = r.data.find((s) => s.senadorCod === codigo) ?? null
  return {
    senador: senador ? { ...senador, concorrentes: r.concorrentes, computedAt: r.computedAt ?? null, metodologiaVersao: senador.metodologiaVersao ?? r.metodologiaVersao ?? undefined } : null,
    medias: mediasDoSenado(r.data, mesesMinPremio),
    computedAt: r.computedAt ?? null,
  }
}

/** Quem só está no arquivo: o código de cada senador de cada legislatura arquivada, com a legislatura mais recente em que consta. */
export async function senadoresDoArquivo(): Promise<Map<string, { numero: number; score: IdsScore }>> {
  const mapa = new Map<string, { numero: number; score: IdsScore }>()
  const arquivadas = [...(await arquivadasDoBuild())].sort((a, b) => a.numero - b.numero)
  for (const a of arquivadas) {
    for (const s of (await rankingArquivadoDoBuild(a.numero)).data) mapa.set(s.senadorCod, { numero: a.numero, score: s }) // a mais recente prevalece
  }
  return mapa
}

/**
 * Parâmetros de rota para `generateStaticParams`. A exportação estática recusa uma lista vazia ("missing generateStaticParams"),
 * então, sem legislatura arquivada, vai um valor reservado que o layout transforma em 404 (a página não chega a existir no `out`).
 */
export function ouReserva<T extends Record<string, string>>(lista: T[], reserva: T): T[] {
  return lista.length > 0 ? lista : [reserva]
}
