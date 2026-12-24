import type { Metadata } from 'next'
import { redes } from '@/lib/meta'
import type { ReactNode } from 'react'

const DESCRICAO = 'Digite o código de um certificado do Prêmio Observatório do Senado e veja se ele foi emitido, se está válido e a quem pertence.'

export const metadata: Metadata = {
  title: 'Verificar certificado do prêmio | Observatório do Senado',
  description: DESCRICAO,
  alternates: { canonical: '/premiacao/verificar/' },
  ...redes('Verificar certificado do prêmio | Observatório do Senado', DESCRICAO, '/premiacao/verificar/', 'website'),
}

export default function VerificarLayout({ children }: { children: ReactNode }) {
  return children
}
