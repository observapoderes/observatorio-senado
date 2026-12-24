import type { ResumoTramitacao } from './services/proposicoes'

// Types shared between worker services and routes

/**
 * Taxonomia do mandato. NÃO adicionar valores novos sem antes garantir que o
 * frontend publicado tolere desconhecidos: o campo é indexado em dicionários
 * de rótulo e um valor novo derrubou observasenado.org em 2026-08-08.
 * Sinalize estado novo com campo booleano próprio (ver `emExercicio`).
 */
export type SenadorStatus =
  | 'titular_pleno'
  | 'titular_voltou'
  | 'suplente_efetivo'
  | 'suplente_recente'
  | 'recente'
  | 'afastado'

export type Confianca = 'alta' | 'media' | 'baixa'

export interface Senador {
  codigo: string
  nome: string
  partido: string
  uf: string
  bloco: string
  fotoUrl: string
  email?: string
  /** Forma oficial de tratamento do Senado ("Senador", "Senadora"). */
  formaTratamento?: string
  dataInicioExercicio?: string
  mesesAtivos?: number
  /** Meses de exercício até a data oficial do prêmio; igual a `mesesAtivos` enquanto ela não passou. */
  mesesPremio?: number
  status?: SenadorStatus
  confianca?: Confianca
  /** false = exerceu o mandato na Leg 57 mas já saiu (prêmio da legislatura). */
  emExercicio?: boolean
  /** Última DataFim de exercício na Leg 57 — só para quem já saiu. */
  dataFimExercicio?: string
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
  /** Meses de exercício até a data oficial do prêmio: é o que decide quem concorre. Ausente em ranking gravado antes do campo. */
  mesesPremio?: number
  auxilioMoradia?: boolean
  imovelFuncional?: boolean
  /** Nulo na fase de registros da legislatura (nota não publicada), igual às dimensões. */
  idsTotal: number | null
  // Dimensões IDS v2 (0-100, normalizadas)
  dimProdutividade: number | null
  dimEfetividade: number | null
  dimParticipacao: number | null
  dimFiscalizacao: number | null
  dimCeap: number | null
  dimTransparencia: number | null
  // Indicadores brutos
  autoriasTotal: number
  autoriasAprovadas: number
  votacaoPresentes: number
  votacoesTotal: number
  votacoesComissaoPresentes?: number
  votacoesComissaoTotal?: number
  relatoriasTotal: number
  discursosTotal: number
  apartesTotal: number
  ceapTotalAno: number
  // CEAP breakdown (IDS v2 Fase 2)
  ceapDivulgacao?: number
  ceapEscritorio?: number
  ceapLocomocao?: number
  ceapConsultoria?: number
  ceapOutros?: number
  pctDivulgacao?: number
  escritoriosCount?: number
  // Cargos exercidos (informativo, não entra no IDS)
  cargosLideranca?: number
  cargosTitulos?: string[]
  // IDS v3: shrinkage por tempo de mandato + status
  status?: SenadorStatus
  confianca?: Confianca
  idsTotalBruto?: number
  // IDS v4: coorte da legislatura + elegibilidade ao prêmio
  emExercicio?: boolean
  dataFimExercicio?: string
  /** Coorte de referência das notas (≥ MESES_MIN_PREMIO meses). Quem disputa: `concorreAoPremio`. */
  elegivelPremio?: boolean
}

/** Score com nota publicada: o que a apuração do prêmio e as contas de nota exigem. */
export type IdsScoreComNota = IdsScore & {
  idsTotal: number
  dimProdutividade: number
  dimEfetividade: number
  dimParticipacao: number
  dimFiscalizacao: number
  dimCeap: number
  dimTransparencia: number
}

export function temNota(s: IdsScore): s is IdsScoreComNota {
  return s.idsTotal !== null
}

export interface RawDimensions {
  tramitacao: ResumoTramitacao
  autoriasTotal: number
  autoriasAprovadas: number
  // IDS v2: produtividade ponderada por tipo de proposição
  produtividadePonderada: number
  // IDS v2: efetividade ponderada por status × tipo
  efetividadePonderada: number
  efetividadeBase: number // soma de pesos das proposições (denominador)
  votacoesPresentes: number
  votacoesTotal: number
  votacoesComissaoPresentes: number
  votacoesComissaoTotal: number
  relatoriasTotal: number
  discursosTotal: number
  apartesTotal: number
  cargosLideranca: number
  cargosTitulos: string[]
  ceapTotalAno: number
  // CEAP breakdown (Fase 2)
  ceapDivulgacao?: number
  ceapEscritorio?: number
  ceapLocomocao?: number
  ceapConsultoria?: number
  ceapOutros?: number
  escritoriosCount?: number
}

export interface CeapMes {
  mes: number
  ano: number
  valorTotal: number
}

export interface Env {
  SENADO_CACHE: KVNamespace
  SENADO_DB: D1Database
  LEGIS_BASE_URL: string
  ADM_BASE_URL: string
  CACHE_TTL: string
  ENVIRONMENT: string
  /** Relógio de ensaio (ISO com fuso). Ignorado quando ENVIRONMENT é production. */
  RELOGIO_SIMULADO?: string
  ADMIN_SECRET: string
  /** Selo dos certificados. Ausente: vale o ADMIN_SECRET. */
  CERT_SECRET?: string
  /** Link de veto da newsletter. Ausente: vale o ADMIN_SECRET. */
  VETO_SECRET?: string
  RESEND_API_KEY?: string
  /** Domínio das passkeys do painel. Ausente: observasenado.org. */
  PASSKEY_RP_ID?: string
  /** Origens exatas do painel, separadas por vírgula. Ausente: https://observasenado.org. */
  PASSKEY_ORIGENS?: string
  /** Endereço que recebe a prévia da newsletter e o aviso de passkey cadastrada ou removida. */
  ADMIN_PREVIEW_EMAIL?: string
}
