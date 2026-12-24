// Painel "Voto e consulta pública": compara o voto nominal de cada senador no
// texto principal de cada projeto com o lado vencedor da consulta pública do
// e-Cidadania sobre o mesmo projeto.
import type { Env } from '../types'
import { nomePartido } from './legis'
import { getLatestRanking } from './ranking'
import { agora as agoraDoRelogio, diaBrasilia, hojeBrasilia, legislaturaCorrente } from './legislatura'
import { MESES_SEM_NOTA, mesesDecorridos } from './legislatura'
import type { Legislatura } from './legislatura'

/** Cada legislatura tem composição própria e, por isso, o seu painel (`consulta-publica:v1:L57`). */
const chavePainel = (leg: Legislatura) => `consulta-publica:v1:L${leg.numero}`
const URL_CONSULTA = 'https://www12.senado.leg.br/ecidadania/visualizacaomateria?id='
const URL_MATERIA = 'https://www25.senado.leg.br/web/atividade/materias/-/materia/'

/** Consultas com menos votos aparecem no painel, mas ficam fora dos percentuais. */
export const MIN_VOTOS_CONSULTA = 100

/** S = Sim, N = Não, A = abstenção, X = não votou (ausência, licença, presidência etc.). */
export type Voto = 'S' | 'N' | 'A' | 'X'
export type Situacao = 'valida' | 'poucos_votos' | 'empate' | 'sem_consulta'
export interface Placar { sim: number; nao: number; aberta: boolean }

export interface VotacaoFonte {
  codigoMateria?: number | null
  codigoSessaoVotacao: number
  sequencialVotacao?: number | null
  dataSessao: string
  sigla?: string | null
  identificacao?: string | null
  ementa?: string | null
  descricaoVotacao?: string | null
  resultadoVotacao?: string | null
  votacaoSecreta?: string | null
  votos?: Array<{
    codigoParlamentar: number
    nomeParlamentar: string
    siglaPartidoParlamentar?: string | null
    siglaUFParlamentar?: string | null
    siglaVotoParlamentar?: string | null
  }> | null
}

export interface ProjetoPainel {
  codigo: number
  identificacao: string
  ementa: string
  data: string
  descricao: string
  /** null quando a fonte não informa o resultado. */
  aprovado: boolean | null
  consulta: Placar | null
  situacao: Situacao
  /** Lado vencedor da consulta; null quando ela não entra na conta. */
  ladoConsulta: 'S' | 'N' | null
  placar: { sim: number; nao: number; abstencao: number; semVoto: number }
  votos: Array<{ senador: number; partido: string; voto: Voto }>
  urlConsulta: string
  urlMateria: string
}

export interface Contagem {
  conforme: number
  contrario: number
  abstencao: number
  semVoto: number
  /** conforme / (conforme + contrario), de 0 a 100; null sem nenhum voto Sim ou Não. */
  pct: number | null
}

export interface PainelConsulta {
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
  senadores: Array<Contagem & { codigo: number; nome: string; partido: string; uf: string; emExercicio: boolean }>
  partidos: Array<Contagem & { partido: string; senadores: number }>
  projetos: ProjetoPainel[]
}

/**
 * Só o texto principal responde à pergunta da consulta ("você apoia esta
 * proposição?"). Ficam de fora requerimentos, questões de ordem, trechos
 * destacados e emendas avulsas. O substitutivo do Senado conta, porque toma o
 * lugar do texto; o da Câmara não, porque votar Não nele é preferir a versão do
 * Senado, e não rejeitar o projeto. PEC só entra depois do 2º turno.
 */
