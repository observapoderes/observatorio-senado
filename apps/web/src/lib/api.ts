import type {
  RankingResponse,
  MetaResponse,
  IdsScore,
  CeapResponse,
  AfastadosResponse,
  FilterPreset,
  ListResultBase,
  AutoriaItem,
  RelatoriaItem,
  ComissaoItem,
  CargoItem,
  DiscursoItem,
  DespesasResponse,
  PerfilSenador,
  VotacoesResponse,
} from './types'

const API_URL =
  process.env.NEXT_PUBLIC_API_URL ??
  'https://api.observasenado.org'

/** Legislatura em que este build foi gerado. Cada build fala sempre com ela, mesmo depois da virada. */
let legislaturaDoBuild: number | undefined

/** Chamada pelo provedor da legislatura, antes de qualquer pedido. */
export function definirLegislaturaDoBuild(numero: number): void {
  legislaturaDoBuild = numero
}

/** Rotas cujo resultado depende da legislatura; as demais (newsletter, saúde, verificação de certificado) ficam como estão. */
const ROTAS_POR_LEGISLATURA = /^\/api\/(ranking|senador\/|consulta-publica|premiacao(?!\/verificar))/

/**
 * Endereço de uma rota da API. Todo pedido por legislatura leva `?legislatura=<n>`: o que a página pede
 * (arquivo) ou, na falta, a do build. Assim o build da 57ª segue mostrando a 57ª depois da virada, inteira e coerente.
 */
export function urlDaApi(caminho: string): string {
  const [rota, busca = ''] = caminho.split('?')
  const qs = new URLSearchParams(busca)
  if (legislaturaDoBuild !== undefined && ROTAS_POR_LEGISLATURA.test(rota) && !qs.has('legislatura')) qs.set('legislatura', String(legislaturaDoBuild))
  const q = qs.toString()
  return `${API_URL}${rota}${q ? `?${q}` : ''}`
}

/** Pedido à API por legislatura, com prazo. Erro HTTP leva `status` e `corpo` (o JSON da resposta, quando houver). */
export async function apiFetch<T>(path: string, init?: { signal?: AbortSignal; semCache?: boolean }): Promise<T> {
  const res = await fetch(urlDaApi(path), {
    ...(init?.semCache === false ? {} : { cache: 'no-store' as const }),
    // Sem prazo, uma API que aceita a conexão e não responde deixaria "Buscando" para sempre.
    signal: init?.signal ?? AbortSignal.timeout(20_000),
  })
  if (!res.ok) {
    // `status` deixa a tela separar "não existe" (404) de "não carregou"; `corpo` traz, por exemplo, `legislaturas` no 404 de um senador.
    const corpo = await res.json().catch(() => null)
    throw Object.assign(new Error(`API error ${res.status}: ${path}`), { status: res.status, corpo })
  }
  return res.json() as Promise<T>
}

export async function getRanking(params?: {
  partido?: string
  uf?: string
  bloco?: string
  filter?: FilterPreset
  status?: string
  meses_min?: number
  ordenar?: string
  /** Legislatura arquivada (sem o parâmetro vale a corrente). */
  legislatura?: number
}): Promise<RankingResponse> {
  const qs = new URLSearchParams()
  if (params?.partido) qs.set('partido', params.partido)
  if (params?.uf) qs.set('uf', params.uf)
  if (params?.bloco) qs.set('bloco', params.bloco)
  if (params?.filter && params.filter !== 'geral') qs.set('filter', params.filter)
  if (params?.status) qs.set('status', params.status)
  if (params?.meses_min) qs.set('meses_min', String(params.meses_min))
  if (params?.ordenar) qs.set('ordenar', params.ordenar)
  if (params?.legislatura) qs.set('legislatura', String(params.legislatura))
  const query = qs.toString() ? `?${qs}` : ''
  return apiFetch<RankingResponse>(`/api/ranking${query}`)
}

export async function getAfastados(): Promise<AfastadosResponse> {
  return apiFetch<AfastadosResponse>('/api/ranking?filter=afastados')
}

export async function getRankingMeta(): Promise<MetaResponse> {
  return apiFetch<MetaResponse>('/api/ranking/meta')
}

