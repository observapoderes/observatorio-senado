import { temNota } from '../types'
import type { Env, IdsScore, IdsScoreComNota } from '../types'
import { MESES_MIN_PREMIO } from './legis'
import { MESES_PREMIO, agora, idEdicao, legislatura as legislaturaDe } from './legislatura'
import type { Legislatura } from './legislatura'
import { WEIGHTS, getRankingSnapshot } from './ranking'

/**
 * Prêmio Observatório do Senado, de qualquer legislatura.
 *
 * 39 prêmios em 4 eixos (geral, regional, estadual, temático). Duas réguas de tempo, propositalmente distintas:
 * entra na coorte pontuada quem tem ≥ MESES_MIN_PREMIO meses de exercício
 * (`elegivelPremio`), e disputa os prêmios quem tem ≥ MESES_MIN_VITORIA.
 *
 * Decisões de desenho (2026-09-22):
 *  - Acúmulo é permitido: vencer o Grande Prêmio não tira ninguém do páreo
 *    regional, estadual nem temático. Cada eixo premia o líder real da sua régua.
 *  - Quem já saiu do exercício concorre normalmente, sem distinção visual.
 *    `emExercicio`/`dataFimExercicio` seguem no payload para quem quiser exibir.
 *  - O resultado é definitivo, não prévia. Por isso a apuração roda sobre um
 *    snapshot FIXADO (ver `getSnapshotFixado`) e não sobre o mais recente: o
 *    cron recalcula todo domingo e os vencedores mudariam em silêncio.
 */

/**
 * Mínimo de meses em exercício para CONCORRER a um prêmio — metade dos 48
 * meses da legislatura.
 *
 * É régua distinta de MESES_MIN_PREMIO (12), que define quem entra na coorte
 * pontuada do IDS e serve de população de referência do z-score. Aquela decide
 * quem é avaliado; esta decide quem disputa: um prêmio de fim de legislatura
 * pressupõe ter exercido ao menos metade dela. Quem fica entre as duas réguas
 * continua com score publicado no ranking, apenas fora da disputa.
 *
 * Mexer aqui NÃO altera nota de ninguém: a normalização segue calculada sobre
 * os elegíveis de MESES_MIN_PREMIO em computeRanking.
 */
export const MESES_MIN_VITORIA = MESES_PREMIO

/**
 * Disputa o prêmio da legislatura: está na coorte de referência e cumpre a régua da vitória.
 * Os meses que contam são os de exercício até a data oficial do prêmio (`mesesPremio`);
 * ranking gravado antes desse campo vale pelos meses do próprio ranking.
 */
export function concorreAoPremio(
  s: Pick<IdsScoreComNota, 'elegivelPremio' | 'mesesAtivos' | 'mesesPremio'>,
  mesesMin = MESES_MIN_VITORIA,
): boolean {
  return s.elegivelPremio !== false && (s.mesesPremio ?? s.mesesAtivos ?? 0) >= mesesMin
}

export type RegiaoId = 'N' | 'NE' | 'CO' | 'SE' | 'S'
export type EixoId = 'grande_premio' | 'regional' | 'estadual' | 'tematico'

/** Regiões do IBGE. A UF é o único vínculo territorial disponível no snapshot. */
export const REGIOES: Record<RegiaoId, { nome: string; ufs: string[] }> = {
  N: { nome: 'Norte', ufs: ['AC', 'AM', 'AP', 'PA', 'RO', 'RR', 'TO'] },
  NE: {
    nome: 'Nordeste',
    ufs: ['AL', 'BA', 'CE', 'MA', 'PB', 'PE', 'PI', 'RN', 'SE'],
  },
  CO: { nome: 'Centro-Oeste', ufs: ['DF', 'GO', 'MS', 'MT'] },
  SE: { nome: 'Sudeste', ufs: ['ES', 'MG', 'RJ', 'SP'] },
  S: { nome: 'Sul', ufs: ['PR', 'RS', 'SC'] },
}

