import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import PerfilSenador from '@/components/perfil/PerfilSenador'
import { arquivadasDoBuild, dadosDoSenadorArquivado, rankingArquivadoDoBuild, arquivoDoBuild , ouReserva } from '@/lib/arquivo-build'
import { caminhoArquivoSenador, rotuloComAnos, rotuloLegislatura } from '@/lib/legislatura'
import { legislaturaCorrenteDoBuild } from '@/lib/legislatura-build'
import { descricaoDaPagina, urlArquivoSenador } from '@/lib/senador'

// Só existem as páginas listadas no build: um senador por legislatura arquivada.
export const dynamicParams = false

export async function generateStaticParams() {
  const arquivadas = await arquivadasDoBuild()
  const lotes = await Promise.all(
    arquivadas.map(async (a) => (await rankingArquivadoDoBuild(a.numero)).data.map((s) => ({ numero: String(a.numero), codigo: s.senadorCod }))),
  )
  return ouReserva(lotes.flat(), { numero: '0', codigo: '0' })
}

async function carregar(numero: string, codigo: string) {
  const arquivo = await arquivoDoBuild(numero)
  if (!arquivo) return null
  const { mesesMinPremio } = await legislaturaCorrenteDoBuild()
  return { arquivo, mesesMinPremio, ...(await dadosDoSenadorArquivado(arquivo.numero, codigo, mesesMinPremio)) }
}

export async function generateMetadata({ params }: { params: Promise<{ numero: string; codigo: string }> }): Promise<Metadata> {
  const { numero, codigo } = await params
  const d = await carregar(numero, codigo)
  if (!d?.senador) return {}
  const s = d.senador
  const titulo = `${s.nome} (${s.partido}-${s.uf}) na ${rotuloLegislatura(d.arquivo)}: nota final | Observatório do Senado`
  const descricao = `${rotuloComAnos(d.arquivo)}. ${descricaoDaPagina(s, typeof s.posicao === 'number' ? s.posicao : null, s.concorrentes, d.computedAt, d.mesesMinPremio, d.mesesMinPremio)}`
  const caminho = caminhoArquivoSenador(d.arquivo.numero, codigo)
  const imagem = { url: '/og-image.png', width: 1200, height: 630, alt: 'Observatório do Senado: Índice de Desempenho Senatorial' }
  return {
    title: titulo,
    description: descricao,
    alternates: { canonical: caminho },
    openGraph: { title: titulo, description: descricao, type: 'profile', url: urlArquivoSenador(d.arquivo.numero, codigo), siteName: 'Observatório do Senado', locale: 'pt_BR', images: [imagem] },
    twitter: { card: 'summary_large_image', title: titulo, description: descricao, images: [imagem.url] },
  }
}

export default async function PaginaSenadorArquivado({ params }: { params: Promise<{ numero: string; codigo: string }> }) {
  const { numero, codigo } = await params
  const d = await carregar(numero, codigo)
  if (!d?.senador) notFound()
  return <PerfilSenador codigo={codigo} inicial={d.senador} medias={d.medias} computedAt={d.computedAt} />
}
