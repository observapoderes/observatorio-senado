import type { Metadata } from 'next'
import Link from 'next/link'
import DonationWallets from '@/components/DonationWallets'
import { Lista, P, Secao } from '@/components/texto'
import { getDonationWallets } from '@/lib/donations'
import { redes } from '@/lib/meta'

const TITULO = 'Transparência financeira | Observatório do Senado'
const DESCRICAO = 'Carteiras públicas, categorias de despesa e governança financeira do Observatório do Senado.'

export const metadata: Metadata = {
  title: TITULO,
  description: DESCRICAO,
  alternates: { canonical: '/transparencia/' },
  ...redes(TITULO, DESCRICAO, '/transparencia/', 'website'),
}

export default function TransparenciaPage() {
  const wallets = getDonationWallets()
  const temEndereco = wallets.length > 0

  return (
    <>
      <h1 className="titulo-pagina">Transparência financeira</h1>
      <p className="abertura mt-3 max-w-texto">
        {temEndereco
          ? 'As carteiras que recebem contribuições em criptoativos estão listadas aqui. Qualquer pessoa confere as movimentações nos exploradores públicos das respectivas redes.'
          : 'Quando houver um endereço validado para contribuições em criptoativos, ele aparece aqui, com o link para conferir as movimentações na rede pública.'}
      </p>

      <Secao id="carteiras" titulo="Carteiras públicas">
        <P>
          {temEndereco
            ? 'Os cartões abaixo são a relação oficial de endereços usados pelo projeto. O link de cada explorador abre o registro público da rede, sem passar por uma base de dados do Observatório.'
            : 'Ainda não há endereço publicado. A relação oficial de endereços do projeto fica nesta seção.'}
        </P>
        <div className="my-8">
          <DonationWallets wallets={wallets} />
        </div>
        <p className="ressalva texto-medida">
          O site não solicita identificação do doador nem calcula conversão automática para reais. Cada rede é a fonte pública de verificação de
          suas próprias transações.
        </p>
      </Secao>

      <Secao id="despesas" titulo="Categorias de despesa">
        <Lista>
          <li>Hospedagem do site e domínio</li>
          <li>Banco de dados e processamento automatizado</li>
          <li>Ferramentas de monitoramento e segurança</li>
          <li>Desenvolvimento de software</li>
          <li>Auditoria metodológica e documentação</li>
          <li>Melhorias de acessibilidade e interface</li>
          <li>Serviços técnicos diretamente relacionados à manutenção da plataforma</li>
        </Lista>
        <P>
          Os recursos não são usados em campanhas eleitorais, promoção de candidaturas, impulsionamento político-partidário, remuneração de agentes
          públicos no exercício de suas funções ou favorecimento de parlamentares, partidos ou mandatos.
        </P>
      </Secao>

      <Secao id="independencia" titulo="Independência editorial">
        <P>
          O Observatório do Senado é uma plataforma independente. Nenhum apoiador, doador, parceiro técnico ou prestador de serviço tem controle
          sobre os resultados do IDS, sobre a ordem do ranking, sobre a metodologia de cálculo ou sobre a seleção dos dados utilizados.
        </P>
        <P>
          A metodologia é pública, o <Link href="/codigo/" className="ligacao">código pode ser conferido no próprio site</Link> e os dados vêm de
          fontes oficiais.
        </P>
        <p className="ressalva texto-medida mt-8">
          Veja também <Link href="/apoie/" className="ligacao">como apoiar o projeto</Link> e a{' '}
          <Link href="/metodologia/" className="ligacao">metodologia</Link>.
        </p>
      </Secao>
    </>
  )
}
