export const REGIOES = [
  { id: 'N', nome: 'Norte', ufs: ['AC', 'AM', 'AP', 'PA', 'RO', 'RR', 'TO'] },
  { id: 'NE', nome: 'Nordeste', ufs: ['AL', 'BA', 'CE', 'MA', 'PB', 'PE', 'PI', 'RN', 'SE'] },
  { id: 'CO', nome: 'Centro-Oeste', ufs: ['DF', 'GO', 'MS', 'MT'] },
  { id: 'SE', nome: 'Sudeste', ufs: ['ES', 'MG', 'RJ', 'SP'] },
  { id: 'S', nome: 'Sul', ufs: ['PR', 'RS', 'SC'] },
] as const

export const NOME_UF: Record<string, string> = {
  AC: 'Acre', AL: 'Alagoas', AM: 'Amazonas', AP: 'Amapá', BA: 'Bahia', CE: 'Ceará', DF: 'Distrito Federal',
  ES: 'Espírito Santo', GO: 'Goiás', MA: 'Maranhão', MG: 'Minas Gerais', MS: 'Mato Grosso do Sul',
  MT: 'Mato Grosso', PA: 'Pará', PB: 'Paraíba', PE: 'Pernambuco', PI: 'Piauí', PR: 'Paraná',
  RJ: 'Rio de Janeiro', RN: 'Rio Grande do Norte', RO: 'Rondônia', RR: 'Roraima', RS: 'Rio Grande do Sul',
  SC: 'Santa Catarina', SE: 'Sergipe', SP: 'São Paulo', TO: 'Tocantins',
}

const DA = new Set(['BA', 'PB'])
const DE = new Set(['AL', 'GO', 'MG', 'MT', 'MS', 'PE', 'RO', 'RR', 'SC', 'SE', 'SP'])

/** "do Paraná", "da Bahia", "de São Paulo": o nome do estado com a preposição certa. */
export function deUf(uf: string): string {
  const nome = NOME_UF[uf]
  if (!nome) return `de ${uf}`
  return `${DA.has(uf) ? 'da' : DE.has(uf) ? 'de' : 'do'} ${nome}`
}
