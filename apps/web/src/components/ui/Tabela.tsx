import type { ReactNode } from 'react'

/**
 * Tabela de dados: sem caixa e sem zebra, cabeçalho com fio de 2 px, linhas de 44 px.
 * Use `<thead><tr><th scope="col">`, e `<th scope="row">` na primeira coluna de texto (peso 600).
 * Número: `className="num"` na célula (alinha à direita, algarismos tabulares).
 * Coluna presa na rolagem horizontal: `className="prende"` em todas as células da primeira coluna.
 * Secundária no celular: `className="hidden sm:table-cell"`.
 */
export function Tabela({ legenda, children, className = '' }: { legenda: string; children: ReactNode; className?: string }) {
  return (
    <div className={`tabela-rolagem ${className}`} role="region" aria-label={legenda} tabIndex={0}>
      <table className="tabela-dados">
        <caption>{legenda}</caption>
        {children}
      </table>
    </div>
  )
}
