import type { ReactNode } from 'react'

/** Fundo gelo, sem ícone nem faixa. Com `titulo`, ele vem em título de bloco. Ressalva curta não ganha caixa: use `<p className="ressalva">`. */
export function Aviso({ titulo, children, className = '' }: { titulo?: string; children: ReactNode; className?: string }) {
  return (
    <div className={`aviso ${className}`}>
      {titulo && <h3 className="titulo-bloco mb-2">{titulo}</h3>}
      <div className="corpo">{children}</div>
    </div>
  )
}
