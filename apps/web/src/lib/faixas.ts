// Faixas de leitura da nota (0 a 100). Descrevem a posição em relação à média,
// que fica perto de 49, e não julgam mérito. Cortes e nomes só existem aqui.
export interface Faixa {
  /** 1 (menor) a 5 (maior): escolhe a cor `nota-1` a `nota-5`. */
  passo: 1 | 2 | 3 | 4 | 5
  de: number
  nome: string
  intervalo: string
}

export const FAIXAS: Faixa[] = [
  { passo: 5, de: 75, nome: 'Muito acima da média', intervalo: '75 ou mais' },
  { passo: 4, de: 55, nome: 'Acima da média', intervalo: '55 a 74,9' },
  { passo: 3, de: 40, nome: 'Perto da média', intervalo: '40 a 54,9' },
  { passo: 2, de: 25, nome: 'Abaixo da média', intervalo: '25 a 39,9' },
  { passo: 1, de: 0, nome: 'Muito abaixo da média', intervalo: 'menos de 25' },
]

export const faixa = (nota: number): Faixa => FAIXAS.find((f) => nota >= f.de) ?? FAIXAS[4]
