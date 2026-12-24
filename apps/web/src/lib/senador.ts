// Regras da página do senador e da comparação: texto da situação, funções, citação, endereço de Comparar.
// Funções puras, sem React, com teste em senador.test.ts.
import { dataCurta, dataDoInstante, inteiro, nota as formatarNota } from './formato'
import { fraseSemPosicao } from './legislatura'
import type { IdsScore } from './types'

export const SITE = 'https://observasenado.org'
export const EMAIL_CORRECOES = 'correcoes@observasenado.org'

/** Endereço da página própria do senador (a rota antiga `/senador/?codigo=` só existe para links velhos). */
export const caminhoSenador = (codigo: string | number): string => `/senador/${codigo}/`
/** Endereço da página do senador no arquivo de uma legislatura. */
export const urlArquivoSenador = (numero: number, codigo: string | number): string => `${SITE}/legislatura/${numero}/senador/${codigo}/`
export const urlSenador = (codigo: string | number): string => `${SITE}${caminhoSenador(codigo)}`

export type ChaveDimensao = 'dimProdutividade' | 'dimEfetividade' | 'dimParticipacao' | 'dimFiscalizacao' | 'dimCeap' | 'dimTransparencia'

/** As seis dimensões do IDS, com o peso na nota (somam 100). Os pesos são os da metodologia e não mudam aqui. */
export const DIMENSOES: { chave: ChaveDimensao; nome: string; peso: number; descricao: string }[] = [
  { chave: 'dimProdutividade', nome: 'Produtividade legislativa', peso: 20, descricao: 'Proposições apresentadas, com peso por tipo, por mês de exercício' },
  { chave: 'dimEfetividade', nome: 'Efetividade', peso: 24, descricao: 'Maior avanço comprovado das proposições normativas: deliberação 1, Senado ou Câmara 2, sanção 3, norma 4' },
  { chave: 'dimParticipacao', nome: 'Participação', peso: 20, descricao: 'Presença nas votações nominais' },
  { chave: 'dimFiscalizacao', nome: 'Fiscalização', peso: 13, descricao: 'Relatorias por mês, ajustadas pelos cargos de liderança' },
  { chave: 'dimCeap', nome: 'Eficiência da cota (CEAP)', peso: 11, descricao: 'Gasto mensal da cota parlamentar, em escala invertida: gastar menos dá nota maior' },
  { chave: 'dimTransparencia', nome: 'Transparência e debate', peso: 12, descricao: 'Discursos e apartes por mês' },
]

const meses = (n: number) => `${n} ${n === 1 ? 'mês' : 'meses'}`

/**
 * Situação do senador, sem inventar intervalo: os meses somam só os períodos de exercício (quem teve
 * várias passagens ou voltou de licença não exerceu o tempo todo entre duas datas).
 * "8 meses de exercício na legislatura. Em exercício hoje." ou "44 meses de exercício na legislatura. Último dia: 03/10/2026."
 */
export function textoSituacao(s: Pick<IdsScore, 'emExercicio' | 'dataFimExercicio' | 'mesesAtivos'>, noArquivo = false): string {
  const tempo = s.mesesAtivos !== undefined ? `${meses(s.mesesAtivos)} de exercício na legislatura. ` : ''
  // Página de legislatura encerrada: "hoje" seria falso. A API marca em exercício quem estava no último dia.
  if (s.emExercicio !== false) return `${tempo}${noArquivo ? 'Em exercício até o fim da legislatura.' : 'Em exercício hoje.'}`
  const fim = dataCurta(s.dataFimExercicio)
  return fim ? `${tempo}Último dia: ${fim}.` : `${tempo}Fora de exercício.`
}

/** O senador tem nota? Na fase de registros a API manda `idsTotal` nulo. */
export const temNota = (s: Pick<IdsScore, 'idsTotal'>): boolean => typeof s.idsTotal === 'number'

/**
 * "4º entre os 81 que concorrem ao prêmio", ou por que o senador não concorre.
 * Com `mesesMinPosicao` menor que o do prêmio (fase em que a posição segue a régua da nota, antes dos 24 meses),
 * a posição é entre quem cumpre essa régua, e a falta dela tem outra explicação.
 */
