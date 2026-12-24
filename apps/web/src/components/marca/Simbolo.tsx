'use client'

import type { CSSProperties } from 'react'
import { DESTAQUE, RAIOS_SIMBOLO } from '@/lib/marca-desenho'

/**
 * Símbolo de 81 cadeiras desenhado em linha, para 64 px ou mais (DESIGN.md, seção 1). Quando aparece, os 27 raios
 * saem do centro em sequência, no mesmo ritmo da assinatura do cabeçalho. Sem script, ou com movimento reduzido,
 * aparece inteiro. `branca` é a versão de uma cor, para foto e fundo azul; `cor` mantém o raio do DF em destaque.
 */
export default function Simbolo({ versao = 'cor', className = '' }: { versao?: 'cor' | 'branca'; className?: string }) {
  const cor = (uf: string) => (versao === 'branca' ? '#fff' : uf === DESTAQUE ? 'var(--brasil)' : 'var(--azul)')
  return (
    <svg viewBox="0 0 240 240" width={64} height={64} aria-hidden="true" focusable="false" className={`marca-monta ${className}`.trim()}>
      {RAIOS_SIMBOLO.map((r, i) => (
        <path key={r.uf} className="marca-raio" style={{ '--i': i } as CSSProperties} fill={cor(r.uf)} d={r.d} />
      ))}
    </svg>
  )
}
