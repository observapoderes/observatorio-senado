export type SenadorStatus =
  | 'titular_pleno'
  | 'titular_voltou'
  | 'suplente_efetivo'
  | 'suplente_recente'
  | 'recente'
  | 'afastado'

export type Confianca = 'alta' | 'media' | 'baixa'

export type FilterPreset =
  | 'premio'
  | 'geral'
  | 'ativos'
  | 'titulares'
  | 'suplentes'
  | 'recentes'
  | 'encerrados'
  | 'afastados'

export type EtapaTramitacao = 'sem_avanco' | 'instrucao' | 'aprovado_senado' | 'camara' | 'sancao' | 'norma'

export interface ResumoTramitacao {
  normativas: number
  porEtapa: Record<EtapaTramitacao, number>
  pontosPonderados: number
  pesoTotal: number
  pesoQuadradoTotal: number
  proporcao: number
  amostraEfetiva: number
  evidenciasSemData: number
  dataCorte: string
}

export interface Tramitacao {
  normativa: boolean
  etapa: EtapaTramitacao
  pontos: number
  rotulo: string
  dataCorte: string
  evidencias: { etapa: EtapaTramitacao; data: string; fonte: string; descricao: string }[]
  evidenciasSemData: number
}

export interface IdsScore {
  metodologiaVersao?: string
  tramitacao?: ResumoTramitacao
  efetividadeAjustada?: number
  senadorCod: string
  nome: string
  partido: string
  uf: string
  bloco: string
  fotoUrl?: string
  dataInicioExercicio?: string
  mesesAtivos?: number
  /** Meses de exercício até a data oficial do prêmio: é o que decide quem concorre. Ausente em ranking antigo. */
  mesesPremio?: number
  auxilioMoradia?: boolean
  imovelFuncional?: boolean
  /** Nota de 0 a 100. Na fase de registros (começo de legislatura) a API manda `null` aqui e nas seis dimensões; use `temNota`. */
  idsTotal: number | null
  dimProdutividade: number | null
  dimEfetividade: number | null
  dimParticipacao: number | null
  dimFiscalizacao: number | null
  dimCeap: number | null
  dimTransparencia: number | null
  autoriasTotal: number
  autoriasAprovadas: number
  votacaoPresentes: number
  votacoesTotal: number
  relatoriasTotal: number
  discursosTotal: number
  apartesTotal: number
  votacoesComissaoPresentes?: number
  votacoesComissaoTotal?: number
  ceapTotalAno: number
  ceapDivulgacao?: number
  ceapEscritorio?: number
  ceapLocomocao?: number
  ceapConsultoria?: number
  ceapOutros?: number
  pctDivulgacao?: number
  escritoriosCount?: number
  cargosLideranca?: number
  cargosTitulos?: string[]
  posicao?: number
  totalSenadores?: number
  status?: SenadorStatus
  confianca?: Confianca
  idsTotalBruto?: number
  // IDS v4: coorte da legislatura + prêmio da Leg 57
  emExercicio?: boolean
  dataFimExercicio?: string
  elegivelPremio?: boolean
  /** Disputa o prêmio da legislatura (ao menos 24 meses de exercício). */
  concorrePremio?: boolean
  /** Ano da eleição da cadeira (2018 ou 2022); ausente se a fonte falhar. */
  eleitoEm?: number | null
  /** Só em `/api/senador/:codigo`: instante do cálculo do ranking e total que concorre ao prêmio. */
  computedAt?: string | null
  concorrentes?: number
  formaTratamento?: string
  email?: string
  /** Envelope da legislatura (só em `/api/senador/:codigo`). */
  legislatura?: number
  fase?: 'registros' | 'parcial' | 'plena'
  publicaNota?: boolean
}

export interface SenadorAfastado {
  codigo: string
  nome: string
  partido: string
  uf: string
  fotoUrl?: string
  motivo: string
  dataInicio: string
  dataFim?: string
}

export interface RankingResponse {
  metodologiaVersao?: string | null
  total: number
  filter?: FilterPreset
  ordenar?: string
  computedAt?: string | null
  /** Total que concorre ao prêmio; é o denominador da posição. */
  concorrentes?: number
  empty?: boolean
  /** Envelope da legislatura: de qual legislatura e fase é esta resposta (a página pode ter sido gerada para outra). */
  legislatura?: number
  fase?: 'registros' | 'parcial' | 'plena'
  publicaNota?: boolean
  arquivo?: { status: 'fechando' | 'encerrada'; fechadaEm: string | null; rankingSha256: string | null; csvSha256?: string | null } | null
  data: IdsScore[]
}

export interface AfastadosResponse {
  total: number
  filter: 'afastados'
  data: SenadorAfastado[]
}

export interface MetaResponse {
  metodologiaVersao?: string | null
  partidos: string[]
  ufs: string[]
  blocos: string[]
  statuses?: string[]
  filtros?: FilterPreset[]
  ordenacao?: string[]
  premio?: {
    legislatura: number
    mesesMinimos: number
    elegiveis: number
    total: number
  }
}

// ─── Premiação Leg 57 ─────────────────────────────────────────────────────
export type RegiaoId = 'N' | 'NE' | 'CO' | 'SE' | 'S'
export type EixoPremio = 'grande_premio' | 'regional' | 'estadual' | 'tematico'

