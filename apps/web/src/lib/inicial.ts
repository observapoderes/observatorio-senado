// Regras da página inicial: recortes da lista, posição, busca, ordem e endereço.
// Funções puras, sem React, com teste em inicial.test.ts.
import { NOME_UF } from './ufs'
import { semAcento } from './formato'
import type { IdsScore } from './types'

export type Recorte = 'exercicio' | 'premio' | 'saiu' | 'todos'

export const RECORTES: { id: Recorte; rotulo: string }[] = [
  { id: 'exercicio', rotulo: 'Em exercício hoje' },
  { id: 'premio', rotulo: 'Concorrem ao prêmio' },
  { id: 'saiu', rotulo: 'Fora de exercício' },
  { id: 'todos', rotulo: 'Todos' },
]

export type ChaveOrdem =
  | 'idsTotal'
  | 'nome'
  | 'partido'
  | 'uf'
  | 'dimProdutividade'
  | 'dimEfetividade'
  | 'dimParticipacao'
  | 'dimFiscalizacao'
  | 'dimCeap'
  | 'dimTransparencia'

export type Sentido = 'asc' | 'desc'

export interface Filtros {
  uf: string
  ver: Recorte
  partido: string
  ordenar: ChaveOrdem
  sentido: Sentido
}

export const FILTROS_INICIAIS: Filtros = { uf: '', ver: 'exercicio', partido: '', ordenar: 'idsTotal', sentido: 'desc' }

/** Parâmetros do endereço que contam como filtro (o aviso de novidade não abre com nenhum deles). */
export const CHAVES_DO_ENDERECO = ['uf', 'ver', 'partido', 'ordenar', 'sentido'] as const

const CHAVES_ORDEM: ChaveOrdem[] = ['idsTotal', 'nome', 'partido', 'uf', 'dimProdutividade', 'dimEfetividade', 'dimParticipacao', 'dimFiscalizacao', 'dimCeap', 'dimTransparencia']

/** Lê `?uf=SP&ver=exercicio` e ignora o que não reconhece. */
export function lerEndereco(busca: string): Filtros {
  const p = new URLSearchParams(busca)
  const uf = (p.get('uf') ?? '').toUpperCase()
  const ver = p.get('ver') as Recorte | null
  const ordenar = p.get('ordenar') as ChaveOrdem | null
  const sentido = p.get('sentido')
  return {
    uf: NOME_UF[uf] ? uf : '',
    ver: RECORTES.some((r) => r.id === ver) ? (ver as Recorte) : FILTROS_INICIAIS.ver,
    partido: (p.get('partido') ?? '').slice(0, 20),
    ordenar: ordenar && CHAVES_ORDEM.includes(ordenar) ? ordenar : FILTROS_INICIAIS.ordenar,
    sentido: sentido === 'asc' || sentido === 'desc' ? sentido : ordenar && ordenar !== 'idsTotal' ? 'asc' : FILTROS_INICIAIS.sentido,
  }
}

/** Monta a busca do endereço só com o que difere do padrão. Vazio quando tudo é padrão. */
export function montarEndereco(f: Filtros): string {
  const p = new URLSearchParams()
  if (f.uf) p.set('uf', f.uf)
  if (f.ver !== FILTROS_INICIAIS.ver) p.set('ver', f.ver)
  if (f.partido) p.set('partido', f.partido)
  if (f.ordenar !== FILTROS_INICIAIS.ordenar || f.sentido !== FILTROS_INICIAIS.sentido) {
    p.set('ordenar', f.ordenar)
    p.set('sentido', f.sentido)
  }
  const s = p.toString()
  return s ? `?${s}` : ''
}

export const emExercicio = (s: IdsScore): boolean => s.emExercicio !== false

/** Concorre ao prêmio: o campo da API; sem ele, a regra dos meses de exercício da legislatura (`mesesMinPremio`). */
export const concorre = (s: IdsScore, mesesMinPremio: number | null = null): boolean =>
  s.concorrePremio ?? (mesesMinPremio !== null && (s.mesesAtivos ?? 0) >= mesesMinPremio)

