/**
 * Dicionário das colunas de /api/ranking.csv, na ordem do arquivo.
 * Espelha `colunasCsv` em apps/worker/src/services/ranking-csv.ts; dados.test.ts compara as duas listas
 * para a 57ª plena, a 58ª em registros e a 58ª parcial. Use `colunasDados` para a legislatura e a fase em vigor.
 */
export type TipoColuna = 'número' | 'texto' | 'sim ou nao' | 'data' | 'data e hora'

export interface ColunaDados {
  chave: string
  tipo: TipoColuna
  descricao: string
}

const COLUNAS_BASE: ColunaDados[] = [
  { chave: 'posicao', tipo: 'número', descricao: 'Posição entre os senadores que concorrem ao prêmio; vazio para quem não concorre.' },
  { chave: 'nome', tipo: 'texto', descricao: 'Nome parlamentar.' },
  { chave: 'partido', tipo: 'texto', descricao: 'Sigla do partido.' },
  { chave: 'uf', tipo: 'texto', descricao: 'Estado que o senador representa.' },
  { chave: 'codigo', tipo: 'número', descricao: 'Código do senador no Senado Federal.' },
  { chave: 'ids', tipo: 'número', descricao: 'Nota do IDS, de 0 a 100.' },
  { chave: 'ids_produtividade', tipo: 'número', descricao: 'Dimensão Produtividade, de 0 a 100.' },
  { chave: 'ids_efetividade', tipo: 'número', descricao: 'Dimensão Efetividade, de 0 a 100.' },
  { chave: 'ids_participacao', tipo: 'número', descricao: 'Dimensão Participação, de 0 a 100.' },
  { chave: 'ids_fiscalizacao', tipo: 'número', descricao: 'Dimensão Fiscalização, de 0 a 100.' },
  { chave: 'ids_ceap', tipo: 'número', descricao: 'Dimensão Eficiência da cota (CEAP), de 0 a 100.' },
  { chave: 'ids_transparencia', tipo: 'número', descricao: 'Dimensão Transparência, de 0 a 100.' },
  { chave: 'concorre_premio', tipo: 'sim ou nao', descricao: 'sim se concorre ao prêmio da legislatura (24 meses de exercício até a data oficial do prêmio).' },
  { chave: 'em_exercicio', tipo: 'sim ou nao', descricao: 'sim se ainda exerce o mandato.' },
  { chave: 'data_fim_exercicio', tipo: 'data', descricao: 'Data em que deixou o exercício (AAAA-MM-DD); vazio para quem segue no cargo.' },
  { chave: 'meses_exercicio', tipo: 'número', descricao: 'Meses de exercício na 57ª Legislatura.' },
  { chave: 'meses_ate_premio', tipo: 'número', descricao: 'Meses de exercício até a data oficial do prêmio; é o número que decide quem concorre.' },
  { chave: 'eleito_em', tipo: 'número', descricao: 'Ano da eleição da cadeira (2018 ou 2022); vazio se a fonte não informou.' },
  { chave: 'autorias', tipo: 'número', descricao: 'Proposições de autoria.' },
  { chave: 'autorias_aprovadas', tipo: 'número', descricao: 'Proposições de autoria aprovadas.' },
  { chave: 'votacoes_presentes', tipo: 'número', descricao: 'Votações nominais do plenário em que estava presente, com ou sem voto.' },
  { chave: 'votacoes_total', tipo: 'número', descricao: 'Votações nominais no período.' },
  { chave: 'relatorias', tipo: 'número', descricao: 'Relatorias exercidas.' },
  { chave: 'discursos', tipo: 'número', descricao: 'Discursos em Plenário.' },
  { chave: 'apartes', tipo: 'número', descricao: 'Apartes em Plenário.' },
  { chave: 'cota_total_reais', tipo: 'número', descricao: 'Gasto da cota parlamentar (CEAP) acumulado na legislatura, em reais.' },
  { chave: 'cota_divulgacao_pct', tipo: 'número', descricao: 'Parte do gasto da cota com divulgação da atividade parlamentar, em %.' },
  { chave: 'data_ranking', tipo: 'data e hora', descricao: 'Data e hora (UTC) em que o ranking foi calculado.' },
  { chave: 'metodologia', tipo: 'texto', descricao: 'Versão da metodologia do IDS.' },
]

/** Meses sem nota no começo de uma legislatura (fase de registros). */
const MESES_SEM_NOTA = 6

/** Legislatura e fase a que a planilha se refere; as descrições que dependem delas derivam daqui. */
export interface ContextoDados {
  legislatura: number
  fase: 'registros' | 'parcial' | 'plena'
  /** Meses de exercício que dão posição (régua vigente); nulo na fase de registros. */
  mesesMinPosicao: number | null
  mesesMinPremio: number
}

function descricaoDe(c: ColunaDados, d: ContextoDados): string {
  const rotulo = `${d.legislatura}ª Legislatura`
  switch (c.chave) {
    case 'posicao':
      if (d.mesesMinPosicao === null) return `Posição entre os senadores; vazia nos primeiros ${MESES_SEM_NOTA} meses da ${rotulo}, enquanto não há nota.`
      return d.mesesMinPosicao >= d.mesesMinPremio
        ? c.descricao
        : `Posição entre os senadores com ao menos ${d.mesesMinPosicao} meses de exercício na ${rotulo}; vazio para os demais.`
    case 'ids':
      return d.fase === 'registros' ? `Nota do IDS, de 0 a 100; vazia nos primeiros ${MESES_SEM_NOTA} meses da ${rotulo}.` : c.descricao
    case 'concorre_premio':
      return `sim se concorre ao prêmio da legislatura (${d.mesesMinPremio} meses de exercício até a data oficial do prêmio).`
    case 'meses_exercicio':
      return `Meses de exercício na ${rotulo}.`
    default:
      return c.descricao
  }
}

/** O dicionário da planilha para a legislatura e a fase em vigor. */
export const colunasDados = (d: ContextoDados): ColunaDados[] => COLUNAS_BASE.map((c) => ({ ...c, descricao: descricaoDe(c, d) }))

/** A 57ª em fase plena, como a planilha era antes da troca de legislatura. */
export const COLUNAS_DADOS: ColunaDados[] = colunasDados({ legislatura: 57, fase: 'plena', mesesMinPosicao: 24, mesesMinPremio: 24 })
