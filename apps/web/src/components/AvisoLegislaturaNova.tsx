'use client'

import { usePathname } from 'next/navigation'
import { Aviso } from '@/components/ui'
import { dataPorExtenso, rotuloLegislatura } from '@/lib/legislatura'
import { useLegislatura, useLegislaturaNova } from '@/lib/legislatura-contexto'

/**
 * No alto de toda página de um build que ficou no ar depois da virada: a API já está em outra legislatura, mas esta página
 * segue mostrando a que foi gerada. Sem link para o arquivo (o build antigo não tem essas páginas) e sem prometer que recarregar resolve.
 */
export default function AvisoLegislaturaNova() {
  const nova = useLegislaturaNova()
  const leg = useLegislatura()
  const caminho = usePathname() ?? ''
  if (!nova || caminho.startsWith('/admin')) return null
  return (
    <div role="status" className="mb-10 max-w-texto sm:mb-16">
      <Aviso>
        <p>
          A {rotuloLegislatura(nova)} começou em {dataPorExtenso(nova.inicio)}. Esta página ainda mostra a {rotuloLegislatura(leg)}; o site está sendo atualizado.
        </p>
      </Aviso>
    </div>
  )
}
