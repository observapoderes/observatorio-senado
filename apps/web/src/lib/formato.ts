// Datas, notas e valores em português. Toda tela usa estas funções.

const partes = (iso: string) => /^(\d{4})-(\d{2})-(\d{2})/.exec(iso)

/** "2023-02-01" vira "01/02/2023". Lê a data por partes: `new Date` a recuaria um dia no fuso de Brasília. */
export function dataCurta(iso?: string | null): string {
  if (!iso) return ''
  const p = partes(iso)
  return p ? `${p[3]}/${p[2]}/${p[1]}` : iso
}

const emBrasilia = (iso: string, opcoes: Intl.DateTimeFormatOptions): string => {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', ...opcoes }).format(d)
}

/** Instante completo (com hora e fuso) como data de Brasília: "22/12/2026". */
export const dataDoInstante = (iso?: string | null): string =>
  iso ? emBrasilia(iso, { day: '2-digit', month: '2-digit', year: 'numeric' }) : ''

/** Dias inteiros entre um instante e agora. */
export const diasDesde = (iso: string, agora = Date.now()): number => Math.floor((agora - Date.parse(iso)) / 86_400_000)

/** Traço no lugar de uma nota que não existe (a API manda nulo na fase de registros). */
export const SEM_NOTA = '–'

/** Nota do IDS ou de uma dimensão: "77,4". Sem nota (nulo), um traço. */
export const nota = (v: number | null | undefined, casas = 1): string =>
  typeof v === 'number' && Number.isFinite(v) ? v.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas }) : SEM_NOTA

export const inteiro = (v: number): string => Math.round(v).toLocaleString('pt-BR')

/** "R$ 1.221.923" */
export const reais = (v: number, casas = 0): string =>
  v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: casas, maximumFractionDigits: casas }).replace(/\u00a0/g, ' ')

/** Texto sem acento e em minúsculas, para busca. */
export const semAcento = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
