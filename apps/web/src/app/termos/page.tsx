import type { Metadata } from 'next'
import Link from 'next/link'
import { P, Secao } from '@/components/texto'
import { redes } from '@/lib/meta'

const TITULO = 'Termos de uso | Observatório do Senado'
const DESCRICAO = 'O que o IDS mede e não mede, como pedir correção, como usar e citar o conteúdo e os limites de responsabilidade do projeto.'

export const metadata: Metadata = {
  title: TITULO,
  description: DESCRICAO,
  alternates: { canonical: '/termos/' },
  ...redes(TITULO, DESCRICAO, '/termos/', 'website'),
}

export default function TermosPage() {
  return (
    <>
      <h1 className="titulo-pagina">Termos de uso</h1>
      <p className="abertura mt-3 max-w-texto">
        Os dados do Observatório do Senado são calculados automaticamente a partir de fontes públicas oficiais do Senado Federal, por código
        auditável e metodologia documentada publicamente.
      </p>

      <Secao id="natureza" titulo="Natureza do indicador">
        <P>
          O Índice de Desempenho Senatorial (IDS) é um indicador quantitativo e comparativo de atividade parlamentar mensurável. Ele{' '}
          <strong>não representa juízo definitivo</strong> sobre mérito político, qualidade moral, ideologia, honestidade, intenção ou relevância
          substantiva da atuação parlamentar.
        </P>
      </Secao>

      <Secao id="correcoes" titulo="Correções e revisão">
        <P>
          Erros, divergências ou imprecisões nos dados podem ser comunicados pelos usuários e são analisados com base em evidências, dados oficiais
          e critérios metodológicos públicos. Veja{' '}
          <Link href="/contato/#correcoes" className="ligacao">como contestar um dado</Link> ou escreva para{' '}
          <a href="mailto:correcoes@observasenado.org" className="ligacao">correcoes@observasenado.org</a>.
        </P>
      </Secao>

      <Secao id="independencia" titulo="Independência institucional">
        <P>
          Esta plataforma não tem vínculo institucional com o Senado Federal, partidos políticos, mandatos parlamentares, campanhas eleitorais ou
          grupos de interesse.
        </P>
      </Secao>

      <Secao id="uso" titulo="Uso dos dados">
        <P>
          O conteúdo do Observatório do Senado pode ser livremente utilizado, citado e republicado para fins jornalísticos, acadêmicos, cívicos e
          educacionais, mediante atribuição ao Observatório. O código necessário para auditar a metodologia e o funcionamento da plataforma está
          no GitHub e em pacote para baixar: <Link href="/codigo/" className="ligacao">consultar o código auditável</Link>. A página{' '}
          <Link href="/dados/" className="ligacao">Dados</Link> traz a planilha e a forma de citar.
        </P>
        <P>
          A marca do Observatório do Senado (símbolo e assinaturas) não está incluída nessa permissão geral. As condições de uso, os casos que
          dispensam autorização e o endereço para pedi-la estão em <Link href="/marca/#uso" className="ligacao">Identidade visual</Link>.
        </P>
      </Secao>

      <Secao id="responsabilidade" titulo="Limitação de responsabilidade">
        <P>
          O projeto se compromete com a melhor diligência técnica possível na coleta e no processamento dos dados, mas não se responsabiliza por
          decisões tomadas exclusivamente com base nas informações aqui apresentadas, tampouco por indisponibilidades técnicas decorrentes de fontes
          externas.
        </P>
      </Secao>
    </>
  )
}
