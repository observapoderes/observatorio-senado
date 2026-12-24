import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import PainelDaConsulta from '@/components/consulta/PainelDaConsulta'
import { arquivadasDoBuild, arquivoDoBuild , ouReserva } from '@/lib/arquivo-build'
import { caminhoArquivoVoto, rotuloComAnos, rotuloLegislatura } from '@/lib/legislatura'
import { redes } from '@/lib/meta'

export async function generateStaticParams() {
  return ouReserva((await arquivadasDoBuild()).map((a) => ({ numero: String(a.numero) })), { numero: '0' })
}

export async function generateMetadata({ params }: { params: Promise<{ numero: string }> }): Promise<Metadata> {
  const a = await arquivoDoBuild((await params).numero)
  if (!a) return {}
  const titulo = `Voto e consulta pública na ${rotuloLegislatura(a)} | Observatório do Senado`
  const descricao = `${a.status === 'fechando' ? 'Painel em fechamento' : 'Painel final'}: quanto os votos dos senadores da ${rotuloComAnos(a)} coincidiram com a maioria da consulta pública do e-Cidadania.`
  return { title: titulo, description: descricao, alternates: { canonical: caminhoArquivoVoto(a.numero) }, ...redes(titulo, descricao, caminhoArquivoVoto(a.numero), 'website') }
}

export default async function VotoDoArquivoPage({ params }: { params: Promise<{ numero: string }> }) {
  const a = await arquivoDoBuild((await params).numero)
  if (!a) notFound()
  return <PainelDaConsulta />
}