const UF_PARA_REGIAO: Record<string, RegiaoId> = Object.fromEntries(
  Object.entries(REGIOES).flatMap(([id, r]) =>
    r.ufs.map((uf) => [uf, id as RegiaoId]),
  ),
)

export function regiaoDaUf(uf: string): RegiaoId | undefined {
  return UF_PARA_REGIAO[uf.toUpperCase()]
}

/** Nome por extenso das UFs, para o título das categorias estaduais. */
export const NOMES_UF: Record<string, string> = {
  AC: 'Acre', AM: 'Amazonas', AP: 'Amapá', PA: 'Pará', RO: 'Rondônia',
  RR: 'Roraima', TO: 'Tocantins',
  AL: 'Alagoas', BA: 'Bahia', CE: 'Ceará', MA: 'Maranhão', PB: 'Paraíba',
  PE: 'Pernambuco', PI: 'Piauí', RN: 'Rio Grande do Norte', SE: 'Sergipe',
  DF: 'Distrito Federal', GO: 'Goiás', MS: 'Mato Grosso do Sul', MT: 'Mato Grosso',
  ES: 'Espírito Santo', MG: 'Minas Gerais', RJ: 'Rio de Janeiro', SP: 'São Paulo',
  PR: 'Paraná', RS: 'Rio Grande do Sul', SC: 'Santa Catarina',
}

/**
 * Se o resultado da apuração é público.
 *
 * Desligado enquanto a legislatura não termina (decisão de 2026-10-19): a
 * página e a API pública mostram só as categorias, sem vencedores nem pódio.
 * A apuração completa segue disponível para o admin.
 */
export const DIVULGAR_RESULTADO = false

// A régua da vitória não pode ser mais frouxa que a da coorte pontuada:
// premiaria quem o IDS nem considera avaliável.
if (MESES_MIN_VITORIA < MESES_MIN_PREMIO) {
  console.warn(
    `[premiacao] MESES_MIN_VITORIA (${MESES_MIN_VITORIA}) < ` +
      `MESES_MIN_PREMIO (${MESES_MIN_PREMIO})`,
  )
}

/**
 * Piso de linhas para uma apuração ser considerada confiável.
 *
 * O snapshot de 2026-08-23 gravou 81 linhas em vez das 105 da coorte — um cron
 * parcial. Publicar prêmio sobre um snapshot truncado premiaria o vencedor de
 * uma coorte incompleta, então a apuração recusa em vez de degradar.
 */
export const MIN_LINHAS_SNAPSHOT = 100

/** Menor coorte aceita como completa numa legislatura que não é a 57ª (as 81 cadeiras). */
export const MIN_LINHAS_COORTE_BASE = 81

/**
 * Piso de linhas por legislatura. A 57ª segue com `MIN_LINHAS_SNAPSHOT`. As
 * seguintes aceitam 81 linhas, e nunca menos do que o snapshot anterior da mesma
 * legislatura (a coorte só cresce: quem sai do exercício continua nela). Sem nota
 * publicada (fase de registros, coorte ainda pequena) o snapshot vale como
 * registro com qualquer tamanho.
 */
export function pisoLinhasSnapshot(
  legislatura: number,
  opcoes: { linhasAnteriores?: number; publicaNota?: boolean } = {},
): number {
  if (opcoes.publicaNota === false) return 1
  if (legislatura === 57) return MIN_LINHAS_SNAPSHOT
  return Math.max(MIN_LINHAS_COORTE_BASE, opcoes.linhasAnteriores ?? 0)
}

/** Chave do snapshot fixado de cada legislatura (`snapshot_leg57`, `snapshot_leg58`...). */
export const chaveSnapshot = (legislatura: number): string => `snapshot_leg${legislatura}`

/** Meses de exercício, protegido contra divisão por zero. */
function meses(s: IdsScoreComNota): number {
  return Math.max(s.mesesAtivos ?? 0, 1)
}

