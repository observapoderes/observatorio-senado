import type { ReactNode } from 'react'

/** Situação em texto ("Fora de exercício", "Suplente"). Partido e UF não são etiqueta: "PSD, BA". */
export function Etiqueta({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <span className={`etiqueta ${className}`}>{children}</span>
}
