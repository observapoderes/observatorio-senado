'use client'

import { Suspense, useEffect } from 'react'
import { useSearchParams } from 'next/navigation'

function Vigia({ aoMudar }: { aoMudar: () => void }) {
  const params = useSearchParams()
  useEffect(aoMudar, [params, aoMudar])
  return null
}

/**
 * Chama `aoMudar` (função estável) quando os parâmetros do endereço mudam por um link do Next, que não dispara
 * `popstate`. Vive num Suspense próprio e não desenha nada: assim o resto da página continua pronto no HTML.
 */
export default function AoMudarEndereco({ aoMudar }: { aoMudar: () => void }) {
  return (
    <Suspense fallback={null}>
      <Vigia aoMudar={aoMudar} />
    </Suspense>
  )
}
