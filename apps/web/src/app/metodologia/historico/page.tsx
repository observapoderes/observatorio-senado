import type { Metadata } from 'next'
import { redes } from '@/lib/meta'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { Lista } from '@/components/texto'
import { dataCurta } from '@/lib/formato'
import { legislaturaDoBuild } from '@/lib/legislatura-build'
import { caminhoArquivo, legislaturaAnterior, textoTrocaDeLegislatura } from '@/lib/legislatura'

const DESCRICAO =
  'Versões do método de cálculo do IDS, regras do prêmio e correções de dados, da mais recente para a mais antiga, com data, motivo e efeito.'

export const metadata: Metadata = {
  title: 'Histórico de correções e versões | Observatório do Senado',
  description: DESCRICAO,
  alternates: { canonical: '/metodologia/historico/' },
  ...redes('Histórico de correções e versões | Observatório do Senado', DESCRICAO, '/metodologia/historico/', 'article'),
}

interface Entrada {
  id: string
  /** AAAA-MM-DD ou AAAA-MM. */
  data: string
  titulo: string
  /** Só entra o que muda a nota, a posição ou as regras do prêmio. Mudança só de aparência ou de navegação do site fica de fora. */
  tipo: 'Método' | 'Correção' | 'Prêmio'
  mudou: ReactNode
  porque: ReactNode
  efeito: ReactNode
}

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
const quando = (d: string) => (d.length === 7 ? `${MESES[Number(d.slice(5)) - 1]} de ${d.slice(0, 4)}` : dataCurta(d))

