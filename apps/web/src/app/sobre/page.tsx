import type { Metadata } from 'next'
import Link from 'next/link'
import FotoFundo from '@/components/FotoFundo'
import { Externa, P, Secao } from '@/components/texto'
import { dataCurta } from '@/lib/formato'
import { redes } from '@/lib/meta'
import { ULTIMA_CORRECAO } from '@/lib/novo-site'

const TITULO = 'Sobre o projeto | Observatório do Senado'
const DESCRICAO =
  'Quem faz o Observatório do Senado, por que a equipe trabalha com números tirados do registro oficial e por que publica a conta inteira, para qualquer pessoa conferir.'

export const metadata: Metadata = {
  title: TITULO,
  description: DESCRICAO,
  alternates: { canonical: '/sobre/' },
  ...redes(TITULO, DESCRICAO, '/sobre/', 'website'),
}

/** Onde cada parte da conta está publicada. */
const CONFERIR: [string, string, string][] = [
  ['/', 'Senadores', 'a nota, a posição e os números que entraram no cálculo de cada um'],
  ['/metodologia/', 'Como é calculado', 'a fórmula, os pesos e o que a nota não mede'],
  ['/dados/', 'Dados', 'a planilha do ranking, o dicionário dos campos e a forma de citar'],
  ['/codigo/', 'Código', 'o código que coleta os dados e calcula a nota, no GitHub e em pacote para conferir'],
  ['/metodologia/historico/', 'Histórico de correções', 'cada mudança de método e cada erro corrigido, com data, motivo e efeito'],
  ['/contato/#correcoes', 'Contestar um dado', 'como apontar um número que não bate com a fonte oficial'],
]

export default function SobrePage() {
  return (
    <>
      <FotoFundo foto="salao-azul">
        <h1 className="titulo-pagina">Sobre o Observatório do Senado</h1>
        <p className="abertura mt-3 max-w-texto">
          Uma equipe de cidadãos mede a atividade registrada de cada senador com os dados abertos do Senado e publica a conta inteira, para
          qualquer pessoa conferir.
        </p>
      </FotoFundo>

      <div className="grid gap-x-10 gap-y-8 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <h2 className="titulo-secao">Quem faz</h2>
          <P>
            O Observatório do Senado é uma iniciativa de uma equipe de cidadãos com interesse científico pela atividade parlamentar. A equipe
            parte de um fato: boa parte do que um senador faz no mandato fica em registro oficial, e registro pode ser contado e conferido.
          </P>
          <P>
            O projeto é independente: não tem vínculo institucional com o Senado Federal, com partidos, mandatos, campanhas, governo ou grupos
            de interesse. A equipe assina em conjunto, como Observatório do Senado.
          </P>
          <P>
            Contribuição financeira é voluntária, serve só à manutenção do projeto e não dá a ninguém controle sobre a nota, a ordem do ranking
            ou a metodologia. As regras estão em <Link href="/apoie/" className="ligacao">Apoie</Link> e as contas, em{' '}
            <Link href="/transparencia/" className="ligacao">Transparência financeira</Link>.
          </P>
        </div>

        <div className="lg:col-span-5">
          <h2 className="titulo-bloco">Fonte</h2>
          <p className="corpo mt-2">
            Dados abertos do Senado Federal: <Externa href="https://legis.senado.leg.br/dadosabertos">legislativos</Externa> e{' '}
            <Externa href="https://adm.senado.gov.br/adm-dadosabertos">administrativos</Externa>.
          </p>
          <h2 className="titulo-bloco mt-6">Atualização</h2>
          <p className="corpo mt-2">Os dados são processados de novo toda semana. A página inicial e a de cada senador informam a data.</p>
          <h2 className="titulo-bloco mt-6">Contato</h2>
          <p className="corpo mt-2">
            Cada assunto tem um endereço em <Link href="/contato/" className="ligacao">Contato</Link>: correção de dado, metodologia, imprensa e
            privacidade. Para usar a marca, veja <Link href="/marca/" className="ligacao">Identidade visual</Link>.
          </p>
        </div>
      </div>

      <Secao id="mantenedor" titulo="Quem mantém">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/observatorio-dos-poderes/assinatura-horizontal.svg" alt="Observatório dos Poderes" width={172} height={48} loading="lazy" className="mt-6 h-12 w-auto" />
        <P>
          O Observatório do Senado é um projeto do Observatório dos Poderes, que reúne projetos independentes de acompanhamento dos Poderes da
          República com dados públicos. O outro é o <Externa href="https://observacamara.org">Observatório da Câmara</Externa>.
        </P>
        <P>
          O Observatório dos Poderes não é órgão público e também não tem vínculo com o Senado Federal, a Câmara dos Deputados, partidos,
          mandatos, campanhas ou governos.
        </P>
      </Secao>

      <Secao id="numeros" titulo="Por que números">
        <P>
          A equipe acredita que a discussão sobre um mandato precisa de base numérica: evidência empírica, tirada do registro oficial. Uma
          votação tem lista de presença, um gasto da cota parlamentar tem fornecedor e valor. O Observatório conta esses registros com a mesma
          regra para todos os senadores, e a regra está escrita em <Link href="/metodologia/" className="ligacao">Como é calculado</Link>.
        </P>
        <P>
          O resultado é o Índice de Desempenho Senatorial (IDS), uma nota de 0 a 100 que junta seis medidas: proposições apresentadas, avanço
          dessas proposições, presença em votações nominais, relatorias, gasto da cota parlamentar e discursos e apartes.
        </P>
        <P>
          O número tem limite, e o site diz qual é. A nota descreve atividade registrada. Ela deixa de fora o mérito, o conteúdo do que foi
          proposto ou votado, a posição ideológica e o trabalho que não gera registro. O IDS não é medida oficial e o Observatório não recomenda
          voto.
        </P>
      </Secao>

      <Secao id="conferir" titulo="Por que a conta é aberta">
        <P>
          A conta foi feita para ser reprodutível. A regra, os dados e o código estão publicados para que cada pessoa confira da forma que
          preferir, sem depender da palavra da equipe: dá para refazer o cálculo com o código publicado, comparar a planilha com as bases do Senado ou conferir
          um número só, na página de um senador.
        </P>
        <ul className="mt-5 max-w-[68ch] border-t border-linha">
          {CONFERIR.map(([href, nome, descricao]) => (
            <li key={href} className="border-b border-linha">
              <Link href={href} className="flex min-h-11 flex-col gap-0.5 py-3 sm:flex-row sm:items-baseline sm:gap-4">
                <span className="ligacao w-48 shrink-0 font-semibold">{nome}</span>
                <span className="text-tinta-2">{descricao}</span>
              </Link>
            </li>
          ))}
        </ul>
      </Secao>

      <Secao id="erro" titulo="Quando o erro é nosso">
        <P>
          Toda contestação é conferida com a fonte oficial. Quando o erro é do Observatório, a correção entra no{' '}
          <Link href="/metodologia/historico/" className="ligacao">histórico de correções</Link>, com data, motivo e efeito. A mais recente é de{' '}
          {dataCurta(ULTIMA_CORRECAO.data)}: {ULTIMA_CORRECAO.resumo}.
        </P>
        <P>
          Quando o valor está errado na própria fonte do Senado, o site continua mostrando o que a fonte publica, e o pedido de correção precisa
          ir ao Senado.
        </P>
      </Secao>
    </>
  )
}
