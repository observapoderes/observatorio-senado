import type { Metadata } from 'next'
import { redes } from '@/lib/meta'

const title = 'Voto e consulta pública | Observatório do Senado'
const description =
  'Compare o voto de cada senador e partido, projeto a projeto, com o resultado da consulta pública do e-Cidadania.'

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: '/voto-e-consulta/' },
  ...redes(title, description, '/voto-e-consulta/', 'website'),
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
