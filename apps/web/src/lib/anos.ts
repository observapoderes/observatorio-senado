// Anos da legislatura corrente: vêm de /api/legislatura (hook `useLegislatura`), não de constantes.
const anoEmBrasilia = (hoje: Date): number =>
  Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', year: 'numeric' }).format(hoje))

/** Opções de ano, da mais recente para a mais antiga. */
export function anosDaLegislatura(anos: number[], hoje = new Date()): number[] {
  const primeiro = anos[0]
  const ultimo = anos[anos.length - 1]
  const fim = Math.min(Math.max(anoEmBrasilia(hoje), primeiro), ultimo)
  return Array.from({ length: fim - primeiro + 1 }, (_, i) => fim - i)
}

/** Ano em que as abas abrem. Janeiro do último ano é recesso: abre no penúltimo, o último com atividade. */
export const anoInicial = (anos: number[], hoje = new Date()): number =>
  Math.min(anosDaLegislatura(anos, hoje)[0], anos[anos.length - 1] - 1)
