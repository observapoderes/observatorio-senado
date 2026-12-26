import type { Metadata } from 'next'
import { redes } from '@/lib/meta'
import Link from 'next/link'
import FotoFundo from '@/components/FotoFundo'
import ConcorrentesHoje from '@/components/premiacao/ConcorrentesHoje'
import ResultadosDivulgados, { AntesDoResultado, ApuracaoFechada, EdicoesIniciais } from '@/components/premiacao/ResultadosDivulgados'
import { Aviso, estiloBotao, Tabela } from '@/components/ui'
import { Lista, P, Secao } from '@/components/texto'
import { dataCurta } from '@/lib/formato'
import { legislaturaCorrenteDoBuild, legislaturaDoBuild } from '@/lib/legislatura-build'
import { MESES_DA_LEGISLATURA, dataOficialDoPremio, dataPorExtenso, haConcorrentes, legislaturaAnterior, premioAntesDoResultado, rotuloLegislatura, textoReguaReferencia } from '@/lib/legislatura'
import { AberturaPremioNovo, ResultadoDaAnterior } from '@/components/premiacao/PremioDepoisDaVirada'
import { descricaoDoResultado, edicaoDivulgadaDa } from '@/lib/premio'
import { edicoesDoBuild } from '@/lib/premio-build'

export async function generateMetadata(): Promise<Metadata> {
  const leg = await legislaturaCorrenteDoBuild()
  // Com o resultado já divulgado na hora do build, título e descrição falam dele: é o que aparece em busca e em prévia de link.
  const divulgada = haConcorrentes(leg) ? edicaoDivulgadaDa(await edicoesDoBuild(leg.numero), leg.numero) : undefined
  const titulo = divulgada ? `Prêmio Observatório do Senado: vencedores da ${rotuloLegislatura(leg)}` : 'Prêmio Observatório do Senado: regras e categorias'
  const descricao = divulgada
    ? descricaoDoResultado(rotuloLegislatura(leg), divulgada)
    : `Regras e categorias do Prêmio Observatório do Senado da ${rotuloLegislatura(leg)}: quem concorre, como o resultado é calculado e a data oficial do prêmio.`
  return {
    title: `${titulo} | Observatório do Senado`,
    description: descricao,
    alternates: { canonical: '/premiacao/' },
    ...redes(titulo, descricao, '/premiacao/', 'website'),
  }
}

/** Regiões do IBGE: espelha REGIOES em apps/worker/src/services/premiacao.ts. */
const REGIOES: { id: string; nome: string; ufs: [string, string][] }[] = [
  { id: 'N', nome: 'Norte', ufs: [['AC', 'Acre'], ['AM', 'Amazonas'], ['AP', 'Amapá'], ['PA', 'Pará'], ['RO', 'Rondônia'], ['RR', 'Roraima'], ['TO', 'Tocantins']] },
  { id: 'NE', nome: 'Nordeste', ufs: [['AL', 'Alagoas'], ['BA', 'Bahia'], ['CE', 'Ceará'], ['MA', 'Maranhão'], ['PB', 'Paraíba'], ['PE', 'Pernambuco'], ['PI', 'Piauí'], ['RN', 'Rio Grande do Norte'], ['SE', 'Sergipe']] },
  { id: 'CO', nome: 'Centro-Oeste', ufs: [['DF', 'Distrito Federal'], ['GO', 'Goiás'], ['MS', 'Mato Grosso do Sul'], ['MT', 'Mato Grosso']] },
  { id: 'SE', nome: 'Sudeste', ufs: [['ES', 'Espírito Santo'], ['MG', 'Minas Gerais'], ['RJ', 'Rio de Janeiro'], ['SP', 'São Paulo']] },
  { id: 'S', nome: 'Sul', ufs: [['PR', 'Paraná'], ['RS', 'Rio Grande do Sul'], ['SC', 'Santa Catarina']] },
]

/** Pesos do IDS: espelha WEIGHTS em apps/worker/src/services/ranking.ts. */
const TEMATICAS: { titulo: string; descricao: string; peso: number }[] = [
  { titulo: 'Produtividade legislativa', descricao: 'Volume de proposições de autoria própria, ponderado por tipo e por mês de exercício.', peso: 0.2 },
  { titulo: 'Efetividade', descricao: 'Avanço comprovado das proposições normativas, ponderado por etapa e tipo, até a data de corte.', peso: 0.24 },
  { titulo: 'Participação', descricao: 'Comparecimento às votações: 60% plenário e 40% comissões.', peso: 0.2 },
  { titulo: 'Fiscalização', descricao: 'Relatorias assumidas por mês de exercício, descontado o peso dos cargos de liderança.', peso: 0.13 },
  { titulo: 'Eficiência da cota (CEAP)', descricao: 'Menor gasto da cota parlamentar por mês, com penalidade sobre a fatia gasta em divulgação.', peso: 0.11 },
  { titulo: 'Transparência e debate', descricao: 'Discursos e apartes em plenário por mês de exercício: atividade pública registrada.', peso: 0.12 },
]

