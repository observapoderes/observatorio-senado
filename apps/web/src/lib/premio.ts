import { urlDaApi } from './api'
import { dataPorExtenso } from './legislatura'
import type { CategoriaPremio, IndicadorBruto, Premiado } from './types'

/** O que a página mostra de cada categoria. A API devolve mais (pódio, descrição, critério); o build guarda no HTML só isto. */
export type CategoriaDivulgada = Pick<CategoriaPremio, 'id' | 'eixo' | 'titulo' | 'elegiveis'> & {
  vencedor: Pick<Premiado, 'senadorCod' | 'nome' | 'partido' | 'uf' | 'idsTotal'> & { indicador: Pick<IndicadorBruto, 'valor' | 'unidade'> }
}

export interface EdicaoDivulgada {
  edicao: { id: string; titulo: string; apuradoEm?: string | null; divulgadoEm?: string | null; periodo?: { inicio: string; fim: string } }
  apuracao: { ano?: number; apuradoEm: string; metodologiaVersao?: string; categorias: CategoriaDivulgada[] }
}

/** Edição da legislatura inteira (`leg57`); as demais são anuais (`leg57-2025`). */
export const edicaoDaLegislatura = (numero: number): string => `leg${numero}`

/** Endereço fixo da API: o link da planilha não leva parâmetro de legislatura e sai igual no HTML do build e no navegador. */
const API_DA_PLANILHA = process.env.NEXT_PUBLIC_API_URL ?? 'https://api.observasenado.org'

/** Planilha do resultado de uma edição divulgada: o ranking do período, com as colunas da planilha do ranking. */
export function urlPlanilhaDoResultado(idEdicao: string): string {
  return `${API_DA_PLANILHA}/api/premiacao/edicoes/${encodeURIComponent(idEdicao)}/ranking.csv`
}

/** A edição da legislatura inteira, entre as já divulgadas. */
export const edicaoDivulgadaDa = (edicoes: EdicaoDivulgada[], numero: number): EdicaoDivulgada | undefined =>
  edicoes.find((e) => e.edicao.id === edicaoDaLegislatura(numero))

/** Senadores premiados numa edição, cada um contado uma vez. */
export const premiadosDa = (e: Pick<EdicaoDivulgada, 'apuracao'>): number => new Set(e.apuracao.categorias.map((c) => String(c.vencedor.senadorCod))).size

/** Só o que a página mostra de uma edição divulgada. É o que o build grava no HTML; o pódio e os textos de cada categoria ficam na API. */
export function enxugarEdicao({ edicao, apuracao }: EdicaoDivulgada): EdicaoDivulgada {
  return {
    edicao: {
      id: edicao.id,
      titulo: edicao.titulo,
      apuradoEm: edicao.apuradoEm ?? null,
      divulgadoEm: edicao.divulgadoEm ?? null,
      ...(edicao.periodo ? { periodo: { inicio: edicao.periodo.inicio, fim: edicao.periodo.fim } } : {}),
    },
    apuracao: {
      ...(apuracao.ano !== undefined ? { ano: apuracao.ano } : {}),
      apuradoEm: apuracao.apuradoEm,
      ...(apuracao.metodologiaVersao ? { metodologiaVersao: apuracao.metodologiaVersao } : {}),
      categorias: apuracao.categorias.map((c) => ({
        id: c.id,
        eixo: c.eixo,
        titulo: c.titulo,
        elegiveis: c.elegiveis,
        vencedor: {
          senadorCod: c.vencedor.senadorCod,
          nome: c.vencedor.nome,
          partido: c.vencedor.partido,
          uf: c.vencedor.uf,
          idsTotal: c.vencedor.idsTotal,
          indicador: { valor: c.vencedor.indicador.valor, unidade: c.vencedor.indicador.unidade },
        },
      })),
    },
  }
}

/** Descrição da página do prêmio depois da divulgação: quantos premiados, em quantas categorias e o período contado. */
export function descricaoDoResultado(rotulo: string, e: EdicaoDivulgada): string {
  const premiados = premiadosDa(e)
  const categorias = e.apuracao.categorias.length
  const p = e.edicao.periodo
  const periodo = p?.inicio && p.fim ? `, com os registros de ${dataPorExtenso(p.inicio)} a ${dataPorExtenso(p.fim)}` : ''
  return `Vencedores do Prêmio Observatório do Senado da ${rotulo}: ${premiados} ${premiados === 1 ? 'senador premiado' : 'senadores premiados'} em ${categorias} ${categorias === 1 ? 'categoria' : 'categorias'}${periodo}. Vence quem lidera um critério numérico, calculado com dados abertos do Senado.`
}