// Ordem cronológica inversa. Acrescente a entrada nova no começo da lista.
const ENTRADAS_FIXAS: Entrada[] = [
  {
    id: 'funcoes-sem-data-de-fim',
    data: '2026-12-28',
    titulo: 'Fiscalização: aprimoramento na contagem de funções, a partir da 58ª Legislatura',
    tipo: 'Método',
    mudou: (
      <>
        O ajuste da dimensão <Link href="/metodologia/#fiscalizacao" className="ligacao">Fiscalização</Link> passa a usar mais dois registros do
        Senado para saber se uma função terminou: as participações do senador em cada colegiado e o fim do exercício do mandato. A regra vale a
        partir da 58ª Legislatura, que começa em 1º de fevereiro de 2027.
      </>
    ),
    porque: (
      <>
        O registro de cargos do Senado nem sempre traz a data de fim. Até a 57ª Legislatura, função sem essa data conta como em andamento, mesmo
        quando outro registro indica que ela acabou.
      </>
    ),
    efeito: (
      <>
        A 57ª Legislatura segue até o fim com a regra anterior: as notas, as posições e o prêmio dela não mudam com este aprimoramento. Aplicada a
        ela, a regra nova daria resultado diferente em parte das notas da Fiscalização. Os pesos e a fórmula são os mesmos.
      </>
    ),
  },
  {
    id: 'premio-data-oficial',
    data: '2026-12-22',
    titulo: 'Prêmio: data oficial em 30 de novembro',
    tipo: 'Método',
    mudou: (
      <>
        O prêmio tem data oficial: o último dia de novembro. A edição da legislatura conta os registros do início da legislatura até 30 de
        novembro do último ano inteiro dela (30 de novembro de 2026, na 57ª Legislatura), e as edições anuais, os registros de 1º de janeiro a
        30 de novembro de cada ano. A regra vale para todas as legislaturas. A página do{' '}
        <Link href="/premiacao/" className="ligacao">prêmio</Link> passa a trazer, junto de cada resultado, a distribuição dos premiados por
        partido e a planilha com a nota de cada senador avaliado no período.
      </>
    ),
    porque: (
      <>
        Uma data fixa, igual em toda legislatura e conhecida de antemão, deixa a apuração reproduzível: qualquer pessoa refaz a conta com os
        registros até o mesmo dia.
      </>
    ),
    efeito: (
      <>
        O que for registrado depois da data oficial não entra no prêmio, e os meses de exercício exigidos para concorrer são contados até ela.
        No ranking do site, a marca de quem concorre ao prêmio segue a mesma data, e o arquivo CSV do ranking ganha a coluna meses_ate_premio com
        esse número. O ranking do site continua a ser atualizado até o fim da legislatura e pode ficar diferente do resultado do prêmio. A fórmula, os pesos
        e as categorias não mudaram.
      </>
    ),
  },
  {
    id: 'presenca-em-votacoes',
    data: '2026-12-22',
    titulo: 'Presença em votações',
    tipo: 'Correção',
    mudou: (
      <>
        O cálculo passou a contar como presença a abstenção, a presidência da sessão e o registro &ldquo;Presente, não registrou voto&rdquo;. Antes,
        essas três situações contavam como falta no plenário. Nas comissões, a presença sem voto já contava. O ranking foi recalculado.
      </>
    ),
    porque: (
      <>
        O site descreve a dimensão Participação como presença em votações, mas a conta do plenário só aceitava quem tinha votado. Quem preside a
        sessão, em regra, não vota (art. 51 do Regimento Interno do Senado) e perdia pontos por isso. Eram 5.316 registros de presença sem voto,
        221 de presidência e 36 abstenções na legislatura.
      </>
    ),
    efeito: (
      <>
        Os pesos não mudaram. Mudaram 78 das 81 posições: a maior alta foi de 8,4 pontos e a maior queda, de 7,2. O primeiro lugar passou de
        Flávio Arns (PSB-PR) para Esperidião Amin (PP-SC). A nota cai para quem já votava em quase tudo porque a dimensão compara os senadores
        entre si.
      </>
    ),
  },
  {
    id: 'discursos-e-apartes',
    data: '2026-12-22',
    titulo: 'Contagem de discursos e apartes',
    tipo: 'Correção',
    mudou: (
      <>
        Até 21 de dezembro, a contagem de discursos e apartes estava errada: faltavam discursos e sobravam apartes. O ranking foi recalculado
        com a contagem certa. A contagem agora respeita a janela da legislatura, não repete pronunciamento, e uma falha da fonte interrompe a
        apuração em vez de virar zero.
      </>
    ),
    porque: (
      <>
        Falha nossa na consulta aos dados do Senado. Os discursos e apartes eram pedidos com um parâmetro de data que a API do Senado ignora.
        Vinham só os discursos dos 30 dias finais de cada ano e todos os apartes do histórico, repetidos a cada ano.
      </>
    ),
    efeito: (
      <>
        A fórmula e os pesos não mudaram. A diferença aparece na dimensão Transparência, que vale 12% da nota. Rankings anteriores a 22/12/2026
        não geram variação nem tendência.
      </>
    ),
  },
  {
    id: 'vinte-e-quatro-meses',
    data: '2026-12-22',
    titulo: 'Prazo de 24 meses do prêmio em todo o site',
    tipo: 'Correção',
    mudou: (
      <>
        A página inicial, a metodologia, a aba do prêmio da 57ª Legislatura e o selo &ldquo;fora da disputa do prêmio&rdquo; passam a usar o mínimo de
        24 meses de exercício, o mesmo da apuração dos vencedores.
      </>
    ),
    porque: <>Os textos e selos do site e a apuração dos vencedores usavam prazos diferentes.</>,
    efeito: <>As notas não mudam: a população de referência do cálculo segue em 12 meses de exercício.</>,
  },
  {
    id: 'posicao-unica',
    data: '2026-12-22',
    titulo: 'Posição única, só entre os que concorrem ao prêmio',
    tipo: 'Método',
    mudou: (
      <>
        A posição de cada senador é única: conta só os que concorrem ao prêmio e é igual em qualquer filtro, ordem ou tela. Quem não concorre
        fica sem posição.
      </>
    ),
    porque: <>Quem cita a posição de um senador precisa que ela seja a mesma em qualquer página do site.</>,
    efeito: <>As notas não mudam. A posição passa a contar só os que concorrem ao prêmio.</>,
  },
  {
    id: 'outras-correcoes',
    data: '2026-12-22',
    titulo: 'Outras correções do dia',
    tipo: 'Correção',
    mudou: (
      <Lista className="!mt-0">
        <li>
          Senador sem filiação registrada no Senado aparece como &ldquo;Sem partido&rdquo; no ranking, no perfil, na premiação e na newsletter.
          Antes, o lugar do partido ficava em branco.
        </li>
        <li>
          Painel de voto e consulta pública: a proposição que voltou da Câmara conta uma vez só, e o substitutivo da Câmara fica fora da
          comparação.
        </li>
        <li>
          Newsletter: a cota parlamentar aparecia como gasto do ano e média anual, mas o valor soma a legislatura desde 2023. O texto agora
          informa o período. Quando o ranking anterior tem mais de 10 dias, as variações e as entradas e saídas do exercício trazem a data de
          comparação, em vez de &ldquo;na semana&rdquo;.
        </li>
      </Lista>
    ),
    porque: <>Os textos e a conta do painel não correspondiam ao que os dados mostravam.</>,
    efeito: <>A nota do IDS não muda com estas correções.</>,
  },
  {
    id: 'recalculo-semanal',
    data: '2026-12-20',
    titulo: 'Recálculo semanal do ranking',
    tipo: 'Correção',
    mudou: <>O recálculo de domingo voltou a rodar.</>,
    porque: (
      <>
        A API administrativa do Senado renomeou o endereço do auxílio-moradia e o antigo passou a responder 404, o que interrompia o cálculo
        inteiro. Se esse endereço falhar de novo, o erro fica registrado e o ranking segue com os valores de auxílio-moradia e imóvel funcional
        do último registro.
      </>
    ),
    efeito: <>O auxílio-moradia não compõe o IDS. O que parou foi a atualização semanal do ranking.</>,
  },
  {
    id: 'v5',
    data: '2026-10',
    titulo: 'Método v5: a efetividade mede o avanço comprovado',
    tipo: 'Método',
    mudou: (
      <>
        A efetividade passa a medir avanços comprovados de proposições normativas: deliberação, aprovação no Senado ou destinação à Câmara,
        sanção ou promulgação e transformação em norma. Cada projeto contribui uma vez, pelo maior estágio documentado até a data de corte.
        Requerimentos e indicações continuam na produtividade. A nova escala usa percentis empíricos e mantém o peso de 24% no IDS.
      </>
    ),
    porque: <>Medir o avanço de cada proposição, e não só a quantidade apresentada. A fórmula está em Efetividade, na metodologia.</>,
    efeito: <>A versão do método acompanha cada resultado; rankings de versões diferentes não geram tendências.</>,
  },
  {
    id: 'premio-estados',
    data: '2026-10-19',
    titulo: 'Prêmio: categorias por estado e vencedores ocultos até a apuração',
    tipo: 'Prêmio',
    mudou: (
      <>
        A página do prêmio passou a apresentar só as categorias e as regras, sem vencedores antes da apuração, e ganhou categorias por estado.
      </>
    ),
    porque: <>Os vencedores só podem ser mostrados depois da apuração, e a lista de categorias precisava cobrir cada estado.</>,
    efeito: <>As regras de tempo mínimo seguiram as de setembro: 12 meses para receber nota e 24 para disputar os prêmios.</>,
  },
  {
    id: 'premio-publicado',
    data: '2026-09-22',
    titulo: 'Prêmio Observatório do Senado publicado',
    tipo: 'Prêmio',
    mudou: (
      <>
        O site passou a apresentar o prêmio da 57ª Legislatura, com uma categoria para cada critério do IDS. Pelo texto de setembro, recebia nota
        quem tinha ao menos 12 meses de exercício e disputava os prêmios quem tinha ao menos 24 meses, metade dos 48 meses da legislatura.
      </>
    ),
    porque: <>Anunciar as categorias e as regras antes da apuração.</>,
    efeito: <>Em 22 de dezembro de 2026, o prazo de 24 meses passou a valer também para concorrer em todo o site.</>,
  },
  {
    id: 'v4',
    data: '2026-08',
    titulo: 'Método v4: o ranking passa a avaliar toda a coorte da legislatura',
    tipo: 'Método',
    mudou: (
      <>
        <p>
          A versão 4 troca o universo do ranking: em vez de retratar apenas quem está em exercício hoje, passa a avaliar toda a coorte da 57ª
          Legislatura, os parlamentares que exerceram o mandato em algum momento desde 1º de fevereiro de 2023.
        </p>
        <p className="mt-3">
          Como a legislatura tem um prêmio para os senadores mais bem avaliados, há duas réguas de tempo. Pelo texto
          de agosto, concorria ao prêmio da legislatura quem acumulou ao menos 12 meses de exercício efetivo na 57ª Legislatura. Em 22 de
          dezembro de 2026 o prazo para concorrer passou a ser de 24 meses, metade dos 48 meses. Os demais permanecem
          listados e pontuados, marcados como fora da disputa do prêmio. A distribuição estatística que define a escala de cada dimensão é
          calculada somente sobre quem exerceu ao menos 12 meses, um ano legislativo completo. Todos são medidos por essa mesma distribuição.
        </p>
      </>
    ),
    porque: (
      <>
        Antes, quem deixava o exercício (suplente que devolveu a cadeira ao titular, titular licenciado, renúncia) desaparecia da avaliação,
        levando junto todo o histórico de trabalho. Sete parlamentares nessa situação tinham mais de um ano de mandato cumprido, incluindo casos
        de mais de três anos de exercício. Mandatos de poucas semanas, comprimidos junto à média pelo shrinkage, achatariam o desvio-padrão e
        deslocariam o percentil de todos os demais; por isso a referência estatística usa só quem tem 12 meses ou mais.
      </>
    ),
    efeito: <>Quem exerceu o mandato e saiu continua no ranking, com o selo Fora de exercício.</>,
  },
  {
    id: 'v3',
    data: '2026-05',
    titulo: 'Método v3: ajuste pelo tempo de exercício e status do parlamentar',
    tipo: 'Método',
    mudou: (
      <>
        A versão 3 introduz a regularização bayesiana (shrinkage): cada dimensão é ajustada em função do tempo efetivo de exercício na 57ª Legislatura.
        Também adiciona o conceito de status do parlamentar (titular pleno, titular retornado, suplente efetivo, suplente recente,
        recém-empossado, afastado) e permite filtrar o ranking por cada categoria. A aba &ldquo;Afastados&rdquo; reproduz a lista oficial de
        afastamento do Senado, com motivo e data.
      </>
    ),
    porque: (
      <>
        Parlamentares com mandato curto (suplentes recém-empossados, titulares que retornaram após licença) precisam ser comparáveis aos
        titulares plenos sem sofrer distorção por amostra pequena.
      </>
    ),
    efeito: <>A partir da v4, quem exerceu o mandato e saiu continua no ranking, com o selo Fora de exercício.</>,
  },
]

