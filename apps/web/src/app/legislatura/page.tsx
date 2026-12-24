import type { Metadata } from 'next'
import Link from 'next/link'
import FotoFundo from '@/components/FotoFundo'
import { arquivadasDoBuild } from '@/lib/arquivo-build'
import {
  FRASE_LEGISLATURAS, TITULO_LEGISLATURAS, caminhoArquivo, caminhoArquivoDados, caminhoArquivoPremiacao, dataPorExtenso, rotuloComAnos, rotuloDoArquivo,
} from '@/lib/legislatura'
import { redes } from '@/lib/meta'

export async function generateMetadata(): Promise<Metadata> {
  const arquivadas = await arquivadasDoBuild()
  const titulo = `${TITULO_LEGISLATURAS} | Observatório do Senado`
  return {
    title: titulo,
    description: FRASE_LEGISLATURAS,
    alternates: { canonical: '/legislatura/' },
    // Sem nenhuma arquivada a página é só um estado vazio: fora dos buscadores.
    ...(arquivadas.length === 0 ? { robots: { index: false, follow: true } } : {}),
    ...redes(titulo, FRASE_LEGISLATURAS, '/legislatura/', 'website'),
  }
}

export default async function LegislaturasPage() {
  const arquivadas = [...(await arquivadasDoBuild())].sort((a, b) => b.numero - a.numero)
  return (
    <>
      <FotoFundo foto="congresso-amanhecer">
        <h1 className="titulo-pagina">{TITULO_LEGISLATURAS}</h1>
        <p className="abertura mt-3 max-w-texto">{FRASE_LEGISLATURAS}</p>
      </FotoFundo>

      {arquivadas.length === 0 ? (
        <p className="corpo mt-8 max-w-texto">Nenhuma legislatura foi arquivada ainda: a atual segue em andamento.</p>
      ) : (
        <ul className="mt-8 border-t border-tinta">
          {arquivadas.map((a) => (
            <li key={a.numero} className="border-b border-linha py-5">
              <h2 className="titulo-bloco">
                <Link href={caminhoArquivo(a.numero)} className="ligacao">{rotuloComAnos(a)}</Link>
              </h2>
              <p className="corpo mt-1 text-tinta-2">
                {rotuloDoArquivo(a)}.{' '}
                {a.status === 'encerrada' && a.fechadaEm ? `Ranking congelado em ${dataPorExtenso(a.fechadaEm)}.` : 'Os números ainda podem mudar até o congelamento do ranking.'}
              </p>
              <p className="tabela mt-2 flex flex-wrap gap-x-6 gap-y-1">
                <Link href={caminhoArquivo(a.numero)} className="ligacao">Ranking</Link>
                <Link href={caminhoArquivoPremiacao(a.numero)} className="ligacao">Prêmio</Link>
                <Link href={caminhoArquivoDados(a.numero)} className="ligacao">Planilha e dados</Link>
              </p>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
