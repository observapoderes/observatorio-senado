// Geometria do plenário: 81 cadeiras, 3 por unidade da federação, em 27 raios.
// Fonte: DESIGN.md, seções 1 e 6. Funções puras, sem React.

/** Regiões na ordem do relógio a partir do alto, cada uma com seus estados em ordem de vizinhança. */
export const RAIOS_POR_REGIAO: { id: string; nome: string; ufs: string[] }[] = [
  { id: 'NE', nome: 'Nordeste', ufs: ['MA', 'PI', 'CE', 'RN', 'PB', 'PE', 'AL', 'SE', 'BA'] },
  { id: 'SE', nome: 'Sudeste', ufs: ['ES', 'RJ', 'MG', 'SP'] },
  { id: 'S', nome: 'Sul', ufs: ['PR', 'SC', 'RS'] },
  { id: 'CO', nome: 'Centro-Oeste', ufs: ['MS', 'GO', 'DF', 'MT'] },
  { id: 'N', nome: 'Norte', ufs: ['RO', 'AC', 'AM', 'RR', 'AP', 'PA', 'TO'] },
]

export const ORDEM_UFS: string[] = RAIOS_POR_REGIAO.flatMap((r) => r.ufs)

export const LARGURA_RAIO = 11
export const CORREDOR = 12.6
export const INICIO = CORREDOR / 2 // 6,3°
export const CENTRO = 120
/** Fileiras de dentro para fora: [raio interno, raio externo]. */
export const FILEIRAS: [number, number][] = [
  [42, 60],
  [65, 88],
  [93, 120],
]
export const RAIO_SIGLA = 129
export const VIEWBOX = '-16 -16 272 272'

/** Ângulo (graus, 0 = norte, sentido do relógio) onde cada UF começa e termina. */
export function angulosDaUf(uf: string): { ini: number; fim: number } {
  let ang = INICIO
  for (const regiao of RAIOS_POR_REGIAO) {
    for (const u of regiao.ufs) {
      if (u === uf) return { ini: ang, fim: ang + LARGURA_RAIO }
      ang += LARGURA_RAIO
    }
    ang += CORREDOR
  }
  throw new Error(`UF desconhecida: ${uf}`)
}

const arred = (n: number) => Math.round(n * 100) / 100

/** Ponto no raio `r`, ângulo `g` (graus, 0 = norte). */
export function ponto(r: number, g: number): [number, number] {
  const t = ((g - 90) * Math.PI) / 180
  return [arred(CENTRO + r * Math.cos(t)), arred(CENTRO + r * Math.sin(t))]
}

const par = ([x, y]: [number, number]) => `${x} ${y}`

/** Setor de lados paralelos: a folga tem a mesma largura de dentro a fora. */
export function setor(ini: number, fim: number, r0: number, r1: number, folga: number): string {
  const d = (r: number) => (Math.asin(folga / 2 / r) * 180) / Math.PI
  return (
    `M${par(ponto(r0, ini + d(r0)))}L${par(ponto(r1, ini + d(r1)))}` +
    `A${r1} ${r1} 0 0 1 ${par(ponto(r1, fim - d(r1)))}L${par(ponto(r0, fim - d(r0)))}` +
    `A${r0} ${r0} 0 0 0 ${par(ponto(r0, ini + d(r0)))}Z`
  )
}

/** Caminho da cadeira da UF na fileira 0 (dentro), 1 ou 2 (fora). */
export function caminhoCadeira(uf: string, fileira: 0 | 1 | 2, folga = 4): string {
  const { ini, fim } = angulosDaUf(uf)
  const [r0, r1] = FILEIRAS[fileira]
  return setor(ini, fim, r0, r1, folga)
}

/** Raio inteiro da UF (alvo de toque e contorno de destaque), com margem `fora` além das cadeiras. */
export function caminhoRaio(uf: string, dentro = 0, fora = 0): string {
  const { ini, fim } = angulosDaUf(uf)
  return setor(ini, fim, FILEIRAS[0][0] - dentro, FILEIRAS[2][1] + fora, 0)
}

/** Posição da sigla: raio 129, no meio do raio da UF. */
export function posicaoSigla(uf: string): { x: number; y: number } {
  const { ini, fim } = angulosDaUf(uf)
  const [x, y] = ponto(RAIO_SIGLA, (ini + fim) / 2)
  return { x, y }
}

export interface CadeiraBase {
  nome: string
  /** Ano da eleição da cadeira (2018 ou 2022); ausente se a fonte falhar. */
  eleitoEm?: number | null
}

/**
 * Distribui as cadeiras de uma UF nas 3 fileiras (de dentro para fora).
 * Com `eleitoEm` em todas: fileira de dentro = a eleita em 2022; as de fora = 2018 em ordem alfabética.
 * Sem o dado (ou com dado incoerente): ordem alfabética nas três.
 * Sobram posições `null` (cadeira vaga).
 */
export function distribuirFileiras<T extends CadeiraBase>(cadeiras: T[]): [T | null, T | null, T | null] {
  const porNome = (a: T, b: T) => a.nome.localeCompare(b.nome, 'pt-BR')
  const lista = cadeiras.slice(0, 3)
  const completo = lista.length > 0 && lista.every((c) => c.eleitoEm === 2018 || c.eleitoEm === 2022)
  const dentro = completo ? lista.filter((c) => c.eleitoEm === 2022) : []
  const fora = completo ? lista.filter((c) => c.eleitoEm === 2018) : []
  if (completo && dentro.length <= 1 && fora.length <= 2) {
    const f = fora.sort(porNome)
    return [dentro[0] ?? null, f[0] ?? null, f[1] ?? null]
  }
  const ord = lista.slice().sort(porNome)
  return [ord[0] ?? null, ord[1] ?? null, ord[2] ?? null]
}