/** Item 13: a entrada aparece sozinha quando existe legislatura arquivada; a data é o início da corrente. */
async function entradaTrocaDeLegislatura(): Promise<Entrada | null> {
  const todas = await legislaturaDoBuild()
  const anterior = legislaturaAnterior(todas)
  if (!anterior) return null
  const t = textoTrocaDeLegislatura(todas.corrente, anterior)
  return {
    id: 'troca-de-legislatura',
    data: todas.corrente.inicio,
    titulo: 'Troca de legislatura',
    tipo: 'Método',
    mudou: (
      <>
        {t.mudou.antes}
        <Link href={caminhoArquivo(anterior.numero)} className="ligacao">{caminhoArquivo(anterior.numero)}</Link>
        {t.mudou.depois}
      </>
    ),
    porque: <>{t.porque}</>,
    efeito: <>{t.efeito}</>,
  }
}

export default async function HistoricoPage() {
  const troca = await entradaTrocaDeLegislatura()
  const ENTRADAS = troca ? [troca, ...ENTRADAS_FIXAS] : ENTRADAS_FIXAS
  return (
    <>
      <h1 className="titulo-pagina">Histórico de correções e versões</h1>
      <p className="abertura mt-3 max-w-texto">
        Toda mudança no cálculo da nota ou nas regras do prêmio, e todo erro nosso corrigido, entra aqui com a data, o motivo e o efeito. A
        mais recente vem primeiro.
      </p>
      <p className="corpo mt-3 max-w-texto">
        Mudança de aparência ou de navegação do site, que não altera a nota, a posição nem o prêmio, fica de fora. A conta completa está em{' '}
        <Link href="/metodologia/" className="ligacao">Como a nota é calculada</Link>. Para apontar um erro, use{' '}
        <Link href="/contato/#correcoes" className="ligacao">Contestar um dado</Link>.
      </p>

      <nav aria-label="Entradas do histórico" className="secao">
        <h2 className="titulo-bloco mt-2">Nesta página</h2>
        <ul className="corpo mt-3 border-t border-linha">
          {ENTRADAS.map((e) => (
            <li key={e.id} className="flex flex-col gap-x-4 border-b border-linha py-2 sm:flex-row">
              <span className="num text-tinta-2 sm:w-44 sm:shrink-0">{quando(e.data)}</span>
              <a className="ligacao" href={`#${e.id}`}>{e.titulo}</a>
            </li>
          ))}
        </ul>
      </nav>

      <div>
        {ENTRADAS.map((e) => (
          <article key={e.id} id={e.id} className="secao scroll-mt-6" aria-labelledby={`${e.id}-t`}>
            <h2 id={`${e.id}-t`} className="titulo-secao mt-2">{e.titulo}</h2>
            <p className="apoio mt-2 text-tinta-2">
              <time dateTime={e.data}>{quando(e.data)}</time>. {e.tipo}.
            </p>
            <dl className="mt-4 grid gap-x-8 gap-y-5 lg:grid-cols-[10rem_minmax(0,68ch)]">
              <dt className="titulo-bloco">O que mudou</dt>
              <dd className="corpo">{e.mudou}</dd>
              <dt className="titulo-bloco">Por quê</dt>
              <dd className="corpo">{e.porque}</dd>
              <dt className="titulo-bloco">Efeito</dt>
              <dd className="corpo">{e.efeito}</dd>
            </dl>
          </article>
        ))}
      </div>
    </>
  )
}