const memo = new Map<string, Promise<EdicaoDivulgada[]>>()

/**
 * Edições com resultado público. Uma busca por página aberta; a falha não fica guardada.
 * Sem número, vale a legislatura corrente (como a API); com ele, a legislatura pedida (a anterior, depois da virada).
 */
export function edicoesDivulgadas(legislatura?: number): Promise<EdicaoDivulgada[]> {
  const chave = legislatura ? String(legislatura) : ''
  let p = memo.get(chave)
  if (!p) {
    p = fetch(urlDaApi(`/api/premiacao/edicoes${legislatura ? `?legislatura=${legislatura}` : ''}`), { signal: AbortSignal.timeout(20_000) })
      .then(async (r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`)
        return ((await r.json()) as { edicoes?: EdicaoDivulgada[] }).edicoes ?? []
      })
      .catch((e) => {
        memo.delete(chave)
        throw e
      })
    memo.set(chave, p)
  }
  return p
}

/** Estado do prêmio de uma legislatura, de /api/premiacao?legislatura=N. `null` quando a API não conhece a legislatura (404) ou falha. */
export interface SituacaoPremio {
  legislatura?: number
  divulgado: boolean
  motivo?: 'sem_nota' | 'sem_concorrentes' | null
  notaAPartirDe?: string | null
  concorrentesAPartirDe?: string | null
}

export async function situacaoDoPremio(legislatura?: number): Promise<SituacaoPremio | null> {
  try {
    const r = await fetch(urlDaApi(`/api/premiacao${legislatura ? `?legislatura=${legislatura}` : ''}`), { signal: AbortSignal.timeout(20_000) })
    if (!r.ok) return null
    const c = (await r.json()) as Partial<SituacaoPremio>
    return { ...c, divulgado: c.divulgado === true }
  } catch {
    return null
  }
}

export interface LinhaPartido {
  partido: string
  /** Senadores premiados do partido, cada um contado uma vez. */
  premiados: number
  /** Categorias vencidas por senadores do partido. */
  categorias: number
}

const SEM_PARTIDO = /^(s\/?partido|sem partido)$/i

/** Distribuição partidária dos vencedores de uma apuração, do partido com mais premiados para o com menos. */
export function distribuicaoPartidaria(categorias: { vencedor: Pick<Premiado, 'senadorCod' | 'partido'> }[]): LinhaPartido[] {
  const porPartido = new Map<string, { senadores: Set<string>; categorias: number }>()
  for (const { vencedor } of categorias) {
    const bruto = vencedor.partido?.trim() ?? ''
    const partido = !bruto || SEM_PARTIDO.test(bruto) ? 'Sem partido' : bruto
    const linha = porPartido.get(partido) ?? { senadores: new Set<string>(), categorias: 0 }
    linha.senadores.add(String(vencedor.senadorCod))
    linha.categorias += 1
    porPartido.set(partido, linha)
  }
  return [...porPartido]
    .map(([partido, l]) => ({ partido, premiados: l.senadores.size, categorias: l.categorias }))
    .sort((a, b) => b.premiados - a.premiados || b.categorias - a.categorias || a.partido.localeCompare(b.partido, 'pt-BR'))
}

const numero = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })

/** O número que deu a vitória: a nota do IDS nas categorias gerais, o dado contado nas temáticas. */
export function resultadoDoVencedor(c: Pick<CategoriaPremio, 'eixo'>, v: Pick<Premiado, 'idsTotal'> & { indicador: Pick<IndicadorBruto, 'valor' | 'unidade'> }): string {
  if (c.eixo !== 'tematico') return `Nota ${v.idsTotal.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}`
  const { valor, unidade } = v.indicador
  // Dinheiro vem com o símbolo antes do número: "R$ 0 por mês", não "0 R$/mês".
  if (unidade === 'R$/mês') return `R$ ${Math.round(valor).toLocaleString('pt-BR')} por mês`
  return unidade.startsWith('%') ? `${numero(valor)}${unidade}` : `${numero(valor)} ${unidade}`
}
