'use client'

import { useEffect } from 'react'
import { Estado } from '@/components/ui'

/** Erro inesperado numa página: mantém o cabeçalho e oferece nova tentativa, em vez da tela branca do navegador. */
export default function Erro({ error, reset }: { error: Error; reset: () => void }) {
  useEffect(() => console.error(error), [error])
  return (
    <div>
      <h1 className="titulo-pagina">Esta página não abriu</h1>
      <Estado tipo="falhou" texto="Um dado veio diferente do esperado. Tente de novo; se continuar, escreva para contato@observasenado.org." aoTentar={reset} altura={160} />
    </div>
  )
}
