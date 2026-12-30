import type { Metadata } from 'next'
import Link from 'next/link'
import DonationWallets from '@/components/DonationWallets'
import FotoFundo from '@/components/FotoFundo'
import PassoAPasso from '@/components/PassoAPasso'
import { P, Secao } from '@/components/texto'
import { getDonationWallets } from '@/lib/donations'
import { redes } from '@/lib/meta'

const TITULO = 'Apoie o Observatório do Senado'
const DESCRICAO =
  'Como contribuir em bitcoin com a manutenção do site, com o passo a passo de cada banco e corretora. Iniciativa cidadã independente.'

export const metadata: Metadata = {
  title: TITULO,
  description: DESCRICAO,
  alternates: { canonical: '/apoie/' },
  ...redes(TITULO, DESCRICAO, '/apoie/', 'website'),
}

export default function ApoiePage() {
  const wallets = getDonationWallets()
  const temEndereco = wallets.length > 0

  return (
    <>
      <FotoFundo foto="congresso-cupulas">
        <h1 className="titulo-pagina">Apoie o Observatório do Senado</h1>
        <p className="abertura mt-3 max-w-texto">
          Iniciativa cidadã independente{temEndereco ? ', mantida por apoio voluntário' : ''}. Trabalha com dados públicos e publica a metodologia e o código.
        </p>
      </FotoFundo>

      <Secao id="como" titulo="Como contribuir" className="!mt-0">
        <P>
          {temEndereco
            ? 'A contribuição vai direto para um endereço público de criptoativos, mostrado nesta página, sem cadastro no site. '
            : 'A contribuição será feita direto para um endereço público de criptoativos, sem cadastro nem intermediário. Quando houver um endereço validado, ele aparece aqui. '}
          Ela ajuda a manter hospedagem, banco de dados, processamento periódico, segurança, documentação e desenvolvimento.
        </P>
        <div className="my-8">
          <DonationWallets wallets={wallets} />
        </div>
        <P>
          O site não solicita conexão de carteira, assinatura, cadastro ou valor mínimo. A transferência é iniciada e confirmada exclusivamente no
          aplicativo escolhido pelo apoiador.
        </P>
      </Secao>

      {temEndereco && (
        <Secao id="passo-a-passo" titulo="Passo a passo">
          <PassoAPasso email="contato@observasenado.org" />
        </Secao>
      )}

      <Secao id="uso" titulo="Para que os recursos servem">
        <ul className="mt-3 border-t border-linha">
          {[
            ['Infraestrutura', 'hospedagem, banco de dados, distribuição do site, cópias de segurança'],
            ['Dados', 'processamento periódico e coleta via APIs públicas oficiais'],
            ['Segurança', 'monitoramento, proteção contra abuso, registros técnicos'],
            ['Desenvolvimento', 'correções, novas funcionalidades, revisão de código'],
            ['Transparência', 'documentação, auditoria metodológica, relatórios'],
            ['Acessibilidade', 'melhorias de interface, responsividade, leitura pública'],
          ].map(([nome, texto]) => (
            <li key={nome} className="grid gap-x-8 gap-y-0.5 border-b border-linha py-3 sm:grid-cols-[12rem_minmax(0,1fr)]">
              <span className="font-semibold">{nome}</span>
              <span className="corpo">{texto}</span>
            </li>
          ))}
        </ul>
        <P>
          Os recursos não são usados em campanhas eleitorais, promoção de candidaturas, impulsionamento político-partidário, remuneração de agentes
          públicos no exercício de suas funções ou favorecimento de parlamentares, partidos ou mandatos.
        </P>
      </Secao>

      <Secao id="politica" titulo="Política de contribuições">
        <P>
          O Observatório do Senado pode receber contribuições de pessoas físicas, organizações da sociedade civil, pesquisadores, desenvolvedores,
          jornalistas, empresas e demais apoiadores interessados em transparência pública.
        </P>
        <P>
          <strong>
            O apoio financeiro não dá ao doador qualquer direito de interferir na metodologia, nos rankings, no código-fonte, nas análises ou nas
            decisões editoriais da plataforma.
          </strong>
        </P>
        <P>
          Para preservar a independência editorial e metodológica, o projeto pode recusar ou devolver contribuições que possam gerar
          conflito de interesse, risco reputacional ou aparência de influência indevida. Não são aceitas contribuições condicionadas à alteração de
          ranking, metodologia, resultado individual de parlamentar, conteúdo editorial, remoção de dados públicos ou tratamento privilegiado a
          qualquer pessoa, partido, mandato, empresa ou organização.
        </P>
        <P>
          As contribuições são enviadas diretamente para os endereços públicos informados nesta página, quando houver. O Observatório não solicita conexão de
          carteira, chave privada, frase de recuperação ou cadastro do apoiador. O Observatório do Senado não é órgão público e não recebe recursos
          públicos.
        </P>
      </Secao>

      <Secao id="perguntas" titulo="Perguntas frequentes">
        <h3 className="titulo-bloco mt-4">O Observatório do Senado é oficial?</h3>
        <P className="!mt-1">Não. Trata-se de uma iniciativa cidadã independente, sem vínculo institucional com o Senado Federal.</P>

        <h3 className="titulo-bloco mt-6">Minha contribuição aparece publicamente?</h3>
        <P className="!mt-1">
          Redes públicas registram endereços, valores e horários das transações. O site não solicita o nome do apoiador nem mantém uma lista pública
          de doadores, mas não pode tornar privada uma transação registrada na rede.
        </P>

        <h3 className="titulo-bloco mt-6">Posso contribuir por Pix ou depósito?</h3>
        <P className="!mt-1">Não. O único meio é o endereço de bitcoin desta página. Pedido de Pix ou depósito em nome do projeto é golpe.</P>

        <h3 className="titulo-bloco mt-6">O doador pode influenciar o ranking?</h3>
        <P className="!mt-1">
          Não. Nenhuma contribuição financeira permite interferência na metodologia, nos resultados, na ordem do ranking ou na avaliação de qualquer
          parlamentar.
        </P>

        <h3 className="titulo-bloco mt-6">O projeto tem finalidade eleitoral?</h3>
        <P className="!mt-1">
          Não. O projeto não pede voto, não promove candidaturas, não arrecada para campanhas e não presta serviço a partidos, mandatos ou
          candidatos.
        </P>

        <p className="ressalva texto-medida mt-10">
          Veja também: <Link href="/transparencia/" className="ligacao">Transparência financeira</Link>,{' '}
          <Link href="/metodologia/" className="ligacao">Metodologia</Link> e <Link href="/termos/" className="ligacao">Termos de uso</Link>.
        </p>
      </Secao>
    </>
  )
}
