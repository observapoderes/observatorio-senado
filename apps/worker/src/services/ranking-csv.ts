import type { ScorePublico } from './posicao'
import { MESES_PREMIO, MESES_SEM_NOTA, legislatura as legislaturaDe } from './legislatura'
import type { FaseLegislatura } from './legislatura'

export interface ColunaCsv {
  chave: string
  descricao: string
  valor: (s: ScorePublico, ctx: ContextoCsv) => string | number | boolean | null | undefined
}

export interface ContextoCsv {
  computedAt: string | null
  metodologiaVersao: string | null
}

/** Legislatura e fase do arquivo; o texto das descrições deriva daqui. */
export interface DescricaoCsv {
  legislatura: number
  fase: FaseLegislatura
  /** Meses de exercício que dão posição (régua vigente); nulo na fase de registros. */
  mesesMinPosicao: number | null
}

const POR_PADRAO: DescricaoCsv = { legislatura: 57, fase: 'plena', mesesMinPosicao: MESES_PREMIO }

/** Descrições que mudam com a legislatura e a régua; as demais são fixas. */
function descricaoDe(chave: string, fixa: string, d: DescricaoCsv): string {
  const rotulo = legislaturaDe(d.legislatura).rotulo
  switch (chave) {
    case 'posicao':
      if (d.mesesMinPosicao === null) return `Posição entre os senadores; vazia nos primeiros ${MESES_SEM_NOTA} meses da ${rotulo}, enquanto não há nota.`
      return d.mesesMinPosicao >= MESES_PREMIO
        ? fixa
        : `Posição entre os senadores com ao menos ${d.mesesMinPosicao} meses de exercício na ${rotulo}; vazio para os demais.`
    case 'ids':
      return d.fase === 'registros' ? `Nota do IDS, de 0 a 100; vazia nos primeiros ${MESES_SEM_NOTA} meses da ${rotulo}.` : fixa
    case 'meses_exercicio':
      return `Meses de exercício na ${rotulo}.`
    default:
      return fixa
  }
}

const sn = (v: boolean | undefined) => (v ? 'sim' : 'nao')

