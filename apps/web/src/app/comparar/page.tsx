import type { Metadata } from 'next'
import { redes } from '@/lib/meta'
import Comparador from '@/components/comparar/Comparador'
import { legislaturaCorrenteDoBuild } from '@/lib/legislatura-build'
import { rotuloLegislatura } from '@/lib/legislatura'

export async function generateMetadata(): Promise<Metadata> {
  const leg = await legislaturaCorrenteDoBuild()
  const descricao = leg.publicaNota
    ? `Compare até quatro senadores da ${rotuloLegislatura(leg)}, lado a lado, na nota e nas seis dimensões do Índice de Desempenho Senatorial.`
    : `A comparação entre senadores da ${rotuloLegislatura(leg)} volta quando a primeira nota for publicada.`
  return {
    title: 'Comparar senadores | Observatório do Senado',
    description: descricao,
    alternates: { canonical: '/comparar/' },
    ...redes('Comparar senadores | Observatório do Senado', descricao, '/comparar/'),
  }
}

export default function CompararPage() {
  return <Comparador />
}