export function fraseDaPosicao(s: Pick<IdsScore, 'mesesAtivos' | 'mesesPremio'>, posicao: number | null | undefined, concorrentes: number | undefined, mesesMinPremio: number, mesesMinPosicao: number | null = null): string {
  if (mesesMinPosicao !== null && mesesMinPosicao < mesesMinPremio) {
    if (typeof posicao === 'number') {
      return concorrentes ? `${posicao}º entre os ${inteiro(concorrentes)} com ao menos ${mesesMinPosicao} meses de exercício` : `${posicao}º entre os com ao menos ${mesesMinPosicao} meses de exercício`
    }
    return fraseSemPosicao(mesesMinPosicao)
  }
  if (typeof posicao === 'number') {
    return concorrentes ? `${posicao}º entre os ${inteiro(concorrentes)} que concorrem ao prêmio` : `${posicao}º entre os que concorrem ao prêmio`
  }
  if (s.mesesAtivos === undefined) return 'Fora da disputa do prêmio'
  // Passada a data oficial do prêmio, quem decide é o tempo de exercício até ela, que já não acompanha o do ranking.
  if (s.mesesPremio !== undefined && s.mesesPremio < s.mesesAtivos && s.mesesPremio < mesesMinPremio) {
    return `Fora da disputa do prêmio: ${meses(s.mesesPremio)} de exercício na data oficial do prêmio, menos de ${mesesMinPremio}`
  }
  // Com o mínimo de meses ou mais e sem posição, faltou dado: não se afirma que está fora da disputa.
  return (s.mesesPremio ?? s.mesesAtivos) < mesesMinPremio ? `Fora da disputa do prêmio: ${meses(s.mesesAtivos)} de exercício, menos de ${mesesMinPremio}` : 'Posição indisponível agora'
}

const ENCERRADO = /\s*\(encerrado\)\s*$/i
const SEM_FIM = /\s*\(sem data de fim\)\s*$/i

/** O limite de itens que a API devolve em `cargosTitulos`; com ele cheio, a lista pode estar cortada. */
export const LIMITE_FUNCOES = 10

/** A fonte grava o cargo de comissão em maiúsculas ("PRESIDENTE"); o de liderança, não. */
export function textoCargo(cargo: string): string {
  return cargo === cargo.toUpperCase() ? cargo.toLowerCase().replace(/^\p{Ll}/u, (l) => l.toUpperCase()) : cargo
}

/** "PRESIDENTE — Comissão X" vira "Presidente, Comissão X"; em liderança, o partido vai entre parênteses. */
export function textoFuncao(titulo: string): string {
  const [cargo, ...resto] = titulo.split(' — ')
  if (!resto.length) return titulo
  const onde = resto.join(', ')
  // "Líder do Senado Federal — PT" é o líder do PT no Senado, não do Senado.
  const lider = /^((?:vice-)?líder(?: em exercício)?) do (Senado Federal|Congresso Nacional)$/i.exec(cargo)
  if (lider && !onde.includes(', ')) return `${lider[1]} do ${onde} no ${lider[2]}`
  return /^(vice-)?líder/i.test(cargo) ? `${textoCargo(cargo)} (${onde})` : `${textoCargo(cargo)}, ${onde}`
}

/**
 * Separa as funções em "que exerce hoje", "sem data de fim no registro" e "que já exerceu", pelos sufixos
 * "(encerrado)" e "(sem data de fim)" da API. Quem saiu do exercício não exerce nenhuma função hoje:
 * tudo vai para as que já exerceu.
 */
export function separarFuncoes(titulos: string[] | undefined, emExercicio: boolean): { hoje: string[]; semFim: string[]; anteriores: string[]; parcial: boolean } {
  const lista = titulos ?? []
  const hoje: string[] = []
  const semFim: string[] = []
  const anteriores: string[] = []
  for (const t of lista) {
    if (ENCERRADO.test(t)) anteriores.push(textoFuncao(t.replace(ENCERRADO, '')))
    else if (!emExercicio) anteriores.push(textoFuncao(t.replace(SEM_FIM, '')))
    else if (SEM_FIM.test(t)) semFim.push(textoFuncao(t.replace(SEM_FIM, '')))
    else hoje.push(textoFuncao(t))
  }
  return { hoje, semFim, anteriores, parcial: lista.length >= LIMITE_FUNCOES }
}