/**
 * Indicador bruto por dimensão, usado só como critério de desempate.
 *
 * As dimensões são arredondadas para inteiro na persistência, então empates no
 * topo acontecem de fato (Participação e Transparência já empatam hoje). Estas
 * funções reproduzem a taxa bruta de `computeRanking` a partir das colunas do
 * snapshot — exceto produtividade e efetividade, cujas versões ponderadas por
 * tipo de proposição não são persistidas e aqui aparecem como proxy declarado.
 */
const INDICADOR_BRUTO = {
  /** Proxy: a produtividade do IDS é ponderada por tipo de proposição. */
  produtividade: (s: IdsScoreComNota) => s.autoriasTotal / meses(s),
  /** v5 persiste a proporção ponderada; históricos mantêm o proxy original. */
  efetividade: (s: IdsScoreComNota) =>
    s.tramitacao?.proporcao ?? s.autoriasAprovadas / Math.max(s.autoriasTotal, 1),
  participacao: (s: IdsScoreComNota) => {
    const plen = s.votacoesTotal > 0 ? s.votacaoPresentes / s.votacoesTotal : 0
    const com =
      (s.votacoesComissaoTotal ?? 0) > 0
        ? (s.votacoesComissaoPresentes ?? 0) / (s.votacoesComissaoTotal ?? 1)
        : plen
    return 0.6 * plen + 0.4 * com
  },
  fiscalizacao: (s: IdsScoreComNota) =>
    s.relatoriasTotal / (1 + 0.3 * (s.cargosLideranca ?? 0)) / meses(s),
  /** Negativo: gastar menos pontua mais, como na dimensão. */
  ceap: (s: IdsScoreComNota) => {
    const fator = Math.max(1 - 0.6 * ((s.pctDivulgacao ?? 0) / 100), 0.4)
    return -(s.ceapTotalAno / fator) / meses(s)
  },
  transparencia: (s: IdsScoreComNota) =>
    (s.discursosTotal + 0.5 * s.apartesTotal) / meses(s),
} as const

interface CategoriaDef {
  id: string
  eixo: EixoId
  titulo: string
  descricao: string
  /** Campo do IdsScore que ordena a categoria. */
  criterio: string
  /** Peso da dimensão no IDS — só para o eixo temático. */
  peso?: number
  regiao?: RegiaoId
  uf?: string
  valor: (s: IdsScoreComNota) => number
  bruto: (s: IdsScoreComNota) => number
  indicador: (s: IdsScoreComNota) => IndicadorBruto
}

const emMeses = (s: IdsScoreComNota) => `em ${s.mesesAtivos ?? 0} meses de exercício`

/** Categorias por IDS: a nota já é o total, então o indicador decompõe. */
const indicadorIds = (s: IdsScoreComNota): IndicadorBruto => ({
  rotulo: 'Composição do IDS',
  valor: s.idsTotal,
  unidade: 'de 100',
  detalhe: emMeses(s),
  composicao: [
    { rotulo: 'Produtividade', valor: s.dimProdutividade },
    { rotulo: 'Efetividade', valor: s.dimEfetividade },
    { rotulo: 'Participação', valor: s.dimParticipacao },
    { rotulo: 'Fiscalização', valor: s.dimFiscalizacao },
    { rotulo: 'CEAP', valor: s.dimCeap },
    { rotulo: 'Transparência', valor: s.dimTransparencia },
  ],
})

