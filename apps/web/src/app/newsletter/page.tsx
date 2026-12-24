import type { Metadata } from 'next'
import Link from 'next/link'
import FotoFundo from '@/components/FotoFundo'
import NewsletterForm from '@/components/NewsletterForm'
import { redes } from '@/lib/meta'
import { Lista, P, Secao } from '@/components/texto'

const TITULO = 'Newsletter semanal | Observatório do Senado'
const DESCRICAO =
  'Uma edição por semana, na segunda-feira: votações do Plenário, matérias em andamento e mudanças no ranking. Inscrição com confirmação e cancelamento a qualquer momento.'

export const metadata: Metadata = {
  title: TITULO,
  description: DESCRICAO,
  alternates: { canonical: '/newsletter/' },
  ...redes(TITULO, DESCRICAO, '/newsletter/', 'website'),
}

export default function NewsletterPage() {
  return (
    <>
      <FotoFundo foto="congresso-amanhecer">
        <h1 className="titulo-pagina">Uma newsletter por semana, na segunda-feira</h1>
        <p className="abertura mt-3 max-w-texto">
          O que o Senado votou, o que está em tramitação e o que mudou no ranking, com um comentário da semana.
        </p>
      </FotoFundo>

      <section aria-labelledby="inscrever" className="!mt-0">
        <h2 id="inscrever" className="sr-only">Inscrição</h2>
        <NewsletterForm semCabecalho />
      </section>

      <Secao id="conteudo" titulo="O que chega">
        <P>A edição sai uma vez por semana, às segundas-feiras. Ela traz:</P>
        <Lista>
          <li>as votações nominais do Plenário, com o placar e a posição dos partidos;</li>
          <li>matérias em andamento no Senado;</li>
          <li>notícias do Senado, com link para a fonte;</li>
          <li>as maiores mudanças no ranking e o calendário político;</li>
          <li>um comentário sobre a semana política e o uso da cota parlamentar.</li>
        </Lista>
        <P>
          Os números vêm dos mesmos dados oficiais do site, e o IDS continua sendo uma medida do projeto, não oficial. Se uma edição for retida para
          correção, nada é enviado naquela semana.
        </P>
      </Secao>

      <Secao id="inscricao" titulo="Como a inscrição funciona">
        <ol className="corpo texto-medida mt-3 list-decimal space-y-1.5 pl-5">
          <li>Você informa o e-mail e envia o formulário.</li>
          <li>Enviamos uma mensagem de confirmação. A inscrição ainda não vale.</li>
          <li>Você abre a mensagem, clica no link e, na página que abrir, clica no botão de confirmar. É esse clique que ativa a inscrição.</li>
        </ol>
        <P>
          Se você não confirmar em 7 dias, o link vence e o pedido fica sem efeito. Pedidos de inscrição que ninguém confirmou são apagados depois de
          30 dias.
        </P>
      </Secao>

      <Secao id="cancelar" titulo="Como cancelar">
        <P>
          Toda edição termina com o link <strong>Cancelar inscrição</strong>. Ela abre uma página com um botão de confirmação, e basta um clique. Os
          programas de e-mail que mostram o botão de cancelamento no topo da mensagem também funcionam.
        </P>
        <P>
          Para pedir que o seu e-mail seja apagado da lista, escreva para{' '}
          <a href="mailto:privacidade@observasenado.org" className="ligacao">privacidade@observasenado.org</a>. Veja o que fica guardado na{' '}
          <Link href="/privacidade/" className="ligacao">política de privacidade</Link>.
        </P>
        <p className="ressalva texto-medida mt-6">
          Não usamos a lista para fins político-partidários ou eleitorais e não a compartilhamos. O envio é feito por um provedor de e-mail
          contratado, que recebe só o endereço e a mensagem.
        </p>
      </Secao>
    </>
  )
}
