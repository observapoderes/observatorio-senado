import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import FotoFundo from '@/components/FotoFundo'
import FaixaDoArquivo from '@/components/arquivo/FaixaDoArquivo'
import RankingDoArquivo from '@/components/arquivo/RankingDoArquivo'
import { Cod } from '@/components/texto'
import { arquivadasDoBuild, arquivoDoBuild , ouReserva } from '@/lib/arquivo-build'
import { aberturaDoArquivo, anosEmTexto, caminhoArquivo, rotuloLegislatura, tituloDoArquivo } from '@/lib/legislatura'
import { redes } from '@/lib/meta'

export async function generateStaticParams() {
  return ouReserva((await arquivadasDoBuild()).map((a) => ({ numero: String(a.numero) })), { numero: '0' })
}

export async function generateMetadata({ params }: { params: Promise<{ numero: string }> }): Promise<Metadata> {
  const a = await arquivoDoBuild((await params).numero)
  if (!a) return {}
  const titulo = `${tituloDoArquivo(a)} | Observatório do Senado`
  const descricao = aberturaDoArquivo(a)
  return { title: titulo, description: descricao, alternates: { canonical: caminhoArquivo(a.numero) }, ...redes(titulo, descricao, caminhoArquivo(a.numero), 'website') }
}

export default async function ArquivoPage({ params }: { params: Promise<{ numero: string }> }) {
  const a = await arquivoDoBuild((await params).numero)
  if (!a) notFound()
  return (
    <>
      <FotoFundo foto="congresso-amanhecer">
        <h1 className="titulo-pagina">
          {rotuloLegislatura(a)} <span className="whitespace-nowrap">({anosEmTexto(a)})</span>: {a.status === 'fechando' ? 'ranking em fechamento' : 'resultado final'}
        </h1>
        <p className="abertura mt-3 max-w-texto">{aberturaDoArquivo(a)}</p>
        {a.status === 'encerrada' && a.rankingSha256 && (
          <p className="apoio mt-3 break-all">
            Código SHA-256 do ranking final da {rotuloLegislatura(a)}: <Cod>{a.rankingSha256}</Cod>
          </p>
        )}
      </FotoFundo>
      <FaixaDoArquivo />
      <RankingDoArquivo numero={a.numero} />
    </>
  )
}