const TEMATICAS: CategoriaDef[] = [
  {
    id: 'produtividade',
    eixo: 'tematico',
    titulo: 'Produtividade legislativa',
    descricao:
      'Volume de proposições de autoria própria, ponderado por tipo e por mês de exercício.',
    criterio: 'dimProdutividade',
    peso: WEIGHTS.produtividade,
    valor: (s) => s.dimProdutividade,
    bruto: INDICADOR_BRUTO.produtividade,
    indicador: (s) => ({
      rotulo: 'Proposições de autoria',
      valor: s.autoriasTotal,
      unidade: s.autoriasTotal === 1 ? 'proposição' : 'proposições',
      detalhe: emMeses(s),
    }),
  },
  {
    id: 'efetividade',
    eixo: 'tematico',
    titulo: 'Efetividade',
    descricao:
      'Avanço comprovado das proposições normativas, ponderado por etapa e tipo, até a data de corte.',
    criterio: 'dimEfetividade',
    peso: WEIGHTS.efetividade,
    valor: (s) => s.dimEfetividade,
    bruto: INDICADOR_BRUTO.efetividade,
    indicador: (s) => s.tramitacao ? ({
      rotulo: 'Avanço legislativo ponderado',
      valor: Math.round(s.tramitacao.proporcao * 1000) / 10,
      unidade: '% do máximo',
      detalhe: `${s.tramitacao.normativas} proposições normativas; ${s.tramitacao.porEtapa.norma} transformadas em norma; corte ${s.tramitacao.dataCorte}`,
    }) : ({
      rotulo: 'Proposições aprovadas',
      valor: s.autoriasAprovadas,
      unidade: `de ${s.autoriasTotal}`,
      detalhe:
        s.autoriasTotal > 0
          ? `${((s.autoriasAprovadas / s.autoriasTotal) * 100).toFixed(1).replace('.', ',')}% das próprias proposições`
          : 'sem proposições de autoria no período',
    }),
  },
  {
    id: 'participacao',
    eixo: 'tematico',
    titulo: 'Participação',
    descricao:
      'Comparecimento às votações: 60% plenário e 40% comissões.',
    criterio: 'dimParticipacao',
    peso: WEIGHTS.participacao,
    valor: (s) => s.dimParticipacao,
    bruto: INDICADOR_BRUTO.participacao,
    indicador: (s) => ({
      rotulo: 'Presença em plenário',
      valor: s.votacoesTotal > 0
        ? Math.round((s.votacaoPresentes / s.votacoesTotal) * 1000) / 10
        : 0,
      unidade: '%',
      detalhe:
        `${s.votacaoPresentes} de ${s.votacoesTotal} votações em plenário` +
        ((s.votacoesComissaoTotal ?? 0) > 0
          ? ` · ${s.votacoesComissaoPresentes} de ${s.votacoesComissaoTotal} em comissões`
          : ''),
    }),
  },
  {
    id: 'fiscalizacao',
    eixo: 'tematico',
    titulo: 'Fiscalização',
    descricao:
      'Relatorias assumidas por mês de exercício, descontado o peso dos cargos de liderança.',
    criterio: 'dimFiscalizacao',
    peso: WEIGHTS.fiscalizacao,
    valor: (s) => s.dimFiscalizacao,
    bruto: INDICADOR_BRUTO.fiscalizacao,
    indicador: (s) => ({
      rotulo: 'Relatorias',
      valor: s.relatoriasTotal,
      unidade: s.relatoriasTotal === 1 ? 'relatoria' : 'relatorias',
      detalhe:
        emMeses(s) +
        ((s.cargosLideranca ?? 0) > 0
          ? ` · taxa ajustada por cargos de liderança`
          : ''),
    }),
  },
  {
    id: 'ceap',
    eixo: 'tematico',
    titulo: 'Eficiência da cota (CEAP)',
    descricao:
      'Menor gasto da cota parlamentar por mês, com penalidade sobre a fatia gasta em divulgação.',
    criterio: 'dimCeap',
    peso: WEIGHTS.ceap,
    valor: (s) => s.dimCeap,
    bruto: INDICADOR_BRUTO.ceap,
    indicador: (s) => ({
      rotulo: 'Cota parlamentar',
      valor: Math.round(s.ceapTotalAno / Math.max(s.mesesAtivos ?? 0, 1)),
      unidade: 'R$/mês',
      detalhe:
        s.ceapTotalAno === 0
          ? 'nenhuma despesa de cota registrada na fonte oficial no período'
          : `R$ ${Math.round(s.ceapTotalAno).toLocaleString('pt-BR')} no total` +
            ` · ${(s.pctDivulgacao ?? 0).toFixed(1).replace('.', ',')}% em divulgação`,
    }),
  },
  {
    id: 'transparencia',
    eixo: 'tematico',
    titulo: 'Transparência e debate',
    descricao:
      'Discursos e apartes em plenário por mês de exercício: atividade pública registrada.',
    criterio: 'dimTransparencia',
    peso: WEIGHTS.transparencia,
    valor: (s) => s.dimTransparencia,
    bruto: INDICADOR_BRUTO.transparencia,
    indicador: (s) => ({
      rotulo: 'Discursos e apartes',
      valor: s.discursosTotal + s.apartesTotal,
      unidade: 'registros',
      detalhe: `${s.discursosTotal} discursos e ${s.apartesTotal} apartes, ${emMeses(s)}`,
    }),
  },
]