/** Texto da citação: nome, nota, posição, data do ranking e link. */
export function montarCitacao(s: Pick<IdsScore, 'nome' | 'partido' | 'uf' | 'idsTotal' | 'senadorCod' | 'mesesAtivos' | 'mesesPremio'>, posicao: number | null | undefined, concorrentes: number | undefined, computedAt: string | null | undefined, mesesMinPremio: number, mesesMinPosicao: number | null = null, url?: string): string {
  const data = dataDoInstante(computedAt)
  const posicaoTexto = mesesMinPosicao !== null && mesesMinPosicao < mesesMinPremio && typeof posicao !== 'number' ? '' : `, ${fraseDaPosicao(s, posicao, concorrentes, mesesMinPremio, mesesMinPosicao).replace(/^F/, 'f')}`
  const base = temNota(s)
    ? `${s.nome} (${s.partido}, ${s.uf}): nota ${formatarNota(s.idsTotal)} de 100 no Índice de Desempenho Senatorial${posicaoTexto}.`
    : `${s.nome} (${s.partido}, ${s.uf}): ainda sem nota no Índice de Desempenho Senatorial.`
  const fonte = `Observatório do Senado${data ? `, ranking de ${data}` : ''}. ${url ?? urlSenador(s.senadorCod)}`
  return `${base} ${fonte}`
}

/** Link `mailto:` para contestar um dado, com assunto e corpo já preenchidos. */
export function linkContestacao(s: Pick<IdsScore, 'nome' | 'senadorCod'>, computedAt: string | null | undefined, url?: string): string {
  const data = dataDoInstante(computedAt)
  const assunto = `Contestação de dado: ${s.nome} (código ${s.senadorCod})`
  const corpo = [
    `Página: ${url ?? urlSenador(s.senadorCod)}`,
    data ? `Ranking de: ${data}` : '',
    '',
    'Dado que parece errado:',
    '',
    'O que deveria constar:',
    '',
    'Fonte oficial (endereço do registro no Senado Federal):',
    '',
  ].join('\n')
  return `mailto:${EMAIL_CORRECOES}?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(corpo)}`
}

/** Média mensal da cota só com os meses em que houve gasto; devolve também quantos meses entraram. */
export function mediaMensal(porMes: { mes: number; total: number }[]): { media: number; meses: number } | null {
  const com = porMes.filter((m) => m.total > 0)
  if (!com.length) return null
  return { media: com.reduce((s, m) => s + m.total, 0) / com.length, meses: com.length }
}

/**
 * Média de cada dimensão e da nota entre quem entra na régua da posição: quem concorre ao prêmio, ou, antes do 24º mês
 * (ninguém concorre), quem tem os meses da régua da posição. Sem nenhum dos dois, usa todos. Nulo (sem nota) fica de fora da conta.
 */
export function mediasDoSenado(scores: IdsScore[], mesesMinPremio: number, mesesMinPosicao: number | null = null): Record<ChaveDimensao | 'idsTotal', number | null> | null {
  const concorrentes = scores.filter((s) => s.concorrePremio ?? (s.mesesAtivos ?? 0) >= mesesMinPremio)
  const regua = mesesMinPosicao === null ? [] : scores.filter((s) => (s.mesesAtivos ?? 0) >= mesesMinPosicao)
  const lista = concorrentes.length ? concorrentes : regua.length ? regua : scores
  if (!lista.length) return null
  const media = (k: ChaveDimensao | 'idsTotal'): number | null => {
    const v = lista.map((s) => s[k]).filter((x): x is number => typeof x === 'number')
    return v.length ? v.reduce((t, x) => t + x, 0) / v.length : null
  }
  return {
    idsTotal: media('idsTotal'),
    dimProdutividade: media('dimProdutividade'),
    dimEfetividade: media('dimEfetividade'),
    dimParticipacao: media('dimParticipacao'),
    dimFiscalizacao: media('dimFiscalizacao'),
    dimCeap: media('dimCeap'),
    dimTransparencia: media('dimTransparencia'),
  }
}

