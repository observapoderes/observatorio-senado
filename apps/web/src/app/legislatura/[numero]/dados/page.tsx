import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import FotoFundo from '@/components/FotoFundo'
import FaixaDoArquivo from '@/components/arquivo/FaixaDoArquivo'
import { Cod, P, Secao } from '@/components/texto'
import { Tabela, estiloBotao } from '@/components/ui'
import { arquivadasDoBuild, arquivoDoBuild , ouReserva } from '@/lib/arquivo-build'
import { colunasDados } from '@/lib/dados'
import { legislaturaCorrenteDoBuild } from '@/lib/legislatura-build'
import { caminhoArquivoDados, caminhoCsv, fraseDadosPlanilhaFinal, rotuloComAnos, rotuloLegislatura, textoLinkPlanilhaFinal } from '@/lib/legislatura'
import { redes } from '@/lib/meta'

const API = process.env.NEXT_PUBLIC_API_URL ?? 'https://api.observasenado.org'

export async function generateStaticParams() {
  return ouReserva((await arquivadasDoBuild()).map((a) => ({ numero: String(a.numero) })), { numero: '0' })
}

export async function generateMetadata({ params }: { params: Promise<{ numero: string }> }): Promise<Metadata> {
  const a = await arquivoDoBuild((await params).numero)
  if (!a) return {}
  const titulo = `Planilha final da ${rotuloLegislatura(a)} | Observatório do Senado`
  const descricao = `Planilha do ranking da ${rotuloComAnos(a)}, com o dicionário das colunas e o código SHA-256 do arquivo congelado.`
  return { title: titulo, description: descricao, alternates: { canonical: caminhoArquivoDados(a.numero) }, ...redes(titulo, descricao, caminhoArquivoDados(a.numero), 'website') }
}

export default async function DadosDoArquivoPage({ params }: { params: Promise<{ numero: string }> }) {
  const a = await arquivoDoBuild((await params).numero)
  if (!a) notFound()
  const { mesesMinPremio } = await legislaturaCorrenteDoBuild()
  const colunas = colunasDados({ legislatura: a.numero, fase: 'plena', mesesMinPosicao: mesesMinPremio, mesesMinPremio })
  const encerrada = a.status === 'encerrada'
  return (
    <>
      <FotoFundo foto="congresso-cupulas">
        <h1 className="titulo-pagina">Planilha da {rotuloLegislatura(a)}</h1>
        <p className="abertura mt-3 max-w-texto">
          Uma planilha com a nota de cada senador da {rotuloComAnos(a)}, as seis dimensões e os números que entram na conta.
        </p>
        <div className="mt-5">
          <a href={`${API}${caminhoCsv(a.numero)}`} download={`ranking-ids-leg${a.numero}.csv`} className={estiloBotao('principal', 'inline-flex items-center')}>
            {encerrada ? textoLinkPlanilhaFinal(a) : `Baixar a planilha da ${rotuloLegislatura(a)}, em fechamento (CSV)`}
          </a>
        </div>
      </FotoFundo>
      <FaixaDoArquivo />

      {encerrada && a.fechadaEm && a.csvSha256 && (
        <Secao id="sha256" titulo="Código SHA-256 da planilha">
          <P>{fraseDadosPlanilhaFinal(a, a.fechadaEm)}</P>
          <p className="mt-2 break-all"><Cod>{a.csvSha256}</Cod></p>
        </Secao>
      )}

      <Secao id="colunas" titulo="Colunas da planilha">
        <P>São {colunas.length} colunas, na ordem do arquivo. O formato é o mesmo da planilha da legislatura em andamento: UTF-8 com BOM, ponto e vírgula, vírgula decimal.</P>
        <Tabela legenda={`Dicionário das ${colunas.length} colunas da planilha da ${rotuloLegislatura(a)}`} className="mt-4">
          <thead>
            <tr>
              <th scope="col" className="prende">Coluna</th>
              <th scope="col" className="hidden sm:table-cell">Tipo</th>
              <th scope="col">O que traz</th>
            </tr>
          </thead>
          <tbody>
            {colunas.map((c) => (
              <tr key={c.chave}>
                <th scope="row" className="prende"><Cod>{c.chave}</Cod></th>
                <td className="hidden whitespace-nowrap sm:table-cell">{c.tipo}</td>
                <td className="min-w-[16rem]">{c.descricao}</td>
              </tr>
            ))}
          </tbody>
        </Tabela>
      </Secao>
    </>
  )
}