const NORDESTE = REGIOES.find((r) => r.id === 'NE')?.ufs.length
const SUL = REGIOES.find((r) => r.id === 'S')?.ufs.length
const TOTAL_UFS = REGIOES.reduce((n, r) => n + r.ufs.length, 0)
const TOTAL_CATEGORIAS = 1 + REGIOES.length + TOTAL_UFS + TEMATICAS.length

export default async function PremiacaoPage() {
  const todas = await legislaturaDoBuild()
  const leg = todas.corrente
  const anterior = legislaturaAnterior(todas)
  // Começo de legislatura: ninguém tem ainda os meses do prêmio, então não há ranking parcial a mostrar.
  const comeco = !haConcorrentes(leg)
  const oficial = dataOficialDoPremio(leg)
  const mesesPremio = leg.mesesMinPremio
  // O que já foi divulgado até o build entra no HTML. No começo de legislatura a página segue lendo tudo da API.
  const divulgadas = comeco ? {} : { [leg.numero]: await edicoesDoBuild(leg.numero) }
  return (
    <EdicoesIniciais valor={divulgadas}>
      <FotoFundo foto="plenario-teto">
        <h1 className="titulo-pagina">Prêmio Observatório do Senado</h1>
        <p className="abertura mt-3 max-w-texto">
          {TOTAL_CATEGORIAS} categorias para a {rotuloLegislatura(leg)}. Cada uma premia quem lidera um critério numérico, calculado sobre dados abertos
          do Senado. Não há júri, indicação nem voto popular.
        </p>
        {!comeco && (
          <p className="mt-4 text-[15px] leading-6">
            <AntesDoResultado depois="O resultado da legislatura foi divulgado.">O resultado ainda não foi divulgado. Contam os registros até {dataCurta(oficial)}, data oficial do prêmio.</AntesDoResultado>
          </p>
        )}
      </FotoFundo>

      {comeco && <ResultadoDaAnterior />}

      <div className="grid gap-x-10 gap-y-8 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <h2 className="titulo-secao">Situação do resultado</h2>
          {comeco ? (
            <AberturaPremioNovo />
          ) : (
          <AntesDoResultado depois={<ApuracaoFechada />}>
            <P>{premioAntesDoResultado(leg)}</P>
            <ConcorrentesHoje />
          </AntesDoResultado>
          )}
        </div>
        <div className="lg:col-span-5">
          <Aviso titulo={`Quem concorre: ${mesesPremio} meses de exercício`}>
            <p>
              Concorre quem exerceu o mandato por ao menos {mesesPremio} meses na legislatura, metade dos {MESES_DA_LEGISLATURA}, contados até a data
              oficial do prêmio. Os demais seguem com
              nota publicada, fora da disputa. Quem encerrar o mandato antes do fim continua concorrendo se tiver os {mesesPremio}{' '}
              meses.
            </p>
            <p className="mt-3 apoio text-tinta-2">
              A distribuição que serve de referência para as notas considera quem exerceu ao menos {textoReguaReferencia(leg)}.
            </p>
          </Aviso>
        </div>
      </div>

      {comeco ? anterior && <ResultadosDivulgados legislatura={anterior.numero} /> : <ResultadosDivulgados />}

      <Secao id="categorias" titulo="Categorias">
        <P>
          Todas usam o Índice de Desempenho Senatorial (IDS) e suas dimensões. A fórmula está na{' '}
          <Link href="/metodologia/" className="ligacao">metodologia</Link> e o código da apuração está em{' '}
          <Link href="/codigo/" className="ligacao">Código</Link>, para que o resultado possa ser refeito de forma independente.
        </P>
        <Tabela legenda={`${TOTAL_CATEGORIAS} categorias do prêmio, por eixo`} className="mt-4">
          <thead>
            <tr>
              <th scope="col">Eixo</th>
              <th scope="col" className="num">Categorias</th>
              <th scope="col">Quem leva</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">Grande Prêmio</th>
              <td className="num">1</td>
              <td>O maior IDS entre todos os concorrentes, somadas as seis dimensões com seus pesos.</td>
            </tr>
            <tr>
              <th scope="row">Por região</th>
              <td className="num">{REGIOES.length}</td>
              <td>O maior IDS entre os concorrentes dos estados de cada região do IBGE.</td>
            </tr>
            <tr>
              <th scope="row">Por estado</th>
              <td className="num">{TOTAL_UFS}</td>
              <td>O maior IDS entre os concorrentes que representam cada unidade da federação.</td>
            </tr>
            <tr>
              <th scope="row">Por dimensão</th>
              <td className="num">{TEMATICAS.length}</td>
              <td>Quem lidera o critério de cada uma das seis dimensões do IDS, descrito na tabela de dimensões.</td>
            </tr>
          </tbody>
        </Tabela>
        <P>
          Nos prêmios por região e por estado, as notas não são recalculadas dentro do grupo: todos são medidos na mesma régua nacional. O
          número de concorrentes varia entre os grupos: o Nordeste tem {NORDESTE} estados e o Sul, {SUL}. Cada estado tem três cadeiras, mas suplentes que
          assumiram o mandato também concorrem.
        </P>
      </Secao>

      <Secao id="regioes" titulo="Regiões e estados">
        <Tabela legenda="Estados de cada região do IBGE" className="mt-4">
          <thead>
            <tr>
              <th scope="col">Região</th>
              <th scope="col">Estados</th>
            </tr>
          </thead>
          <tbody>
            {REGIOES.map((r) => (
              <tr key={r.id}>
                <th scope="row">{r.nome}</th>
                <td>{r.ufs.map(([uf]) => uf).join(', ')}</td>
              </tr>
            ))}
          </tbody>
        </Tabela>
      </Secao>

      <Secao id="dimensoes" titulo="Categorias por dimensão">
        <P>
          Uma categoria para cada dimensão do IDS, com o peso que ela tem no índice. Os pesos são os mesmos publicados na metodologia e não
          foram ajustados para o prêmio.
        </P>
        <Tabela legenda="Dimensões do IDS e pesos" className="mt-4">
          <thead>
            <tr>
              <th scope="col">Dimensão</th>
              <th scope="col" className="num">Peso</th>
              <th scope="col">O que conta</th>
            </tr>
          </thead>
          <tbody>
            {TEMATICAS.map((c) => (
              <tr key={c.titulo}>
                <th scope="row">{c.titulo}</th>
                <td className="num">{Math.round(c.peso * 100)}%</td>
                <td>{c.descricao}</td>
              </tr>
            ))}
          </tbody>
        </Tabela>
      </Secao>

      <Secao id="regras" titulo="Regras para todas as categorias">
        <Lista>
          <li>
            <strong>Data oficial.</strong> O prêmio conta os registros até o último dia de novembro: {dataPorExtenso(oficial)} na edição da{' '}
            {rotuloLegislatura(leg)} e 30 de novembro de cada ano nas edições anuais. A regra vale para todas as legislaturas.
          </li>
          <li>
            <strong>Desempate.</strong> As notas são publicadas arredondadas, e duas pessoas podem aparecer com a mesma nota no topo de uma
            categoria. Nesse caso vale o valor antes do arredondamento: nas categorias por dimensão, o indicador da própria dimensão (na
            Fiscalização, por exemplo, as relatorias por mês de exercício, com o ajuste por cargos de liderança); nas demais, o IDS. Se ainda
            houver empate, vence o maior IDS, depois quem tem mais meses de exercício e, por último, a ordem alfabética.
          </li>
          <li>
            <strong>Acúmulo.</strong> Um senador pode vencer em mais de um eixo. Nenhuma categoria remove alguém da disputa nas outras.
          </li>
          <li>
            <strong>Partido não conta.</strong> O partido não entra em nenhum critério de cálculo. A distribuição partidária dos
            premiados é publicada com o resultado, para que qualquer viés fique visível.
          </li>
          <li>
            <strong>Critérios públicos.</strong> Os critérios e pesos são públicos e valem igualmente para todos. Mudança de regra fica no <Link href="/metodologia/historico/" className="ligacao">histórico de correções</Link>, com data.
          </li>
        </Lista>
      </Secao>

      <Secao id="limites" titulo="O que o prêmio não mede">
        <P>
          O IDS é um indicador quantitativo de atividade parlamentar. Ele conta atos registrados nas bases oficiais: proposições, votações,
          relatorias, discursos, despesas de cota. Não avalia o mérito, o conteúdo ou as consequências do que foi proposto ou votado, nem
          posições ideológicas.
        </P>
        <P>
          Um número alto significa atividade intensa e regular, não necessariamente boa representação. Um número baixo indica pouca atividade
          registrada, não necessariamente mau desempenho. Trabalho sem registro formal nas bases do Senado, como articulação, atuação em base
          eleitoral e negociação, não entra em nenhuma dimensão.
        </P>
        <P>
          Divergências sobre a escolha dos critérios vão para a{' '}
          <Link href="/metodologia/" className="ligacao">metodologia</Link>. Erro de dado ou de cálculo pode ser verificado no{' '}
          <Link href="/codigo/" className="ligacao">código</Link> e informado em{' '}
          <Link href="/contato/#correcoes" className="ligacao">Contestar um dado</Link>.
        </P>
      </Secao>

      <Secao id="certificado" titulo="Conferir um certificado">
        <P>
          Cada vencedor recebe um certificado com código e QR. No Grande Prêmio, o segundo e o terceiro lugares também recebem. Qualquer pessoa
          pode conferir se o documento foi emitido pelo Observatório.
        </P>
        <div className="mt-4">
          <Link href="/premiacao/verificar/" className={estiloBotao('secundario', 'inline-flex items-center')}>
            Verificar um certificado
          </Link>
        </div>
      </Secao>
    </EdicoesIniciais>
  )
}