function categoriasRegionais(): CategoriaDef[] {
  return (Object.keys(REGIOES) as RegiaoId[]).map((id) => ({
    id: `regional_${id.toLowerCase()}`,
    eixo: 'regional' as EixoId,
    titulo: `Destaque ${REGIOES[id].nome}`,
    descricao: `Maior IDS entre os concorrentes das UFs do ${REGIOES[id].nome}.`,
    criterio: 'idsTotal',
    regiao: id,
    valor: (s: IdsScoreComNota) => s.idsTotal,
    bruto: (s: IdsScoreComNota) => s.idsTotalBruto ?? s.idsTotal,
    indicador: indicadorIds,
  }))
}

/**
 * Uma categoria por UF, na ordem das regiões. Mesma régua nacional dos
 * regionais: a nota não é renormalizada dentro do estado.
 */
function categoriasEstaduais(): CategoriaDef[] {
  return Object.values(REGIOES).flatMap((r) =>
    r.ufs.map((uf) => ({
      id: `estadual_${uf.toLowerCase()}`,
      eixo: 'estadual' as EixoId,
      titulo: `Destaque ${NOMES_UF[uf]}`,
      descricao: `Maior IDS entre os concorrentes de ${NOMES_UF[uf]} (${uf}).`,
      criterio: 'idsTotal',
      uf,
      valor: (s: IdsScoreComNota) => s.idsTotal,
      bruto: (s: IdsScoreComNota) => s.idsTotalBruto ?? s.idsTotal,
      indicador: indicadorIds,
    })),
  )
}

/** `recorte` completa a frase: "da 57ª Legislatura", "do ano legislativo de 2025". */
function grandePremio(recorte: string): CategoriaDef {
  return {
    id: 'grande_premio',
    eixo: 'grande_premio',
    titulo: 'Grande Prêmio',
    descricao: `Maior Índice de Desempenho Senatorial entre todos os concorrentes ${recorte}.`,
    criterio: 'idsTotal',
    valor: (s) => s.idsTotal,
    bruto: (s) => s.idsTotalBruto ?? s.idsTotal,
    indicador: indicadorIds,
  }
}

/**
 * Evidência bruta por trás da nota normalizada de uma categoria.
 *
 * A nota é um percentil de z-score: informativa para ordenar, opaca para
 * auditar. Quem lê a página precisa ver o número contado — "150 relatorias em
 * 40 meses" — e não só "99".
 */
export interface IndicadorBruto {
  rotulo: string
  valor: number
  /** Unidade já formatada, ex.: "relatorias" ou "R$/mês". */
  unidade: string
  /** Frase de apoio, ex.: "em 40 meses de exercício". */
  detalhe: string
  /**
   * Decomposição da nota, quando a métrica é o IDS.
   *
   * Para Grande Prêmio, regionais e estaduais o "indicador bruto" seria a própria nota —
   * repetir o número não informa nada. O que abre a caixa-preta ali é mostrar
   * quais dimensões produziram o total.
   */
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
  /** Dado contado que sustenta a posição nesta categoria. */
  indicador: IndicadorBruto
}