export type MediasDoSenado = NonNullable<ReturnType<typeof mediasDoSenado>>

/** Quantos senadores a página Comparar aceita. */
export const MAX_COMPARAR = 4

/** Lê `?s=345,5979,22`: só códigos numéricos, sem repetição, até o limite. */
export function lerSelecao(busca: string): string[] {
  const bruto = new URLSearchParams(busca).get('s') ?? ''
  const codigos: string[] = []
  for (const c of bruto.split(',')) {
    const cod = c.trim()
    if (/^\d{1,8}$/.test(cod) && !codigos.includes(cod)) codigos.push(cod)
  }
  return codigos.slice(0, MAX_COMPARAR)
}

/** Monta a busca do endereço: `?s=345,5979`, ou vazio sem ninguém escolhido. */
export const montarSelecao = (codigos: string[]): string => (codigos.length ? `?s=${codigos.slice(0, MAX_COMPARAR).join(',')}` : '')

/** Abas do perfil e o que cada uma carrega. A primeira é a que abre sem `?aba=`. */
export const ABAS_PERFIL = [
  { id: 'votacoes', rotulo: 'Votações' },
  { id: 'autorias', rotulo: 'Autorias' },
  { id: 'relatorias', rotulo: 'Relatorias' },
  { id: 'discursos', rotulo: 'Discursos e apartes' },
  { id: 'comissoes', rotulo: 'Comissões e cargos' },
  { id: 'despesas', rotulo: 'Despesas' },
  { id: 'biografia', rotulo: 'Biografia e contato' },
] as const

export type IdAba = (typeof ABAS_PERFIL)[number]['id']

const abaPedida = (busca: string): IdAba | undefined => {
  const v = new URLSearchParams(busca).get('aba')
  const antigos: Record<string, IdAba> = { apartes: 'discursos', cargos: 'comissoes', perfil: 'biografia' }
  const id = v ? (antigos[v] ?? v) : ''
  return ABAS_PERFIL.find((a) => a.id === id)?.id
}

/** Lê `?aba=`; aceita os nomes antigos (`apartes`, `cargos`, `perfil`). Sem valor válido, abre Votações. */
export const lerAba = (busca: string): IdAba => abaPedida(busca) ?? 'votacoes'

/** O endereço pede uma aba que existe? Só nesse caso a página desce até os registros. */
export const temAba = (busca: string): boolean => abaPedida(busca) !== undefined

export const tituloDaPagina = (s: Pick<IdsScore, 'nome' | 'partido' | 'uf' | 'idsTotal'>): string => `${s.nome} (${s.partido}-${s.uf}): ${temNota(s) ? 'nota, votos e gastos' : 'votos, proposições e gastos'}`

export function descricaoDaPagina(s: IdsScore, posicao: number | null | undefined, concorrentes: number | undefined, computedAt: string | null | undefined, mesesMinPremio: number, mesesMinPosicao: number | null = null): string {
  const data = dataDoInstante(computedAt)
  const situ = s.emExercicio !== false ? 'em exercício' : s.dataFimExercicio ? `deixou o exercício em ${dataCurta(s.dataFimExercicio)}` : 'fora de exercício'
  if (!temNota(s)) return `${s.nome} (${s.partido}, ${s.uf}), ${situ}. Ainda sem nota nesta legislatura. Votos, projetos, discursos e gastos com dados oficiais do Senado Federal.`
  const pos = mesesMinPosicao !== null && mesesMinPosicao < mesesMinPremio && typeof posicao !== 'number' ? '' : `, ${fraseDaPosicao(s, posicao, concorrentes, mesesMinPremio, mesesMinPosicao).replace(/^F/, 'f')}`
  return `${s.nome} (${s.partido}, ${s.uf}), ${situ}. Nota ${formatarNota(s.idsTotal)} de 100${pos}${data ? `, no ranking de ${data}` : ''}. Votos, projetos, discursos e gastos com dados oficiais do Senado Federal.`
}