/** Dado contado por trás da nota normalizada de uma categoria. */
export interface IndicadorBruto {
  rotulo: string
  valor: number
  unidade: string
  detalhe: string
  /** Decomposição por dimensão, presente nas categorias medidas pelo IDS. */
  composicao?: { rotulo: string; valor: number }[]
}

export interface Premiado {
  posicao: number
  senadorCod: string
  nome: string
  partido: string
  uf: string
  regiao?: RegiaoId
  fotoUrl?: string
  idsTotal: number
  /** Valor da métrica que ordena a categoria. */
  valor: number
  mesesAtivos: number
  emExercicio: boolean
  dataFimExercicio?: string
  indicador: IndicadorBruto
}

export interface CategoriaPremio {
  id: string
  eixo: EixoPremio
  titulo: string
  descricao: string
  criterio: string
  /** Peso da dimensão no IDS — só no eixo temático. */
  peso?: number
  regiao?: RegiaoId
  uf?: string
  ufs?: string[]
  elegiveis: number
  vencedor: Premiado
  podio: Premiado[]
  /** true quando o 1º lugar empatou na métrica e caiu no critério secundário. */
  houveDesempate: boolean
}

// ─── Detalhe ──────────────────────────────────────────────────────────────
export interface ListResultBase<T> {
  codigo: string
  total: number
  pagina: number
  porPagina: number
  data: T[]
  fonte: string
  atualizadoEm: string
}

export interface AutoriaItem {
  tramitacao?: Tramitacao
  idProcesso: number
  identificacao: string
  ementa: string
  dataApresentacao: string
  sigla: string
  numero: string
  ano: string
  autoriaTexto?: string
  primeiroAutor?: boolean
  situacao?: string
  ultimoLocal?: string
  url?: string
}

export interface RelatoriaItem {
  idProcesso: number
  codigoMateria?: number
  identificacao?: string
  ementa: string
  comissaoCodigo?: number
  comissaoSigla?: string
  comissaoNome?: string
  papel: string
  dataDesignacao: string
  dataDestituicao?: string
  encerramento?: string
  url?: string
}

export interface VotacaoItem {
  codigoSessao: number
  codigoVotacao: number
  dataSessao: string
  identificacao: string
  ementa: string
  descricaoVotacao: string
  voto: string
  resultado?: string
  url?: string
}

/** Resumo dos votos do ano inteiro (não da página). `presente`: não votou, mas presidia ou estava presente. `outros`: ausência, licença e missão. */
export interface ResumoVotos {
  sim: number
  nao: number
  abstencao: number
  secreto: number
  presente: number
  outros: number
}

export interface VotacoesResponse extends ListResultBase<VotacaoItem> {
  resumo?: ResumoVotos
}

export interface ComissaoItem {
  codigo: string
  sigla: string
  nome: string
  casa?: string
  participacao: string
  dataInicio: string
  dataFim?: string
  ativo: boolean
}

export interface CargoItem {
  cargo: string
  comissaoCodigo?: string
  comissaoSigla?: string
  comissaoNome?: string
  casa?: string
  dataInicio: string
  dataFim?: string
  ativo: boolean
}

export interface DiscursoItem {
  codigoPronunciamento: string
  data: string
  casa: string
  tipoUsoPalavra: string
  resumo: string
  urlTextoIntegral?: string
  urlTextoBinario?: string
}

export interface DespesaItem {
  id: number
  ano: number
  mes: number
  data?: string
  tipoDocumento: string
  tipoDespesa: string
  cpfCnpj: string
  fornecedor: string
  documento?: string
  detalhamento?: string
  valor: number
}

export interface DespesasResumo {
  totalAno: number
  totalTransacoes: number
  porTipo: Array<{ tipo: string; total: number; transacoes: number }>
  porMes: Array<{ mes: number; total: number }>
  topFornecedores: Array<{ nome: string; cpfCnpj: string; total: number; transacoes: number }>
}

export interface DespesasResponse extends ListResultBase<DespesaItem> {
  resumo: DespesasResumo
}

export interface PerfilSenador {
  codigo: string
  nome: string
  partido?: string
  uf?: string
  email?: string
  telefones?: string[]
  fotoUrl?: string
  paginaSenado?: string
  endereco?: string
  mandatos: Array<{
    legislatura: string
    inicio: string
    fim?: string
    participacao: string
    partido?: string
    suplentes?: Array<{ descricao: string; nome: string }>
  }>
  filiacoes: Array<{ partido: string; dataFiliacao: string; dataDesfiliacao?: string }>
  profissoes: string[]
  formacao: Array<{ nivel: string; curso: string; instituicao?: string }>
  fonte: string
  atualizadoEm: string
}

export type AbaSenador =
  | 'resumo'
  | 'autorias'
  | 'relatorias'
  | 'votacoes'
  | 'comissoes'
  | 'cargos'
  | 'discursos'
  | 'apartes'
  | 'despesas'
  | 'perfil'

export interface CeapMes {
  mes: number
  ano: number
  valorTotal: number
}

export interface CeapResponse {
  codigo: string
  ano: number
  meses: CeapMes[]
}

export type SortKey = keyof Pick<
  IdsScore,
  | 'idsTotal'
  | 'dimProdutividade'
  | 'dimEfetividade'
  | 'dimParticipacao'
  | 'dimFiscalizacao'
  | 'dimCeap'
  | 'dimTransparencia'
  | 'nome'
  | 'partido'
  | 'uf'
>

export type SortDir = 'asc' | 'desc'
