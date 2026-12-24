import { apiFetch } from './api'

export type Voto = 'S' | 'N' | 'A' | 'X'

export interface Contagem {
  conforme: number
  contrario: number
  abstencao: number
  semVoto: number
  pct: number | null
}

export interface ProjetoConsulta {
  codigo: number
  identificacao: string
  ementa: string
  data: string
  descricao: string
  /** null quando a fonte não informa se o texto foi aprovado ou rejeitado. */
  aprovado: boolean | null
  consulta: { sim: number; nao: number; aberta: boolean } | null
  situacao: 'valida' | 'poucos_votos' | 'empate' | 'sem_consulta'
  ladoConsulta: 'S' | 'N' | null
  placar: { sim: number; nao: number; abstencao: number; semVoto: number }
  votos: Array<{ senador: number; partido: string; voto: Voto }>
  urlConsulta: string
  urlMateria: string
}

export type SenadorConsulta = Contagem & {
  codigo: number
  nome: string
  partido: string
  uf: string
  emExercicio: boolean
}
export type PartidoConsulta = Contagem & { partido: string; senadores: number }

export interface PainelConsulta {
  /** Envelope da legislatura: de qual legislatura e fase é o painel. */
  legislatura?: number
  fase?: 'registros' | 'parcial' | 'plena'
  atualizadoEm: string
  periodo: { inicio: string; fim: string }
  minVotosConsulta: number
  cobertura: {
    votacoesNominais: number
    secretas: number
    projetosComTextoVotado: number
    projetosNaConta: number
    poucosVotos: number
    empates: number
    semConsulta: number
  }
  geral: Contagem
  senadores: SenadorConsulta[]
  partidos: PartidoConsulta[]
  projetos: ProjetoConsulta[]
}

/** Abaixo disso o percentual oscila demais: a tela mostra só a contagem. */
export const MIN_VOTOS_PERCENTUAL = 10

export function getPainelConsulta(legislatura?: number): Promise<PainelConsulta> {
  // `status` deixa a tela separar "ainda sem painel" (503, começo de legislatura) de "não carregou".
  return apiFetch<PainelConsulta>(`/api/consulta-publica${legislatura ? `?legislatura=${legislatura}` : ''}`, { semCache: false })
}

export const NOME_VOTO: Record<Voto, string> = { S: 'Sim', N: 'Não', A: 'Abstenção', X: 'Não votou' }

export type Lado = 'conforme' | 'contrario' | 'neutro'
export function ladoDoVoto(voto: Voto, consulta: 'S' | 'N' | null): Lado {
  if (!consulta || voto === 'A' || voto === 'X') return 'neutro'
  return voto === consulta ? 'conforme' : 'contrario'
}

export const numero = (n: number) => n.toLocaleString('pt-BR')
export const inteiro = (pct: number) => `${Math.round(pct)}%`
export const plural = (n: number, um: string, varios: string) => `${numero(n)} ${n === 1 ? um : varios}`
export function data(iso: string): string {
  const [a, m, d] = iso.slice(0, 10).split('-')
  return `${d}/${m}/${a}`
}

/** Abaixo disso a consulta conta como dividida: o lado mais votado continua valendo, mas o texto avisa. */
export const PCT_CONSULTA_DIVIDIDA = 55

export const votosConsulta = (p: ProjetoConsulta) => (p.consulta ? p.consulta.sim + p.consulta.nao : 0)

/** Percentual do lado mais votado na consulta, ou null se não houver um. */
export function pctVencedor(p: ProjetoConsulta): number | null {
  const total = votosConsulta(p)
  if (!p.consulta || !total || p.consulta.sim === p.consulta.nao) return null
  return (Math.max(p.consulta.sim, p.consulta.nao) / total) * 100
}

export const consultaDividida = (p: ProjetoConsulta) => {
  const pct = pctVencedor(p)
  return p.ladoConsulta !== null && pct !== null && pct < PCT_CONSULTA_DIVIDIDA
}

/** "97% Não", com o lado mais votado na consulta. Abaixo de 55% ganha casas decimais: "50,4% Não" e "54,9% Sim", nunca "50%" nem "55%". */
export function resumoConsulta(p: ProjetoConsulta): string {
  if (!p.consulta) return 'sem consulta'
  const { sim, nao } = p.consulta
  const pct = pctVencedor(p)
  if (!sim && !nao) return 'nenhum voto'
  if (pct === null) return 'empate'
  let casas = pct < PCT_CONSULTA_DIVIDIDA ? 1 : 0
  while (casas > 0 && casas < 3 && [50, PCT_CONSULTA_DIVIDIDA].includes(Number(pct.toFixed(casas)))) casas++
  return `${pct.toFixed(casas).replace('.', ',')}% ${sim > nao ? 'Sim' : 'Não'}`
}

/** A frase que resume o projeto. Não diz que o Senado acertou nem errou: só põe os dois resultados lado a lado. */
export function desfecho(p: ProjetoConsulta): string {
  const senado = p.aprovado === null ? null : p.aprovado ? 'o Senado aprovou' : 'o Senado rejeitou'
  const semResultado = 'A fonte não informa o resultado da votação no Senado.'
  const depois = senado ? `${senado[0].toUpperCase()}${senado.slice(1)}.` : semResultado
  const junto = (consulta: string) => (senado ? `${consulta} e ${senado}.` : `${consulta}. ${semResultado}`)

  if (p.situacao === 'sem_consulta' || !p.consulta) return `Este projeto não teve consulta pública. ${depois}`
  if (p.situacao === 'poucos_votos') {
    const n = votosConsulta(p)
    const quantos = n === 0 ? 'não teve nenhum voto' : n === 1 ? 'teve só 1 voto, insuficiente para comparar' : `teve só ${numero(n)} votos, insuficientes para comparar`
    return `A consulta ${quantos}. ${depois}`
  }
  if (p.situacao === 'empate' || !p.ladoConsulta) return junto('A consulta terminou empatada')
  if (consultaDividida(p)) return junto(`A consulta ficou dividida (${resumoConsulta(p)})`)
  return junto(p.ladoConsulta === 'S' ? 'A consulta apoiou' : 'A consulta foi contra')
}

export const semAcento = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
