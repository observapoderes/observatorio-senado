import { faixa } from '@/lib/faixas'
import { nota as formatarNota } from '@/lib/formato'

const COR_FAIXA = { 1: 'var(--ids-1)', 2: 'var(--ids-2)', 3: 'var(--ids-3)', 4: 'var(--ids-4)', 5: 'var(--ids-5)' } as const

/** Cor da faixa da nota (um tom de azul, do claro ao escuro). Nunca use para texto. */
export const corDaFaixa = (valor: number | null | undefined) => (typeof valor === 'number' ? COR_FAIXA[faixa(valor).passo] : 'transparent')

/** Nota de 0 a 100: número em tinta e barra na cor da faixa. A faixa mais clara nunca aparece sem o número. */
export function BarraNota({ nota, rotulo, casas = 1, className = '' }: { nota: number | null | undefined; rotulo?: string; casas?: number; className?: string }) {
  if (typeof nota !== 'number' || !Number.isFinite(nota)) {
    // Sem nota (nulo): traço, sem barra e sem faixa. Nunca zero.
    return (
      <div className={`flex items-center gap-3 ${className}`}>
        <span className="num w-full text-right text-[14px] text-tinta-2" aria-label={`${rotulo ? rotulo + ': ' : ''}sem nota`}>{formatarNota(null)}</span>
      </div>
    )
  }
  const f = faixa(nota)
  const pct = Math.max(0, Math.min(100, nota))
  return (
    <div className={`flex items-center gap-3 ${className}`} title={f.nome}>
      <div className="trilho min-w-[64px] flex-1" role="img" aria-label={`${rotulo ? rotulo + ': ' : ''}${formatarNota(nota, casas)} de 100, ${f.nome.toLowerCase()}`}>
        <span style={{ width: `${pct}%`, background: COR_FAIXA[f.passo] }} />
      </div>
      <span className="num w-[3.2em] shrink-0 text-right text-[14px] font-semibold text-tinta">{formatarNota(nota, casas)}</span>
    </div>
  )
}