export async function getSenador(codigo: string, legislatura?: number): Promise<IdsScore> {
  return apiFetch<IdsScore>(`/api/senador/${codigo}${legislatura ? `?legislatura=${legislatura}` : ''}`)
}

export async function getCeap(
  codigo: string,
  ano?: number,
): Promise<CeapResponse> {
  const q = ano ? `?ano=${ano}` : ''
  return apiFetch<CeapResponse>(`/api/ceap/${codigo}${q}`)
}

interface PageOpts {
  pagina?: number
  porPagina?: number
  ano?: number
  /** Legislatura arquivada (sem o parâmetro vale a corrente). */
  legislatura?: number
}

function pageQs(opts?: PageOpts): string {
  const qs = new URLSearchParams()
  if (opts?.legislatura) qs.set('legislatura', String(opts.legislatura))
  if (opts?.pagina) qs.set('pagina', String(opts.pagina))
  if (opts?.porPagina) qs.set('porPagina', String(opts.porPagina))
  if (opts?.ano) qs.set('ano', String(opts.ano))
  return qs.toString() ? `?${qs}` : ''
}

export async function getPerfil(codigo: string): Promise<PerfilSenador> {
  return apiFetch<PerfilSenador>(`/api/senador/${codigo}/perfil`)
}

export async function getAutorias(codigo: string, opts?: PageOpts): Promise<ListResultBase<AutoriaItem>> {
  return apiFetch<ListResultBase<AutoriaItem>>(`/api/senador/${codigo}/autorias${pageQs(opts)}`)
}

export async function getRelatorias(codigo: string, opts?: PageOpts): Promise<ListResultBase<RelatoriaItem>> {
  return apiFetch<ListResultBase<RelatoriaItem>>(`/api/senador/${codigo}/relatorias${pageQs(opts)}`)
}

export async function getVotacoes(codigo: string, opts?: PageOpts): Promise<VotacoesResponse> {
  return apiFetch<VotacoesResponse>(`/api/senador/${codigo}/votacoes${pageQs(opts)}`)
}

function ativoQs(ativo?: boolean, legislatura?: number): string {
  const qs = new URLSearchParams()
  if (ativo !== undefined) qs.set('ativo', String(ativo))
  if (legislatura) qs.set('legislatura', String(legislatura))
  return qs.toString() ? `?${qs}` : ''
}

export async function getComissoes(codigo: string, ativo?: boolean, legislatura?: number): Promise<ListResultBase<ComissaoItem>> {
  const q = ativoQs(ativo, legislatura)
  return apiFetch<ListResultBase<ComissaoItem>>(`/api/senador/${codigo}/comissoes${q}`)
}

export async function getCargos(codigo: string, ativo?: boolean, legislatura?: number): Promise<ListResultBase<CargoItem>> {
  const q = ativoQs(ativo, legislatura)
  return apiFetch<ListResultBase<CargoItem>>(`/api/senador/${codigo}/cargos${q}`)
}

export async function getDiscursos(codigo: string, opts?: PageOpts): Promise<ListResultBase<DiscursoItem>> {
  return apiFetch<ListResultBase<DiscursoItem>>(`/api/senador/${codigo}/discursos${pageQs(opts)}`)
}

export async function getApartes(codigo: string, opts?: PageOpts): Promise<ListResultBase<DiscursoItem>> {
  return apiFetch<ListResultBase<DiscursoItem>>(`/api/senador/${codigo}/apartes${pageQs(opts)}`)
}

export async function getDespesasDetalhadas(
  codigo: string,
  opts?: PageOpts & { tipo?: string; fornecedor?: string },
): Promise<DespesasResponse> {
  const qs = new URLSearchParams()
  if (opts?.legislatura) qs.set('legislatura', String(opts.legislatura))
  if (opts?.pagina) qs.set('pagina', String(opts.pagina))
  if (opts?.porPagina) qs.set('porPagina', String(opts.porPagina))
  if (opts?.ano) qs.set('ano', String(opts.ano))
  if (opts?.tipo) qs.set('tipo', opts.tipo)
  if (opts?.fornecedor) qs.set('fornecedor', opts.fornecedor)
  const q = qs.toString() ? `?${qs}` : ''
  return apiFetch<DespesasResponse>(`/api/senador/${codigo}/despesas${q}`)
}