export function ehTextoPrincipal(v: Pick<VotacaoFonte, 'sigla' | 'identificacao' | 'descricaoVotacao'>): boolean {
  if (v.sigla === 'RQS' || v.sigla === 'REQ' || v.sigla === 'SCD') return false
  if (/substitutivo-cd/i.test(v.identificacao ?? '')) return false
  const t = (v.descricaoVotacao ?? '').replace(/\s+/g, ' ').trim()
  if (!t || /destacad|requerimento|quest[ãa]o de ordem|substitutivo da c[âa]mara/i.test(t)) return false
  if (v.sigla === 'PEC' && !/2\s*[ºo°]\s*turno|segundo turno/i.test(t)) return false
  const objeto = t
    .replace(/propostas? de emenda/gi, 'proposta')
    .replace(/^vota[çc][ãa]o( nominal)?,?\s*/i, '')
    .replace(/^(em|d[oe]) \S+ turno,?\s*/i, '')
    .replace(/^d[aeo]s?\s+/i, '')
  if (/^emenda (n[ºo°.]*\s*)?[\d.]+\s*\(substitutiv/i.test(objeto)) return true
  return /^(em \S+ turno d[ao] )?(proposta|projeto|pec|plp?|pls|plc|plv|prs|mpv|medida provisória)\b/i.test(objeto)
}

/** "PEC 66/2023 (fase 2)" e "PEC 66/2023" são a mesma proposição. */
const proposicao = (v: VotacaoFonte) => (v.identificacao ?? '').replace(/\s*\(.*\)\s*$/, '') || String(v.codigoMateria)

export function lerPlacar(html: string): Placar | null {
  const m = html.match(
    /grafico-consulta-publica[\s\S]*?contabilizacao-favor">\s*([\d.]+)\s*<[\s\S]*?contabilizacao-contra">\s*([\d.]+)\s*</,
  )
  if (!m) return null
  const n = (s: string) => Number(s.replace(/\./g, ''))
  return { sim: n(m[1]), nao: n(m[2]), aberta: !/n[ãa]o é mais passível de votação/i.test(html) }
}

function lerVoto(sigla: string | null | undefined): Voto {
  const s = (sigla ?? '').trim()
  if (s === 'Sim') return 'S'
  if (s === 'Não') return 'N'
  return s === 'Abstenção' ? 'A' : 'X'
}

export function situacaoConsulta(p: Placar | null): Situacao {
  if (!p) return 'sem_consulta'
  if (p.sim + p.nao < MIN_VOTOS_CONSULTA) return 'poucos_votos'
  return p.sim === p.nao ? 'empate' : 'valida'
}

const vazia = (): Contagem => ({ conforme: 0, contrario: 0, abstencao: 0, semVoto: 0, pct: null })
function somar(c: Contagem, voto: Voto, lado: 'S' | 'N'): void {
  if (voto === 'A') c.abstencao++
  else if (voto === 'X') c.semVoto++
  else if (voto === lado) c.conforme++
  else c.contrario++
  const n = c.conforme + c.contrario
  c.pct = n ? Math.round((c.conforme / n) * 1000) / 10 : null
}

/** Última votação aberta do texto principal de cada proposição, contada uma vez só. */
export function votacoesDoTexto(votacoes: VotacaoFonte[]): VotacaoFonte[] {
  const ordem = (a: VotacaoFonte, b: VotacaoFonte) =>
    a.dataSessao.localeCompare(b.dataSessao) || a.codigoSessaoVotacao - b.codigoSessaoVotacao
  const porProposicao = new Map<string, VotacaoFonte>()
  for (const v of [...votacoes].sort(ordem)) {
    if (v.votacaoSecreta === 'N' && v.codigoMateria && v.votos?.length && ehTextoPrincipal(v)) {
      porProposicao.set(proposicao(v), v)
    }
  }
  return [...porProposicao.values()].sort((a, b) => ordem(b, a))
}

export function montarPainel(
  votacoes: VotacaoFonte[],
  placares: Map<number, Placar | null>,
  atuais: Map<number, { partido: string; emExercicio: boolean }>,
  agora: Date,
  leg: Legislatura,
): PainelConsulta {
  const senadores = new Map<number, PainelConsulta['senadores'][number]>()
  const partidos = new Map<string, Contagem & { membros: Set<number> }>()
  const geral = vazia()

  const projetos = votacoesDoTexto(votacoes).map((v): ProjetoPainel => {
    const codigo = v.codigoMateria as number
    const consulta = placares.get(codigo) ?? null
    const situacao = situacaoConsulta(consulta)
    const lado = situacao === 'valida' && consulta ? (consulta.sim > consulta.nao ? 'S' : 'N') : null
    const votos = (v.votos ?? []).map((x) => {
      const partido = nomePartido(x.siglaPartidoParlamentar)
      const voto = lerVoto(x.siglaVotoParlamentar)
      const atual = atuais.get(x.codigoParlamentar)
      let s = senadores.get(x.codigoParlamentar)
      if (!s) {
        // Os projetos vêm do mais recente ao mais antigo: o primeiro partido visto é o último conhecido.
        s = {
          codigo: x.codigoParlamentar,
          nome: x.nomeParlamentar,
          partido: atual?.partido ? nomePartido(atual.partido) : partido,
          uf: x.siglaUFParlamentar ?? '',
          emExercicio: atual?.emExercicio ?? false,
          ...vazia(),
        }
        senadores.set(x.codigoParlamentar, s)
      }
      if (lado) {
        somar(s, voto, lado)
        somar(geral, voto, lado)
        // O voto conta para o partido em que o senador estava no dia.
        let p = partidos.get(partido)
        if (!p) partidos.set(partido, (p = { ...vazia(), membros: new Set() }))
        somar(p, voto, lado)
        if (voto === 'S' || voto === 'N') p.membros.add(x.codigoParlamentar)
      }
      return { senador: x.codigoParlamentar, partido, voto }
    })
    const n = (t: Voto) => votos.filter((x) => x.voto === t).length
    return {
      codigo,
      identificacao: v.identificacao ?? '',
      ementa: v.ementa ?? '',
      data: v.dataSessao,
      descricao: v.descricaoVotacao ?? '',
      aprovado: v.resultadoVotacao === 'A' ? true : v.resultadoVotacao === 'R' ? false : null,
      consulta,
      situacao,
      ladoConsulta: lado,
      placar: { sim: n('S'), nao: n('N'), abstencao: n('A'), semVoto: n('X') },
      votos,
      urlConsulta: URL_CONSULTA + codigo,
      urlMateria: URL_MATERIA + codigo,
    }
  })

  const conta = (s: Situacao) => projetos.filter((p) => p.situacao === s).length
  return {
    atualizadoEm: agora.toISOString(),
    periodo: { inicio: leg.inicio, fim: [diaBrasilia(agora), leg.fim].sort()[0] },
    minVotosConsulta: MIN_VOTOS_CONSULTA,
    cobertura: {
      votacoesNominais: votacoes.length,
      secretas: votacoes.filter((v) => v.votacaoSecreta === 'S').length,
      projetosComTextoVotado: projetos.length,
      projetosNaConta: conta('valida'),
      poucosVotos: conta('poucos_votos'),
      empates: conta('empate'),
      semConsulta: conta('sem_consulta'),
    },
    geral,
    senadores: [...senadores.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
    partidos: [...partidos.entries()]
      .map(([partido, { membros, ...c }]) => ({ partido, senadores: membros.size, ...c }))
      .sort((a, b) => a.partido.localeCompare(b.partido, 'pt-BR')),
    projetos,
  }
}

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function baixar(url: string, accept: string): Promise<Response> {
  let erro: unknown
  for (const atraso of [0, 2000, 8000]) {
    if (atraso) await esperar(atraso)
    try {
      const res = await fetch(url, { headers: { Accept: accept }, signal: AbortSignal.timeout(90_000) })
      if (res.ok) return res
      erro = new Error(`HTTP ${res.status} em ${url}`)
    } catch (e) {
      erro = e
    }
  }
  throw erro
}

/** Semestres do início da legislatura até hoje ou o fim dela; a API recusa intervalos maiores que um ano. */
export function janelas(dia: string, leg: Legislatura): Array<[string, string]> {
  const hoje = dia < leg.fim ? dia : leg.fim
  const out: Array<[string, string]> = []
  for (let ano = leg.anos[0]; ano <= Number(hoje.slice(0, 4)); ano++) {
    for (const [i, f] of [[ano === leg.anos[0] ? leg.inicio.slice(5) : '01-01', '06-30'], ['07-01', '12-31']]) {
      const inicio = `${ano}-${i}`
      if (inicio <= hoje) out.push([inicio, `${ano}-${f}` < hoje ? `${ano}-${f}` : hoje])
    }
  }
  return out
}

/**
 * Refaz o painel. Qualquer falha de fonte lança erro e mantém a versão
 * anterior: dado incompleto não pode virar "sem consulta" na tela.
 */
export async function atualizarPainelConsulta(
  env: Env,
  pausaMs = 1500,
  leg: Legislatura = legislaturaCorrente(env),
): Promise<PainelConsulta> {
  const agora = agoraDoRelogio(env)
  const atuais = new Map(
    (await getLatestRanking(env, leg.numero)).map((s) => [
      Number(s.senadorCod),
      { partido: s.partido, emExercicio: s.emExercicio !== false },
    ]),
  )
  // Da virada até a primeira coleta a legislatura nova não tem ranking: painel vazio e válido, sem abortar o job.
  if (atuais.size === 0) {
    // Painel já calculado e ranking sumido é falha, não começo de legislatura: mantém o painel.
    if ((await lerPainelConsulta(env, leg))?.projetos.length) throw new Error('ranking vazio: painel anterior mantido')
    const vazio = montarPainel([], new Map(), atuais, agora, leg)
    await env.SENADO_CACHE.put(chavePainel(leg), JSON.stringify(vazio))
    return vazio
  }
  // Na fase de registros a coorte pode ser pequena; depois dela, menos que o Senado inteiro é falha de coleta.
  const minimo = mesesDecorridos(leg, hojeBrasilia(env)) < MESES_SEM_NOTA && leg.numero === legislaturaCorrente(env).numero ? 1 : 81
  if (atuais.size < minimo) throw new Error(`ranking com ${atuais.size} senadores: não dá para saber quem está em exercício`)
  const unicas = new Map<number, VotacaoFonte>()
  for (const [inicio, fim] of janelas(hojeBrasilia(env), leg)) {
    const url = `${env.LEGIS_BASE_URL}/votacao?dataInicio=${inicio}&dataFim=${fim}`
    const lista: unknown = await (await baixar(url, 'application/json')).json()
    if (!Array.isArray(lista)) throw new Error(`votações: resposta inesperada em ${url}`)
    for (const v of lista as VotacaoFonte[]) unicas.set(v.codigoSessaoVotacao, v)
    await esperar(pausaMs)
  }
  const votacoes = [...unicas.values()]

  // Consulta encerrada não muda mais: reaproveita o placar já lido.
  const anterior = await lerPainelConsulta(env, leg)
  const guardados = new Map((anterior?.projetos ?? []).map((p) => [p.codigo, p.consulta]))
  const placares = new Map<number, Placar | null>()
  let baixadas = 0
  let semPlacar = 0
  const doTexto = votacoesDoTexto(votacoes)
  // Começo de legislatura: o Plenário ainda não votou texto nenhum. O painel sai vazio e válido.
  // Com painel já calculado, lista vazia é falha da fonte: mantém o que havia.
  if (!doTexto.length) {
    if (anterior?.projetos.length) throw new Error('fonte sem votação de texto: painel anterior mantido')
    const vazio = montarPainel(votacoes, placares, atuais, agora, leg)
    await env.SENADO_CACHE.put(chavePainel(leg), JSON.stringify(vazio))
    return vazio
  }
  for (const v of doTexto) {
    const codigo = v.codigoMateria as number
    const guardado = guardados.get(codigo) ?? null
    if (guardado && !guardado.aberta) {
      placares.set(codigo, guardado)
      continue
    }
    const placar = lerPlacar(await (await baixar(URL_CONSULTA + codigo, 'text/html')).text())
    baixadas++
    if (!placar) {
      semPlacar++
      console.warn(`[consulta-publica] página sem placar: matéria ${codigo}${guardado ? ' (mantido o anterior)' : ''}`)
    }
    placares.set(codigo, placar ?? guardado)
    await esperar(pausaMs)
  }
  if (!placares.size || (baixadas >= 5 && semPlacar > baixadas * 0.2)) {
    throw new Error(`consulta pública: ${semPlacar} de ${baixadas} páginas sem placar; o site pode ter mudado`)
  }

  const painel = montarPainel(votacoes, placares, atuais, agora, leg)
  await env.SENADO_CACHE.put(chavePainel(leg), JSON.stringify(painel))
  return painel
}

export async function lerPainelConsulta(env: Env, leg: Legislatura = legislaturaCorrente(env)): Promise<PainelConsulta | null> {
  const painel = (await env.SENADO_CACHE.get(chavePainel(leg), 'json')) as PainelConsulta | null
  // Transição: até o job diário gravar a chave nova, vale o painel gravado sem
  // legislatura no nome, que era sempre o da 57ª.
  if (!painel && leg.numero === 57) return (await env.SENADO_CACHE.get('consulta-publica:v1', 'json')) as PainelConsulta | null
  return painel
}
