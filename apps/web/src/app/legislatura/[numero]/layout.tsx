import { notFound } from 'next/navigation'
import type { ReactNode } from 'react'
import { arquivadasDoBuild, arquivoDoBuild , ouReserva } from '@/lib/arquivo-build'
import { ArquivoProvider } from '@/lib/legislatura-contexto'

// Só existem as legislaturas arquivadas que a API listou no build.
export const dynamicParams = false

export async function generateStaticParams() {
  return ouReserva((await arquivadasDoBuild()).map((a) => ({ numero: String(a.numero) })), { numero: '0' })
}

export default async function LayoutDoArquivo({ children, params }: { children: ReactNode; params: Promise<{ numero: string }> }) {
  const arquivo = await arquivoDoBuild((await params).numero)
  if (!arquivo) notFound()
  return (
    <ArquivoProvider arquivo={arquivo}>
      {children}
    </ArquivoProvider>
  )
}
