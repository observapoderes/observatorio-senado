import type { Metadata } from 'next'
import { INSTAGRAM } from '@/lib/instagram'
import { redes } from '@/lib/meta'
import Link from 'next/link'
import FotoFundo from '@/components/FotoFundo'
import { estiloBotao } from '@/components/ui'
import { Cod, Externa, Lista, P, Secao } from '@/components/texto'

const DESCRICAO =
  'Como contestar um dado do ranking, onde a correção é publicada e os endereços de e-mail do Observatório do Senado para cada assunto.'

export const metadata: Metadata = {
  title: 'Contato e contestação de dados | Observatório do Senado',
  description: DESCRICAO,
  alternates: { canonical: '/contato/' },
  ...redes('Contato e contestação de dados | Observatório do Senado', DESCRICAO, '/contato/', 'website'),
}

const CORRECOES = 'correcoes@observasenado.org'

const MODELO = [
  'Senador (nome e código da página):',
  'Dado contestado (nome do número e valor mostrado):',
  'Data do ranking (mostrada na página):',
  'O que está certo, segundo a fonte oficial:',
  'Link da fonte oficial:',
].join('\n')

const MAILTO = `mailto:${CORRECOES}?subject=${encodeURIComponent('Contestar um dado')}&body=${encodeURIComponent(MODELO)}`

const OUTROS: { email: string; para: string }[] = [
  { email: 'contato@observasenado.org', para: 'Dúvidas gerais, parcerias, contato institucional e relato de problema no site (informe o endereço da página, o que você fez e o que esperava ver).' },
  { email: 'metodologia@observasenado.org', para: 'Auditoria, sugestões e questionamentos técnicos sobre o cálculo do IDS.' },
  { email: 'imprensa@observasenado.org', para: 'Pedidos de jornalistas e veículos de comunicação.' },
  { email: 'marca@observasenado.org', para: 'Autorização de uso da marca e pedido dos arquivos em outro formato.' },
  { email: 'apoio@observasenado.org', para: 'Dúvidas sobre contribuições em criptoativos e sobre a prestação de contas.' },
  { email: 'privacidade@observasenado.org', para: 'Pedidos sobre dados pessoais e direitos do titular, conforme a LGPD.' },
]

export default function ContatoPage() {
  return (
    <>
      <FotoFundo foto="congresso-cupulas">
        <h1 className="titulo-pagina">Fale com o Observatório</h1>
        <p className="abertura mt-3 max-w-texto">
          Achou um número errado ou quer perguntar sobre o cálculo? Escreva para o endereço do assunto. Correções com fonte oficial vêm primeiro.
        </p>
      </FotoFundo>

      <Secao id="correcoes" titulo="Contestar um dado" className="!mt-0">
        <P>
          Os números do site vêm de dados abertos do Senado ou são calculados a partir deles. Se um valor não bate com a fonte oficial, mande a contestação com o que permite
          conferir:
        </P>
        <Lista>
          <li>o nome do senador e o código dele (aparece no endereço da página do senador);</li>
          <li>o dado contestado, com o valor que o site mostra;</li>
          <li>a data do ranking, que a página informa;</li>
          <li>o valor que você considera certo e o link da fonte oficial onde ele aparece.</li>
        </Lista>
        <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-3">
          <a href={MAILTO} className={estiloBotao('principal', 'inline-flex items-center')}>
            Escrever a contestação
          </a>
          <p className="corpo">
            Ou copie o endereço: <Cod>{CORRECOES}</Cod>
          </p>
        </div>
        <P>
          O botão abre o seu programa de e-mail com o assunto e um roteiro para preencher.
        </P>
        <h3 className="titulo-bloco mt-8">O que acontece depois</h3>
        <P className="!mt-2">
          Cada mensagem é analisada com base nos dados oficiais e nos critérios da{' '}
          <Link href="/metodologia/" className="ligacao">metodologia</Link>. Não há prazo fixo de resposta.
        </P>
        <P>
          Quando o erro é nosso, a correção é publicada e fica registrada, com data, motivo e efeito, no{' '}
          <Link href="/metodologia/historico/" className="ligacao">histórico de correções</Link>. Quando o valor está errado na própria fonte do
          Senado, o site continua mostrando o que a fonte publica, e o pedido de correção precisa ir ao Senado.
        </P>
      </Secao>

      <Secao id="outros" titulo="Outros assuntos">
        <ul className="mt-4 border-t border-linha">
          {OUTROS.map((o) => (
            <li key={o.email} className="grid gap-x-8 gap-y-1 border-b border-linha py-3 md:grid-cols-[18rem_minmax(0,1fr)]">
              <a href={`mailto:${o.email}`} className="ligacao inline-flex min-h-11 items-center break-all md:min-h-0">
                {o.email}
              </a>
              <p className="corpo">{o.para}</p>
            </li>
          ))}
        </ul>
        <p className="ressalva texto-medida mt-6">
          O Observatório é uma iniciativa independente, sem vínculo com o Senado Federal, com partidos ou com o governo. Os endereços acima
          são do projeto, não de gabinetes.
        </p>
      </Secao>

      <Secao id="redes" titulo="Redes sociais">
        <P>
          No Instagram, o Observatório publica em <Externa href={INSTAGRAM.url}>{INSTAGRAM.nome}</Externa>. Para contestar um dado, use o e-mail,
          que recebe o link da fonte.
        </P>
      </Secao>
    </>
  )
}
