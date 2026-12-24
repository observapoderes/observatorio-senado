import type { Metadata } from 'next'
import { Suspense } from 'react'
import SenadorLegado from '@/components/perfil/SenadorLegado'

// Rota dos links antigos (`/senador/?codigo=345`). Continua abrindo, mas fora dos buscadores:
// o endereço de cada senador é `/senador/<codigo>/`.
export const metadata: Metadata = {
  title: 'Senador | Observatório do Senado',
  description: 'Página de um senador no Observatório do Senado.',
  robots: { index: false, follow: true },
}

export default function SenadorPage() {
  return (
    <Suspense fallback={<p role="status" className="corpo text-tinta-2">Abrindo o senador</p>}>
      <SenadorLegado />
    </Suspense>
  )
}
