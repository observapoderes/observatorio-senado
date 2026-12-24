import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import FotoFundo from '@/components/FotoFundo'
import FaixaDoArquivo from '@/components/arquivo/FaixaDoArquivo'
import ResultadoPremioArquivo from '@/components/arquivo/ResultadoPremioArquivo'
import { arquivadasDoBuild, arquivoDoBuild , ouReserva } from '@/lib/arquivo-build'
import { caminhoArquivoPremiacao, rotuloComAnos, rotuloLegislatura } from '@/lib/legislatura'
import { redes } from '@/lib/meta'

export async function generateStaticParams() {
  return ouReserva((await arquivadasDoBuild()).map((a) => ({ numero: String(a.numero) })), { numero: '0' })
}

export async function generateMetadata({ params }: { params: Promise<{ numero: string }> }): Promise<Metadata> {
  const a = await arquivoDoBuild((await params).numero)
  if (!a) return {}
  // O build não sabe se o resultado já foi divulgado: título e descrição valem nos dois casos.
  const titulo = `Prêmio da ${rotuloLegislatura(a)} | Observatório do Senado`
  const descricao = `Prêmio Observatório do Senado na ${rotuloComAnos(a)}: os vencedores de cada categoria e o período contado.`
  return { title: titulo, description: descricao, alternates: { canonical: caminhoArquivoPremiacao(a.numero) }, ...redes(titulo, descricao, caminhoArquivoPremiacao(a.numero), 'website') }
}

export default async function PremioDoArquivoPage({ params }: { params: Promise<{ numero: string }> }) {
  const a = await arquivoDoBuild((await params).numero)
  if (!a) notFound()
  return (
    <>
      <FotoFundo foto="plenario-teto">
        <h1 className="titulo-pagina">Prêmio da {rotuloLegislatura(a)}</h1>
        <p className="abertura mt-3 max-w-texto">
          Prêmio Observatório do Senado na {rotuloComAnos(a)}. O prêmio mede atividade registrada, não mérito.
        </p>
      </FotoFundo>
      <FaixaDoArquivo />
      <ResultadoPremioArquivo arquivo={a} />
      <p className="corpo mt-8 max-w-texto">
        As regras e as categorias estão em <Link href="/premiacao/" className="ligacao">Prêmio Observatório do Senado</Link>. Para conferir um certificado, use{' '}
        <Link href="/premiacao/verificar/" className="ligacao">Verificar um certificado</Link>.
      </p>
    </>
  )
}