/**
 * Posição entre os que concorrem ao prêmio, pela nota (maior = 1º). Notas iguais dividem a posição
 * (1, 2, 2, 4). Quem não concorre fica de fora do mapa. Só serve de reserva quando a API não traz `posicao`.
 */
export function calcularPosicoes(scores: IdsScore[], mesesMinPremio: number | null = null): Map<string, number> {
  const quem = scores.filter((s) => concorre(s, mesesMinPremio)).sort((a, b) => (b.idsTotal ?? 0) - (a.idsTotal ?? 0))
  const mapa = new Map<string, number>()
  quem.forEach((s, i) => mapa.set(s.senadorCod, i > 0 && (s.idsTotal ?? 0) === (quem[i - 1].idsTotal ?? 0) ? mapa.get(quem[i - 1].senadorCod)! : i + 1))
  return mapa
}

/** A posição da API, quando existe; senão a calculada acima; `null` para quem não concorre. */
export function posicaoDe(s: IdsScore, calculadas: Map<string, number>): number | null {
  if (typeof s.posicao === 'number') return s.posicao
  if (s.posicao === null) return null
  return calculadas.get(s.senadorCod) ?? null
}

export function noRecorte(s: IdsScore, ver: Recorte, mesesMinPremio: number | null = null): boolean {
  if (ver === 'exercicio') return emExercicio(s)
  if (ver === 'premio') return concorre(s, mesesMinPremio)
  if (ver === 'saiu') return !emExercicio(s)
  return true
}

export function ordenar(scores: IdsScore[], chave: ChaveOrdem, sentido: Sentido): IdsScore[] {
  const k = sentido === 'asc' ? 1 : -1
  return scores.slice().sort((a, b) => {
    const x = a[chave]
    const y = b[chave]
    // Nulo (sem nota) vai para o fim, nos dois sentidos.
    const semX = x === null || x === undefined
    const semY = y === null || y === undefined
    if (semX !== semY) return semX ? 1 : -1
    const c = semX ? 0 : typeof x === 'string' && typeof y === 'string' ? x.localeCompare(y, 'pt-BR') : (x as number) - (y as number)
    return c * k || (b.idsTotal ?? 0) - (a.idsTotal ?? 0) || a.nome.localeCompare(b.nome, 'pt-BR')
  })
}

/** Recorte + partido + ordem, nessa ordem. */
export function listar(scores: IdsScore[], f: Pick<Filtros, 'ver' | 'partido' | 'ordenar' | 'sentido'>, mesesMinPremio: number | null = null): IdsScore[] {
  return ordenar(scores.filter((s) => noRecorte(s, f.ver, mesesMinPremio) && (!f.partido || s.partido === f.partido)), f.ordenar, f.sentido)
}

/**
 * Busca sem acento por nome, partido, sigla ou nome do estado. Cada palavra digitada
 * precisa abrir alguma palavra do senador ("sao pau" acha São Paulo; "pt" acha o PT, não o "Patrick").
 */
export function buscar<T extends Pick<IdsScore, 'nome' | 'partido' | 'uf'>>(lista: T[], termo: string): T[] {
  const palavras = semAcento(termo).split(/\s+/).filter(Boolean)
  if (!palavras.length) return []
  return lista.filter((s) => {
    const alvo = semAcento(`${s.nome} ${s.partido} ${s.uf} ${NOME_UF[s.uf] ?? ''}`).split(/[\s-]+/)
    return palavras.every((p) => alvo.some((a) => a.startsWith(p)))
  })
}

/** Titular ou suplente, quando o status da API diz; `null` nos demais casos (ex.: recém-empossado). */
export function vinculo(s: IdsScore): 'Titular' | 'Suplente' | null {
  if (s.status?.startsWith('suplente')) return 'Suplente'
  if (s.status?.startsWith('titular')) return 'Titular'
  return null
}

/** Os que estão em exercício, por UF (até 3 por UF). */
export function porUf(scores: IdsScore[]): Map<string, IdsScore[]> {
  const m = new Map<string, IdsScore[]>()
  for (const s of scores.filter(emExercicio)) m.set(s.uf, [...(m.get(s.uf) ?? []), s])
  return m
}