/** Colunas do CSV do ranking, na ordem do arquivo. A página /dados/ lê esta lista (chave e descrição). */
export const COLUNAS: ColunaCsv[] = [
  { chave: 'posicao', descricao: 'Posição entre os senadores que concorrem ao prêmio; vazio para quem não concorre.', valor: (s) => s.posicao },
  { chave: 'nome', descricao: 'Nome parlamentar.', valor: (s) => s.nome },
  { chave: 'partido', descricao: 'Sigla do partido.', valor: (s) => s.partido },
  { chave: 'uf', descricao: 'Estado que o senador representa.', valor: (s) => s.uf },
  { chave: 'codigo', descricao: 'Código do senador no Senado Federal.', valor: (s) => s.senadorCod },
  { chave: 'ids', descricao: 'Nota do IDS, de 0 a 100.', valor: (s) => s.idsTotal },
  { chave: 'ids_produtividade', descricao: 'Dimensão Produtividade, de 0 a 100.', valor: (s) => s.dimProdutividade },
  { chave: 'ids_efetividade', descricao: 'Dimensão Efetividade, de 0 a 100.', valor: (s) => s.dimEfetividade },
  { chave: 'ids_participacao', descricao: 'Dimensão Participação, de 0 a 100.', valor: (s) => s.dimParticipacao },
  { chave: 'ids_fiscalizacao', descricao: 'Dimensão Fiscalização, de 0 a 100.', valor: (s) => s.dimFiscalizacao },
  { chave: 'ids_ceap', descricao: 'Dimensão Eficiência da cota (CEAP), de 0 a 100.', valor: (s) => s.dimCeap },
  { chave: 'ids_transparencia', descricao: 'Dimensão Transparência, de 0 a 100.', valor: (s) => s.dimTransparencia },
  { chave: 'concorre_premio', descricao: `sim se concorre ao prêmio da legislatura (${MESES_PREMIO} meses de exercício até a data oficial do prêmio).`, valor: (s) => sn(s.concorrePremio) },
  { chave: 'em_exercicio', descricao: 'sim se ainda exerce o mandato.', valor: (s) => sn(s.emExercicio) },
  { chave: 'data_fim_exercicio', descricao: 'Data em que deixou o exercício (AAAA-MM-DD); vazio para quem segue no cargo.', valor: (s) => s.dataFimExercicio },
  { chave: 'meses_exercicio', descricao: 'Meses de exercício na 57ª Legislatura.', valor: (s) => s.mesesAtivos },
  { chave: 'meses_ate_premio', descricao: 'Meses de exercício até a data oficial do prêmio; é o número que decide quem concorre.', valor: (s) => s.mesesPremio ?? s.mesesAtivos },
  { chave: 'eleito_em', descricao: 'Ano da eleição da cadeira (2018 ou 2022); vazio se a fonte não informou.', valor: (s) => s.eleitoEm },
  { chave: 'autorias', descricao: 'Proposições de autoria.', valor: (s) => s.autoriasTotal },
  { chave: 'autorias_aprovadas', descricao: 'Proposições de autoria aprovadas.', valor: (s) => s.autoriasAprovadas },
  { chave: 'votacoes_presentes', descricao: 'Votações nominais do plenário em que estava presente, com ou sem voto.', valor: (s) => s.votacaoPresentes },
  { chave: 'votacoes_total', descricao: 'Votações nominais no período.', valor: (s) => s.votacoesTotal },
  { chave: 'relatorias', descricao: 'Relatorias exercidas.', valor: (s) => s.relatoriasTotal },
  { chave: 'discursos', descricao: 'Discursos em Plenário.', valor: (s) => s.discursosTotal },
  { chave: 'apartes', descricao: 'Apartes em Plenário.', valor: (s) => s.apartesTotal },
  { chave: 'cota_total_reais', descricao: 'Gasto da cota parlamentar (CEAP) acumulado na legislatura, em reais.', valor: (s) => s.ceapTotalAno },
  { chave: 'cota_divulgacao_pct', descricao: 'Parte do gasto da cota com divulgação da atividade parlamentar, em %.', valor: (s) => s.pctDivulgacao },
  { chave: 'data_ranking', descricao: 'Data e hora (UTC) em que o ranking foi calculado.', valor: (_s, ctx) => ctx.computedAt },
  { chave: 'metodologia', descricao: 'Versão da metodologia do IDS.', valor: (_s, ctx) => ctx.metodologiaVersao },
]

/** Lista de colunas com descrição curta, para o dicionário da página /dados/. */
export const COLUNAS_CSV: { chave: string; descricao: string }[] = COLUNAS.map(({ chave, descricao }) => ({ chave, descricao }))

/** Dicionário das colunas para a legislatura e a régua do pedido (a 57ª de hoje dá o mesmo texto de `COLUNAS_CSV`). */
export function colunasCsv(d: DescricaoCsv = POR_PADRAO): { chave: string; descricao: string }[] {
  return COLUNAS.map(({ chave, descricao }) => ({ chave, descricao: descricaoDe(chave, descricao, d) }))
}

/** Texto que a planilha tomaria por fórmula ganha um apóstrofo na frente. */
export function protegerFormula(t: string): string {
  return /^[=+\-@\t\r]/.test(t) ? `'${t}` : t
}

function celula(v: string | number | boolean | null | undefined): string {
  if (v === null || v === undefined) return ''
  let t: string
  if (typeof v === 'number') t = Number.isFinite(v) ? String(Math.round(v * 1e4) / 1e4).replace('.', ',') : ''
  else t = protegerFormula(String(v))
  return /[;"\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t
}

/** CSV em UTF-8 com BOM, separador `;` e vírgula decimal, para abrir direto no Excel em português. */
export function montarCsv(scores: ScorePublico[], ctx: ContextoCsv): string {
  const linhas = [COLUNAS.map((c) => c.chave).join(';')]
  for (const s of scores) linhas.push(COLUNAS.map((c) => celula(c.valor(s, ctx))).join(';'))
  return '\uFEFF' + linhas.join('\r\n') + '\r\n'
}
