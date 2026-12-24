'use client'

import { inteiro } from '@/lib/formato'

/** "Exibindo 26 a 50 de 88", com Anterior e Próxima. Some quando cabe numa página só. */
export default function Paginacao({ pagina, porPagina, total, aoMudar }: { pagina: number; porPagina: number; total: number; aoMudar: (p: number) => void }) {
  const totalPaginas = Math.ceil(total / porPagina)
  if (totalPaginas <= 1) return null
  const inicio = (pagina - 1) * porPagina + 1
  const fim = Math.min(pagina * porPagina, total)
  return (
    <nav aria-label="Páginas da lista" className="mt-4 flex flex-wrap items-center justify-between gap-3">
      <p className="apoio text-tinta-2">
        Exibindo {inteiro(inicio)} a {inteiro(fim)} de {inteiro(total)}
      </p>
      <div className="flex items-center gap-2">
        <button type="button" className="botao botao-secundario" disabled={pagina === 1} onClick={() => aoMudar(pagina - 1)}>
          Anterior
        </button>
        <span className="num tabela px-1 text-tinta-2" aria-live="polite">
          {pagina} de {totalPaginas}
        </span>
        <button type="button" className="botao botao-secundario" disabled={pagina === totalPaginas} onClick={() => aoMudar(pagina + 1)}>
          Próxima
        </button>
      </div>
    </nav>
  )
}
