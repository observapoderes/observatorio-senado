import type { Metadata } from 'next'
import Link from 'next/link'
import { Lista, P, Secao } from '@/components/texto'
import { redes } from '@/lib/meta'

const TITULO = 'Política de privacidade | Observatório do Senado'
const DESCRICAO =
  'Quais dados pessoais o Observatório do Senado guarda, para quê, por quanto tempo, quem os processa e como pedir cancelamento ou exclusão.'

export const metadata: Metadata = {
  title: TITULO,
  description: DESCRICAO,
  alternates: { canonical: '/privacidade/' },
  ...redes(TITULO, DESCRICAO, '/privacidade/', 'website'),
}

const EMAIL = 'privacidade@observasenado.org'

/** Itens do que é guardado: o nome na esquerda, o texto na direita. */
const GUARDADO: { nome: string; texto: string }[] = [
  {
    nome: 'E-mail da newsletter',
    texto:
      'Só existe se você se inscrever. Guardamos o endereço, a situação da inscrição (aguardando confirmação, ativa ou cancelada), as datas de pedido, confirmação e cancelamento e um código individual usado nos links de confirmar e cancelar. Serve para enviar a edição semanal e nada mais. O pedido que ninguém confirma é apagado depois de 30 dias. A inscrição ativa fica até você cancelar. Quem cancela continua na base, marcado como cancelado e sem receber mensagens, até pedir a exclusão.',
  },
  {
    nome: 'Controle de abuso',
    texto:
      'Para limitar inscrições repetidas e consultas em excesso, o servidor guarda um código embaralhado (HMAC, com chave secreta) da rede de onde veio o pedido e do e-mail digitado, junto com a hora. Sem a chave secreta, não dá para chegar ao endereço IP nem ao e-mail a partir desse código. Para limitar consultas ao perfil e à cota, a rede de origem fica na memória por cerca de um minuto e não é gravada. O registro com mais de 24 horas é apagado na tentativa seguinte. O IP e o navegador de quem se inscreve não são gravados ao lado do e-mail.',
  },
  {
    nome: 'Registro técnico do servidor',
    texto:
      'A API registra para diagnóstico o caminho acessado, o resultado e o tempo de resposta. Os códigos dos links de confirmação e cancelamento e os e-mails que aparecem em endereços são mascarados antes de gravar.',
  },
  {
    nome: 'Cópias de segurança',
    texto:
      'O banco de dados, que inclui os e-mails da newsletter, é copiado uma vez por dia. Ficam as 14 cópias diárias e as 8 semanais mais recentes no servidor, e as 30 mais recentes em armazenamento em nuvem de terceiro. Cada cópia sai de circulação quando é substituída pelo rodízio.',
  },
  {
    nome: 'Mensagens aos endereços do projeto',
    texto:
      'Quem escreve para os endereços de contato envia nome, e-mail e o texto que quiser. A mensagem fica na caixa de e-mail do projeto e é usada para responder e, quando for uma contestação, para analisar o dado.',
  },
]

export default function PrivacidadePage() {
  return (
    <>
      <h1 className="titulo-pagina">Política de privacidade</h1>
      <p className="abertura mt-3 max-w-texto">
        O Observatório do Senado não tem cadastro, conta de usuário nem publicidade. A única coisa que o site pede de você é um e-mail, se quiser
        receber a newsletter. Aqui está o que fica guardado, por quanto tempo e como apagar.
      </p>

      <Secao id="guardado" titulo="O que fica guardado">
        <ul className="mt-3 border-t border-linha">
          {GUARDADO.map((g) => (
            <li key={g.nome} className="grid gap-x-8 gap-y-1 border-b border-linha py-4 md:grid-cols-[14rem_minmax(0,1fr)]">
              <h3 className="titulo-bloco">{g.nome}</h3>
              <p className="corpo texto-medida">{g.texto}</p>
            </li>
          ))}
        </ul>
        <p className="ressalva texto-medida mt-6">
          As páginas públicas não instalam cookie e não usam Google Analytics nem outra ferramenta de estatística de terceiros. O único dado que o navegador guarda
          é a marca de que você já viu o aviso de novidades da página inicial, no armazenamento local do próprio aparelho; ela não é enviada a servidor
          nenhum.
        </p>
      </Secao>

      <Secao id="responsavel" titulo="Quem responde pelos dados">
        <P>
          O Observatório do Senado é o responsável pelo tratamento. O contato para qualquer assunto de dados pessoais é{' '}
          <a href={`mailto:${EMAIL}`} className="ligacao">{EMAIL}</a>. Tratamos o e-mail com o seu consentimento, dado ao pedir a inscrição e
          confirmado pelo link enviado ao endereço. Você pode retirá-lo a qualquer momento, cancelando a newsletter.
        </P>
        <P>
          Resend e Cloudflare podem processar dados fora do Brasil, conforme as políticas de cada um.
        </P>
      </Secao>

      <Secao id="quem" titulo="Quem processa os dados">
        <Lista>
          <li>
            <strong>Resend</strong>, serviço de envio de e-mail, recebe o endereço de quem se inscreve e o conteúdo de cada mensagem, para entregá-la. Ele
            mantém os próprios registros de entrega, conforme a política dele.
          </li>
          <li>
            <strong>Cloudflare</strong> entrega o site e a API e os protege contra abuso. Como qualquer rede de entrega, ela vê o endereço IP de quem
            acessa e pode manter registros técnicos de segurança, conforme a política dela.
          </li>
          <li>Um serviço de armazenamento em nuvem guarda as cópias de segurança descritas acima.</li>
        </Lista>
        <P>
          O Observatório do Senado <strong>não vende dados pessoais</strong>, não vende nem cede a lista de inscritos e não usa o e-mail para fins
          político-partidários ou eleitorais.
        </P>
      </Secao>

      <Secao id="direitos" titulo="Cancelar e pedir exclusão">
        <P>
          <strong>Cancelar a newsletter:</strong> use o link <em>Cancelar inscrição</em> no fim de qualquer edição e clique no botão de
          confirmação da página que abrir. Você deixa de receber as próximas edições.
        </P>
        <P>
          <strong>Apagar o seu e-mail:</strong> escreva para <a href={`mailto:${EMAIL}`} className="ligacao">{EMAIL}</a> a partir do endereço que
          quer apagar. Removemos o registro da base em uso. As cópias de segurança já feitas deixam de existir conforme o rodízio descrito acima.
        </P>
        <P>
          Pela Lei Geral de Proteção de Dados (Lei nº 13.709/2018), você também pode pedir acesso, correção, anonimização, portabilidade ou
          eliminação dos seus dados pelo mesmo endereço.
        </P>
      </Secao>

      <Secao id="cripto" titulo="Contribuições em criptoativos">
        <P>
          O site não processa contribuições. Quando um endereço público é mostrado na página <Link href="/apoie/" className="ligacao">Apoie</Link>,
          as transações dele podem ser consultadas por qualquer pessoa no explorador da rede. O Observatório não pede conexão de carteira, chave
          privada, frase de recuperação, nome ou e-mail para receber uma contribuição.
        </P>
      </Secao>

      <Secao id="publicos" titulo="Dados públicos parlamentares">
        <P>
          Os dados sobre senadores e mandatos vêm de fontes públicas oficiais do Senado Federal e são de interesse público. Para corrigir um dado
          deles, veja <Link href="/contato/#correcoes" className="ligacao">como contestar</Link>.
        </P>
      </Secao>
    </>
  )
}