export interface CategoriaApurada {
  id: string
  eixo: EixoId
  titulo: string
  descricao: string
  criterio: string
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

export interface Premiacao {
  metodologiaVersao?: string
  edicao: string
  legislatura: number
  /** Edições anuais: ano legislativo apurado. Ausente na edição da legislatura. */
  ano?: number
  /** false = apuração ainda lendo o snapshot mais recente, sujeita a mudar. */
  congelado: boolean
  snapshot: string
  apuradoEm: string
  coorte: {
    /** Total de senadores no snapshot. */
    avaliados: number
    /** Na coorte pontuada do IDS (≥ MESES_MIN_PREMIO meses). */
    elegiveis: number
    /** Efetivamente na disputa (≥ MESES_MIN_VITORIA meses). */
    concorrentes: number
    mesesMinimos: number
    mesesMinimosVitoria: number
  }
  categorias: CategoriaApurada[]
}

/**
 * Ordena pela métrica da categoria, com desempate determinístico.
 *
 * Ordem: métrica → indicador bruto da DIMENSÃO → IDS total → meses → nome.
 *
 * O indicador da própria categoria vem antes do IDS geral de propósito. As
 * notas são percentis arredondados e saturam no topo: em Transparência dois
 * senadores empatavam em 100 com 56,4 e 21,6 registros por mês. Desempatar
 * pelo IDS geral entregaria a categoria a quem é mais completo no conjunto,
 * não a quem fez mais daquilo que a categoria mede — e a categoria é sobre
 * essa dimensão, não sobre o conjunto.
 */
function ordenar(cat: CategoriaDef, scores: IdsScoreComNota[]): IdsScoreComNota[] {
  return [...scores].sort(
    (a, b) =>
      cat.valor(b) - cat.valor(a) ||
      cat.bruto(b) - cat.bruto(a) ||
      b.idsTotal - a.idsTotal ||
      (b.mesesAtivos ?? 0) - (a.mesesAtivos ?? 0) ||
      a.nome.localeCompare(b.nome, 'pt-BR'),
  )
}

function toPremiado(s: IdsScoreComNota, cat: CategoriaDef, posicao: number): Premiado {
  return {
    posicao,
    senadorCod: s.senadorCod,
    nome: s.nome,
    partido: s.partido,
    uf: s.uf,
    regiao: regiaoDaUf(s.uf),
    fotoUrl: s.fotoUrl,
    idsTotal: s.idsTotal,
    valor: cat.valor(s),
    mesesAtivos: s.mesesAtivos ?? 0,
    emExercicio: s.emExercicio !== false,
    dataFimExercicio: s.dataFimExercicio,
    indicador: cat.indicador(s),
  }
}

function apurarCategoria(
  cat: CategoriaDef,
  elegiveis: IdsScoreComNota[],
): CategoriaApurada | null {
  const universo = cat.uf
    ? elegiveis.filter((s) => s.uf.toUpperCase() === cat.uf)
    : cat.regiao
      ? elegiveis.filter((s) => regiaoDaUf(s.uf) === cat.regiao)
      : elegiveis
  if (universo.length === 0) return null

  const ordenado = ordenar(cat, universo)
  const podio = ordenado.slice(0, 3).map((s, i) => toPremiado(s, cat, i + 1))

  return {
    id: cat.id,
    eixo: cat.eixo,
    titulo: cat.titulo,
    descricao: cat.descricao,
    criterio: cat.criterio,
    peso: cat.peso,
    regiao: cat.regiao ?? (cat.uf ? regiaoDaUf(cat.uf) : undefined),
    uf: cat.uf,
    ufs: cat.regiao ? REGIOES[cat.regiao].ufs : cat.uf ? [cat.uf] : undefined,
    elegiveis: universo.length,
    vencedor: podio[0],
    podio,
    houveDesempate:
      ordenado.length > 1 && cat.valor(ordenado[0]) === cat.valor(ordenado[1]),
  }
}

/** Lê o snapshot fixado para a premiação, ou null se ainda não há um. */
export async function getSnapshotFixado(env: Env, legislatura: number): Promise<string | null> {
  try {
    const row = await env.SENADO_DB.prepare(
      `SELECT valor FROM premiacao_config WHERE chave = ?`,
    )
      .bind(chaveSnapshot(legislatura))
      .first<{ valor: string }>()
    return row?.valor ?? null
  } catch {
    // Tabela ainda não migrada — trata como "não fixado".
    return null
  }
}

/** Fixa o snapshot da premiação. `null` desfaz o congelamento. */
export async function setSnapshotFixado(
  env: Env,
  computedAt: string | null,
  legislatura: number,
): Promise<void> {
  if (computedAt === null) {
    await env.SENADO_DB.prepare(
      `DELETE FROM premiacao_config WHERE chave = ?`,
    )
      .bind(chaveSnapshot(legislatura))
      .run()
    return
  }
  await env.SENADO_DB.prepare(
    `INSERT INTO premiacao_config (chave, valor, atualizado_em)
     VALUES (?, ?, ?)
     ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor,
                                      atualizado_em = excluded.atualizado_em`,
  )
    .bind(chaveSnapshot(legislatura), computedAt, agora(env).toISOString())
    .run()
}

export class PremiacaoIndisponivel extends Error {
  constructor(
    readonly motivo: 'sem_snapshot' | 'snapshot_incompleto' | 'snapshot_sem_nota' | 'sem_elegiveis' | 'metodologias_incompativeis',
    readonly detalhe: string,
  ) {
    super(detalhe)
    this.name = 'PremiacaoIndisponivel'
  }
}

/**
 * Réguas de tempo de uma edição.
 *
 * Na legislatura: coorte pontuada com 12+ meses e disputa com 24+ (metade dos
 * 48 meses). Num ano legislativo os meses contáveis vão até 11, então as duas
 * réguas caem para 6 — também a metade do período —, e o piso de linhas vira
 * 81, o número de cadeiras: todo ano tem ao menos 81 senadores em exercício.
 */
export interface Regua {
  mesesMinReferencia: number
  mesesMinVitoria: number
  minLinhas: number
}

export const REGUA_LEGISLATURA: Regua = {
  mesesMinReferencia: MESES_MIN_PREMIO,
  mesesMinVitoria: MESES_MIN_VITORIA,
  minLinhas: MIN_LINHAS_SNAPSHOT,
}

/** Régua da edição de uma legislatura: o piso de linhas é o da legislatura (a 57ª mantém 100). */
export function reguaLegislatura(legislatura: number): Regua {
  return legislatura === 57
    ? REGUA_LEGISLATURA
    : { ...REGUA_LEGISLATURA, minLinhas: pisoLinhasSnapshot(legislatura) }
}

/** Dia (AAAA-MM-DD) em que os primeiros senadores da legislatura chegam a `MESES_MIN_VITORIA` meses e o prêmio passa a ter concorrentes. */
export function concorrentesAPartirDe(leg: Legislatura): string {
  const base = Number(leg.inicio.slice(0, 4)) * 12 + Number(leg.inicio.slice(5, 7)) - 1 + MESES_MIN_VITORIA
  return `${Math.floor(base / 12)}-${String((base % 12) + 1).padStart(2, '0')}-${leg.inicio.slice(8, 10)}`
}

/** Completa a descrição do Grande Prêmio: "da 58ª Legislatura". */
export const recorteDaLegislatura = (legislatura: number): string => `da ${legislatura}ª Legislatura`

export const REGUA_ANO: Regua = {
  mesesMinReferencia: 6,
  mesesMinVitoria: 6,
  minLinhas: 81,
}

export interface ContextoApuracao {
  edicao: string
  legislatura: number
  ano?: number
  /** Completa a descrição do Grande Prêmio: "da 57ª Legislatura". */
  recorte: string
  /** Identifica a fonte dos scores: `computed_at` do snapshot ou do cálculo. */
  snapshot: string
  congelado: boolean
  regua: Regua
  /** Instante da apuração (ISO). Sem ele vale o relógio do sistema; o serviço passa o do `env`. */
  apuradoEm?: string
}

/**
 * Apura as 39 categorias sobre um conjunto de scores já calculado.
 *
 * Pura: não lê banco nem relógio além do `apuradoEm`. É o que a edição da
 * legislatura e as edições anuais têm em comum; muda só de onde vêm os scores.
 */
export function apurarScores(
  scoresDoSnapshot: IdsScore[],
  ctx: ContextoApuracao,
): Premiacao {
  // Ranking de fase de registros não tem nota: não há o que apurar.
  if (!scoresDoSnapshot.every(temNota)) {
    throw new PremiacaoIndisponivel('snapshot_sem_nota', `${ctx.snapshot} não publica nota (legislatura em fase de registros)`)
  }
  const scores: IdsScoreComNota[] = scoresDoSnapshot
  if (scores.length < ctx.regua.minLinhas) {
    throw new PremiacaoIndisponivel(
      'snapshot_incompleto',
      `${ctx.snapshot} tem ${scores.length} linhas, ` +
        `abaixo do mínimo de ${ctx.regua.minLinhas}`,
    )
  }

  const versoes = new Set(scores.map((s) => s.metodologiaVersao ?? 'v4'))
  if (versoes.size !== 1) throw new PremiacaoIndisponivel('metodologias_incompativeis', 'a apuração mistura versões do IDS')
  const metodologiaVersao = scores[0].metodologiaVersao ?? 'v4'
  const elegiveis = scores.filter((s) => s.elegivelPremio !== false)
  // Régua da vitória: concorre quem exerceu ao menos metade do período.
  const concorrentes = scores.filter((s) => concorreAoPremio(s, ctx.regua.mesesMinVitoria))
  if (concorrentes.length === 0) {
    throw new PremiacaoIndisponivel(
      'sem_elegiveis',
      `${ctx.snapshot} não tem ninguém com ` +
        `${ctx.regua.mesesMinVitoria}+ meses de exercício`,
    )
  }

  const defs = [
    grandePremio(ctx.recorte),
    ...categoriasRegionais(),
    ...categoriasEstaduais(),
    ...TEMATICAS.map((cat) => cat.id === 'efetividade' && metodologiaVersao !== 'v5'
      ? { ...cat, descricao: 'Proporção das proposições próprias que avançaram, ponderada por status e tipo.' }
      : cat),
  ]
  const categorias = defs
    .map((cat) => apurarCategoria(cat, concorrentes))
    .filter((c): c is CategoriaApurada => c !== null)

  return {
    metodologiaVersao,
    edicao: ctx.edicao,
    legislatura: ctx.legislatura,
    ano: ctx.ano,
    congelado: ctx.congelado,
    snapshot: ctx.snapshot,
    apuradoEm: ctx.apuradoEm ?? new Date().toISOString(),
    coorte: {
      avaliados: scores.length,
      elegiveis: elegiveis.length,
      concorrentes: concorrentes.length,
      mesesMinimos: ctx.regua.mesesMinReferencia,
      mesesMinimosVitoria: ctx.regua.mesesMinVitoria,
    },
    categorias,
  }
}

/**
 * Apura os 39 prêmios da edição da legislatura informada.
 *
 * A legislatura vem sempre de quem chama: nada aqui depende do relógio. Usa o
 * snapshot fixado dela quando existe; senão o mais recente, marcando
 * `congelado: false` para a página deixar claro que o resultado pode mudar.
 */
export async function apurarPremiacao(env: Env, legislatura: number): Promise<Premiacao> {
  const fixado = await getSnapshotFixado(env, legislatura)
  const snap = await getRankingSnapshot(env, fixado ?? undefined, legislatura)

  if (!snap) {
    throw new PremiacaoIndisponivel(
      'sem_snapshot',
      fixado
        ? `snapshot fixado ${fixado} não existe em ranking_snapshots`
        : `nenhum snapshot de ranking da ${legislatura}ª Legislatura`,
    )
  }

  return apurarScores(snap.scores, {
    edicao: idEdicao(legislaturaDe(legislatura)),
    legislatura,
    recorte: recorteDaLegislatura(legislatura),
    snapshot: snap.computedAt,
    congelado: fixado !== null,
    regua: reguaLegislatura(legislatura),
    apuradoEm: agora(env).toISOString(),
  })
}
