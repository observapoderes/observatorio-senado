import type { Metadata } from 'next'
import { redes } from '@/lib/meta'
import Link from 'next/link'
import FotoFundo from '@/components/FotoFundo'
import { Tabela } from '@/components/ui'
import { Bloco, Cod, Externa, Lista, P, Secao } from '@/components/texto'
import { dataCurta } from '@/lib/formato'
import { legislaturaDoBuild } from '@/lib/legislatura-build'
import { MESES_DA_LEGISLATURA, caminhoArquivo, dataOficialDoPremio, dataPorExtenso, legislaturaAnterior, periodoPorExtenso, rotuloLegislatura, textoMetodologiaLegislatura, textoReguaReferencia } from '@/lib/legislatura'
import { ULTIMA_CORRECAO } from '@/lib/novo-site'

const DESCRICAO =
  'Como o Índice de Desempenho Senatorial (IDS) é calculado: seis dimensões, pesos, janela de tempo, fórmulas, fontes e limites da nota.'

export const metadata: Metadata = {
  title: 'Como a nota é calculada | Observatório do Senado',
  description: DESCRICAO,
  alternates: { canonical: '/metodologia/' },
  ...redes('Como a nota é calculada | Observatório do Senado', DESCRICAO, '/metodologia/', 'article'),
}

const DIMENSOES: { nome: string; peso: string; mede: string; ancora: string }[] = [
  { nome: 'Produtividade legislativa', peso: '20%', mede: 'Pontos ponderados por tipo de proposição, por mês ativo', ancora: 'produtividade' },
  { nome: 'Efetividade', peso: '24%', mede: 'Avanço comprovado de proposições normativas (0 a 4 por projeto)', ancora: 'efetividade' },
  { nome: 'Participação', peso: '20%', mede: 'Presença em votações nominais', ancora: 'participacao' },
  { nome: 'Fiscalização', peso: '13%', mede: 'Relatorias por mês, ajustadas por cargos de liderança', ancora: 'fiscalizacao' },
  { nome: 'Eficiência da cota (CEAP)', peso: '11%', mede: 'Gasto mensal com cota parlamentar (escala invertida)', ancora: 'ceap' },
  { nome: 'Transparência e debate', peso: '12%', mede: 'Discursos + 50% dos apartes parlamentares, por mês', ancora: 'peso-e-formula' },
]

const INDICE: [string, string][] = [
  ['objeto', 'Objeto e propósito'],
  ['janela', 'Janela de tempo e quem entra na conta'],
  ['legislatura', 'Começo e fim de legislatura'],
  ['meses-ativos', 'Normalização por meses ativos'],
  ['produtividade', 'Produtividade: peso por tipo de proposição'],
  ['efetividade', 'Efetividade: avanço comprovado'],
  ['fiscalizacao', 'Fiscalização: ajuste por cargos de liderança'],
  ['padronizacao', 'Padronização estatística'],
  ['shrinkage', 'Ajuste pelo tempo de exercício (shrinkage)'],
  ['peso-e-formula', 'Pesos e fórmula de agregação'],
  ['participacao', 'Composição da Participação'],
  ['ceap', 'Cota parlamentar (CEAP)'],
  ['fontes', 'Fontes de dados'],
  ['limitacoes', 'Limitações conhecidas'],
  ['atualizacao', 'Atualização e auditabilidade'],
  ['responsabilidade', 'Responsabilidade editorial'],
  ['independencia', 'Financiamento e independência metodológica'],
]

export default async function MetodologiaPage() {
  const todas = await legislaturaDoBuild()
  const leg = todas.corrente
  const anterior = legislaturaAnterior(todas)
  const tl = textoMetodologiaLegislatura(leg)
  const rotulo = rotuloLegislatura(leg)
  const fim = dataCurta(leg.fim)
  return (
    <>
      <FotoFundo foto="salao-azul">
        <h1 className="titulo-pagina">Como a nota é calculada</h1>
        <p className="abertura mt-3 max-w-texto">
          O Índice de Desempenho Senatorial (IDS) resume em uma nota de 0 a 100 a atividade registrada de cada senador na {rotulo}.
          Esta página traz a conta inteira.
        </p>
        <p className="mt-4 text-[15px] leading-6">
          Método IDS v5. Última correção: {dataCurta(ULTIMA_CORRECAO.data)}, {ULTIMA_CORRECAO.resumo}.{' '}
          <Link href="/metodologia/historico/" className="text-papel underline underline-offset-4">
            Ver o histórico de correções
          </Link>
        </p>
      </FotoFundo>

      <div className="grid gap-x-10 gap-y-8 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <h2 className="titulo-secao">A conta em resumo</h2>
          <P>
            Cada senador recebe seis notas de 0 a 100, uma por dimensão. A nota final é a soma dessas seis notas multiplicadas pelos pesos abaixo.
          </P>
          <Tabela legenda="Seis dimensões do IDS e seus pesos. Total: 100%." className="mt-4">
            <thead>
              <tr>
                <th scope="col">Dimensão</th>
                <th scope="col" className="num">Peso</th>
                <th scope="col" className="hidden sm:table-cell">O que mede</th>
              </tr>
            </thead>
            <tbody>
              {DIMENSOES.map((d) => (
                <tr key={d.nome}>
                  <th scope="row">
                    <a className="ligacao-sutil" href={`#${d.ancora}`}>
                      {d.nome}
                    </a>
                    <span className="mt-0.5 block text-[13px] font-normal leading-[18px] text-tinta-2 sm:hidden">{d.mede}</span>
                  </th>
                  <td className="num">{d.peso}</td>
                  <td className="hidden sm:table-cell">{d.mede}</td>
                </tr>
              ))}
            </tbody>
          </Tabela>
        </div>

        <div className="lg:col-span-5">
          <h2 className="titulo-bloco">Período</h2>
          <p className="corpo mt-2">
            {periodoPorExtenso(leg)}. O ranking da {rotulo} fecha em {fim}: depois dessa data
            ninguém acumula mais meses de exercício.
          </p>
          <h2 className="titulo-bloco mt-6">Quem concorre ao prêmio</h2>
          <p className="corpo mt-2">
            Quem tem ao menos {leg.mesesMinPremio} meses de exercício na legislatura. Os demais ficam na lista, com nota, fora da disputa do prêmio.
          </p>
          <h2 className="titulo-bloco mt-6">O que a nota não mede</h2>
          <p className="corpo mt-2">
            Mérito, conteúdo e consequência do que foi proposto ou votado, posição ideológica e trabalho sem registro nas bases do Senado. A nota
            descreve atividade registrada e não é medida oficial.
          </p>
        </div>
      </div>

      <nav aria-label="Seções desta página" className="secao">
        <h2 className="titulo-bloco mt-2">Nesta página</h2>
        <ol className="corpo mt-3 grid list-decimal gap-x-10 gap-y-1 pl-6 sm:grid-cols-2 lg:grid-cols-3">
          {INDICE.map(([id, titulo]) => (
            <li key={id}>
              <a className="ligacao" href={`#${id}`}>
                {titulo}
              </a>
            </li>
          ))}
        </ol>
        <p className="apoio mt-4 max-w-texto">
          O código da conta está na página{' '}
          <Link href="/codigo/" className="ligacao">
            Código
          </Link>
          , a planilha com todas as notas em{' '}
          <Link href="/dados/" className="ligacao">
            Dados
          </Link>{' '}
          e as mudanças de método em{' '}
          <Link href="/metodologia/historico/" className="ligacao">
            Histórico de correções
          </Link>
          . A versão do método acompanha cada resultado; rankings de versões diferentes não geram tendências.
        </p>
      </nav>

      <Secao id="objeto" titulo="Objeto e propósito">
        <P>
          O Índice de Desempenho Senatorial (IDS) é um indicador composto que sintetiza, em uma escala única de 0 a 100, a atividade parlamentar
          mensurável dos senadores que exerceram o mandato na legislatura. Ele combina seis dimensões complementares, ponderadas conforme sua relevância para o trabalho
          legislativo, e produz um ranking comparativo da coorte que exerceu mandato na {rotulo}.
        </P>
        <P>
          Pesquisadores, jornalistas, cidadãos e os próprios parlamentares podem usar esta página para compreender, replicar e questionar o
          cálculo.
        </P>
      </Secao>

      <Secao id="janela" titulo="Janela de tempo e quem entra na conta">
        <P>
          A análise cobre integralmente a {rotulo}, com início em {dataPorExtenso(leg.inicio)} e término previsto em {dataPorExtenso(leg.fim)}. Para
          cada senador, todos os indicadores brutos (autorias, relatorias, discursos, apartes, votações e gastos com cota parlamentar) são
          acumulados ao longo dessa janela. Na v5, autorias são projetos apresentados dentro dela; projetos de legislaturas anteriores não entram
          como nova produção. No ranking, o corte dos avanços é a data da coleta, limitado a {dataPorExtenso(leg.fim)}. No prêmio, o corte é a data
          oficial: a edição da legislatura conta as autorias e os avanços documentados até {dataPorExtenso(dataOficialDoPremio(leg))}, e a edição
          anual, as autorias apresentadas de 1º de janeiro a 30 de novembro do ano e os avanços documentados até essa data.
        </P>
        <P>
          O ranking avalia toda a coorte da {rotulo}: os parlamentares que exerceram o mandato em algum momento desde {dataPorExtenso(leg.inicio)}, e não só quem está em exercício hoje. Quem deixou o exercício continua listado, com o selo Fora de exercício.
        </P>
        <P>
          Há duas réguas de tempo. Concorre ao prêmio da legislatura quem acumulou ao menos {leg.mesesMinPremio} meses de exercício efetivo, metade dos {MESES_DA_LEGISLATURA} meses.
          Os demais permanecem listados e pontuados, marcados como fora da disputa do prêmio. A distribuição estatística que define a escala de cada
          dimensão é calculada somente sobre quem exerceu ao menos {textoReguaReferencia(leg)}{leg.mesesMinReferencia === 12 ? ', um ano legislativo completo' : ''}: mandatos de poucas semanas, comprimidos
          junto à média pelo shrinkage, achatariam o desvio-padrão e deslocariam o percentil de todos os demais parlamentares. Todos são medidos
          por essa mesma distribuição.
        </P>
        <p className="ressalva texto-medida mt-4">
          A janela de contagem do ranking fecha em {dataPorExtenso(leg.fim)}: encerrada a legislatura, ninguém acumula mais meses. O prêmio conta os
          registros e os meses de exercício até {dataPorExtenso(dataOficialDoPremio(leg))}, data oficial do prêmio, o último dia de novembro.
        </p>
      </Secao>

      <Secao id="legislatura" titulo="Começo e fim de legislatura">
        <P>{tl.p1}</P>
        <P>
          {tl.p2antes}
          <a className="ligacao" href="#shrinkage">{tl.p2link}</a>
          {tl.p2depois}
        </P>
        <P>{tl.p3}</P>
        <P>{tl.p4}</P>
        <P>{tl.p5}</P>
        <P>
          {tl.p6}
          {anterior && (
            <>
              {' '}
              O arquivo da {rotuloLegislatura(anterior)} está em{' '}
              <Link className="ligacao" href={caminhoArquivo(anterior.numero)}>{caminhoArquivo(anterior.numero)}</Link>.
            </>
          )}
        </P>
      </Secao>

      <Secao id="meses-ativos" titulo="Normalização por meses ativos">
        <P>
          A composição do Senado inclui titulares e suplentes que podem assumir o mandato em momentos distintos. Para garantir comparabilidade,
          todos os indicadores cumulativos são divididos pelo número de meses efetivamente em exercício antes da padronização estatística. As
          dimensões Efetividade e Participação já são razões e dispensam normalização temporal adicional.
        </P>
      </Secao>

      <Secao id="produtividade" titulo="Produtividade: peso por tipo de proposição">
        <P>
          O IDS adota pesos convencionais por tipo de proposição como aproximação da complexidade formal. Eles não medem o impacto social de cada
          texto.
        </P>
        <Tabela legenda="Peso de cada tipo de proposição na Produtividade" className="mt-4 max-w-texto">
          <thead>
            <tr>
              <th scope="col">Tipo de proposição</th>
              <th scope="col" className="num">Peso</th>
            </tr>
          </thead>
          <tbody>
            <tr><th scope="row">Proposta de Emenda à Constituição (PEC)</th><td className="num">3,0</td></tr>
            <tr><th scope="row">Projeto de Lei Complementar (PLP)</th><td className="num">2,0</td></tr>
            <tr><th scope="row">Projeto de Lei (PL, PLN, PLS, PLC)</th><td className="num">1,5</td></tr>
            <tr><th scope="row">Projeto de Decreto Legislativo (PDL, PDS)</th><td className="num">1,2</td></tr>
            <tr><th scope="row">Projeto de Resolução (PRS, PRN) e Medida Provisória</th><td className="num">1,0</td></tr>
            <tr><th scope="row">Requerimento (RQS, RQN, REQ)</th><td className="num">0,4</td></tr>
            <tr><th scope="row">Indicação (INC, IND)</th><td className="num">0,2</td></tr>
            <tr><th scope="row">Outros tipos</th><td className="num">0,5</td></tr>
          </tbody>
        </Tabela>
        <P>A produtividade ponderada de cada senador é a soma desses pesos, dividida pelos meses ativos.</P>
      </Secao>

      <Secao id="efetividade" titulo="Efetividade: avanço comprovado">
        <P>
          A unidade é uma proposição normativa: PEC, PLP, PL, PLS, PLC, PLN, PDL, PDS, PRS ou PRN. Requerimentos, indicações e medidas provisórias
          não compõem esta dimensão; a iniciativa de MPV é do Executivo. O estágio é extraído dos campos oficiais de situação, deliberação,
          destino e norma gerada, incluindo o histórico da autuação principal. Cada projeto contribui uma vez, pelo maior estágio documentado até
          a data de corte.
        </P>
        <Tabela legenda="Pontos por maior avanço comprovado" className="mt-4 max-w-texto">
          <thead>
            <tr>
              <th scope="col">Maior avanço comprovado</th>
              <th scope="col" className="num">Pontos</th>
            </tr>
          </thead>
          <tbody>
            <tr><th scope="row">Apresentação ou tramitação sem marco comprovado</th><td className="num">0</td></tr>
            <tr><th scope="row">Parecer favorável aprovado ou matéria pronta ou incluída para deliberação plenária</th><td className="num">1</td></tr>
            <tr><th scope="row">Aprovação no Senado ou destinação à Câmara</th><td className="num">2</td></tr>
            <tr><th scope="row">Envio à sanção ou promulgação</th><td className="num">3</td></tr>
            <tr><th scope="row">Transformação em norma jurídica, inclusive com veto parcial</th><td className="num">4</td></tr>
          </tbody>
        </Tabela>
        <P>
          A aprovação e a remessa à Câmara representam o mesmo patamar e não acumulam pontos. Uma norma recebe 4, não a soma dos estágios
          anteriores. Rejeição, veto total ou arquivamento não são novas conquistas, mas preservam avanços anteriores comprovados. Encaminhar à
          promulgação ainda não comprova que a norma foi promulgada. Textos genéricos, requerimentos incidentais e registros sem data não
          acrescentam pontos.
        </P>
        <Bloco rotulo="Fórmula da efetividade">{`p_j = maior etapa comprovada do projeto j (0 a 4)
E = soma(peso_tipo_j × p_j) / (4 × soma(peso_tipo_j))
n_efetivo = soma(peso_tipo_j)² / soma(peso_tipo_j²)
E_ajustado = (n_efetivo × E + 12 × média_referência) / (n_efetivo + 12)`}</Bloco>
        <P>
          E fica entre 0 e 1: é o avanço médio ponderado, não a taxa de conversão em lei. A quantidade efetiva desconta a concentração em tipos
          de peso elevado. A referência é a média de E dos elegíveis com propostas normativas. Sem propostas normativas, a nota de efetividade é
          zero. O ajuste é uma regularização descritiva; não estima probabilidade causal nem intervalo de confiança. Requerimentos e indicações
          continuam na Produtividade. A nova escala usa percentis empíricos e mantém o peso de 24% no IDS.
        </P>
        <P>
          O método se inspira na avaliação por etapas do{' '}
          <Externa href="https://thelawmakers.org/methodology">Center for Effective Lawmaking</Externa>, mas não reproduz seu índice: o IDS mede a
          proporção de avanço da carteira, mantém produtividade separada e não classifica a importância substantiva das leis. Os incrementos
          iguais são uma escolha explícita, não pesos cientificamente ótimos. A auditoria compara alternativas que valorizam mais a norma final
          ou os estágios intermediários, outros valores de regularização e pesos iguais por tipo, seguindo a recomendação de sensibilidade da{' '}
          <Externa href="https://www.oecd.org/en/publications/handbook-on-constructing-composite-indicators-methodology-and-user-guide_9789264043466-en.html">
            OCDE/JRC
          </Externa>
          .
        </P>
        <P>
          Na auditoria de 29/10/2026, a coleta cobriu 107 parlamentares e 13.915 proposições distintas. Entre os 82 elegíveis, as alternativas
          tiveram correlação de Spearman entre 0,9496 e 0,9989 com a escala adotada, mas alteraram algumas posições em até 25 lugares na
          efetividade. Portanto, o ranking é sensível às escolhas de pesos, mesmo com correlação agregada alta. Veja a{' '}
          <a className="ligacao" href="/codigo/docs/METODOLOGIA_IDS_v5.md/">análise completa</a> e o{' '}
          <a className="ligacao" href="/codigo/docs/IDS_v5_AUDITORIA_2026-10-29.json/">relatório da auditoria</a>.
        </P>
      </Secao>

      <Secao id="fiscalizacao" titulo="Fiscalização: ajuste por cargos de liderança">
        <P>
          Relatorias são distribuídas predominantemente pela presidência das comissões. Líderes partidários, presidentes de comissão e membros da
          Mesa Diretora tendem a acumular relatorias por força do cargo, não por mérito legislativo. Para neutralizar esse viés estrutural, a
          dimensão de Fiscalização aplica um fator de ajuste:
        </P>
        <Bloco rotulo="Fórmula da fiscalização">{`fiscalização = (relatorias / meses ativos) × 1 / (1 + 0,3 · cargos)`}</Bloco>
        <P>
          Onde <Cod>cargos</Cod> soma 1 por função em andamento e 0,4 por função já encerrada na legislatura (lideranças, presidências,
          vice-presidências, mesas e secretarias). Com uma presidência em andamento, a taxa de relatorias é multiplicada por cerca de 0,77; com
          duas, por 0,63.
        </P>
        <P>
          O registro do Senado nem sempre informa quando uma função terminou. Até a 57ª Legislatura, função sem data de fim conta como em
          andamento, inclusive no prêmio. A partir da 58ª Legislatura, ela também conta como encerrada quando o Senado mostra que o senador já
          deixou o colegiado ou o exercício do mandato.
        </P>
      </Secao>

      <Secao id="padronizacao" titulo="Padronização estatística">
        <P>
          A efetividade v5 usa percentil empírico: 100 × (quantidade abaixo + metade dos empates) / tamanho da referência. Assim, não pressupõe
          distribuição normal e não apaga resultados legítimos quando há muitos zeros. Se todos os valores de referência forem zero, a dimensão
          vale zero.
        </P>
        <P>
          Nas outras cinco dimensões, a escala de 0 a 100 usa o método z-score → CDF normal. Para cada dimensão calcula-se a média e o
          desvio-padrão da distribuição, e cada senador recebe uma transformação da distância à média, que não é um percentil observado quando os
          dados não seguem uma distribuição normal:
        </P>
        <Lista>
          <li>Nota 50: valor na média da distribuição de referência.</li>
          <li>Nota 84: um desvio-padrão acima da média.</li>
          <li>Nota 98: dois desvios-padrão acima da média.</li>
        </Lista>
        <P>
          Se mais da metade dos senadores de referência tiver exatamente o mesmo valor numa dessas cinco dimensões, ela vale zero para todos: a
          escala não teria como distinguir ninguém.
        </P>
      </Secao>

      <Secao id="shrinkage" titulo="Ajuste pelo tempo de exercício (shrinkage)">
        <P>
          Cada dimensão é ajustada em função do tempo efetivo de exercício na {rotulo}, com regularização bayesiana (shrinkage). Assim,
          parlamentares com mandato curto, como suplentes recém-empossados e titulares que retornaram após licença, ficam comparáveis aos
          titulares plenos sem distorção por amostra pequena. Para cada dimensão (taxa = numerador / mesesAtivos), calcula-se:
        </P>
        <Bloco rotulo="Fórmula do shrinkage">{`taxa_ajustada = (numerador + media_grupo × K) / (mesesAtivos + K)
K = 12  // 1 ano legislativo`}</Bloco>
        <P>
          O peso da observação é meses/(meses + 12): com 30 meses, cerca de 71%; com 1 mês, cerca de 8%. K = 12 é um parâmetro de regularização,
          não uma constante universal. Na efetividade v5, a unidade do ajuste é a quantidade de propostas, conforme a fórmula acima, e não o
          tempo de mandato. O valor bruto (sem shrinkage) também é gravado em <Cod>idsTotalBruto</Cod> para auditoria.
        </P>
      </Secao>

      <Secao id="peso-e-formula" titulo="Pesos e fórmula de agregação">
        <P>
          Os pesos das seis dimensões estão na tabela no começo da página. Total: 100%. Os pesos expressam escolhas metodológicas do
          Observatório; não são estimativas de importância causal nem possuem validação universal. Foram mantidos na revisão da v5 para isolar a
          mudança de efetividade.
        </P>
        <Bloco rotulo="Fórmula do IDS">{`IDS = 0,20 · Produtividade
    + 0,24 · Efetividade
    + 0,20 · Participação
    + 0,13 · Fiscalização
    + 0,11 · CEAP
    + 0,12 · Transparência`}</Bloco>
      </Secao>

      <Secao id="participacao" titulo="Composição da Participação">
        <P>A presença do senador é medida em duas frentes complementares:</P>
        <Lista>
          <li>Plenário: percentual de votações nominais do Plenário do Senado em que o senador estava presente (peso 60%).</li>
          <li>Comissões: o mesmo percentual nas votações de comissões permanentes, temporárias e CPIs (peso 40%).</li>
        </Lista>
        <P>
          Conta como presença votar Sim ou Não, votar em votação secreta, abster-se, presidir a sessão e estar presente sem registrar voto. Quem
          preside a sessão, em regra, não vota (art. 51 do Regimento Interno do Senado). Não contam falta, licença, missão oficial e atividade
          parlamentar fora do plenário, mesmo quando justificadas: a votação entra no total e o senador fica sem a presença.
        </P>
        <P>
          Quem não teve nenhuma votação de comissão no período não é tratado como ausente: os 40% repetem a taxa de presença do Plenário.
        </P>
        <P>
          As comissões entram porque grande parte do trabalho legislativo, inclusive a aprovação terminativa de projetos, ocorre fora do
          plenário.
        </P>
      </Secao>

      <Secao id="ceap" titulo="Cota parlamentar (CEAP)">
        <P>
          A Cota para o Exercício da Atividade Parlamentar dos Senadores (CEAPS, aqui chamada de CEAP) não é apenas o gasto total invertido: considera também a composição do gasto. As despesas são desagregadas em
          cinco categorias:
        </P>
        <Lista>
          <li>Divulgação da atividade parlamentar</li>
          <li>Escritório de apoio (aluguel, material de consumo)</li>
          <li>Locomoção (passagens, combustíveis, hospedagem)</li>
          <li>Consultoria, assessoria e pesquisa</li>
          <li>Outros</li>
        </Lista>
        <P>O gasto por mês é dividido por um fator que depende da parte da cota gasta com divulgação:</P>
        <Bloco rotulo="Fórmula da moderação por divulgação">{`fator = 1 − 0,6 × (gasto_divulgação / gasto_total)`}</Bloco>
        <P>
          Quando a divulgação é zero, o fator vale 1 (sem penalidade); quando equivale a 50% da cota, o fator cai para 0,7 e o gasto conta como
          1,43 vez o valor real; quando concentra 100%, o fator cai para 0,4. Quanto maior a parte da cota gasta com divulgação, menor a nota do senador na dimensão CEAP.
        </P>
      </Secao>

      <Secao id="fontes" titulo="Fontes de dados">
        <Lista>
          <li>
            <Externa href="https://legis.senado.leg.br/dadosabertos">API Dados Abertos do Senado (LEGIS)</Externa>: autorias (<Cod>/processo</Cod>),
            relatorias, votações nominais, discursos, apartes, lideranças e cargos.
          </li>
          <li>
            <Externa href="https://adm.senado.gov.br/adm-dadosabertos">API Administrativa do Senado (ADM)</Externa>: despesas da cota
            parlamentar (<Cod>/despesas_ceaps</Cod>), auxílio-moradia e imóvel funcional.
          </li>
        </Lista>
      </Secao>

      <Secao id="limitacoes" titulo="Limitações conhecidas">
        <Lista>
          <li>
            <strong>Tempo de tramitação.</strong> Projetos novos tiveram menos tempo para avançar. O corte impede usar fatos futuros, mas não
            elimina essa diferença de oportunidade; comparar anos diferentes exige cautela.
          </li>
          <li>
            <strong>Autoria e contexto.</strong> A coautoria registrada recebe crédito integral. Isso não permite atribuir o resultado
            exclusivamente a um senador. Maioria, liderança, pauta e decisões da Câmara e do Executivo influenciam o avanço; a efetividade não
            ajusta causalmente esses fatores.
          </li>
          <li>
            <strong>Cobertura.</strong> Conteúdo incorporado a outro projeto não é inferido automaticamente. O histórico oficial pode ser
            incompleto; ausência de evidência não prova ausência de trabalho. O método conserva marcos de aprovação mesmo se houver posterior
            arquivamento ou veto.
          </li>
          <li>
            <strong>Auxílio-moradia.</strong> A API expõe apenas o status corrente. O benefício aparece no perfil individual, mas não compõe o
            IDS.
          </li>
          <li>
            <strong>Mérito e volume.</strong> O IDS mede atividade quantificável; não avalia mérito, conteúdo ou relevância política das
            proposições.
          </li>
          <li>
            <strong>Comissões.</strong> As votações em comissões valem 40% da Participação.
          </li>
          <li>
            <strong>Independência partidária.</strong> O IDS não mede coerência com a orientação da bancada.
          </li>
          <li>
            <strong>Comparabilidade entre legislaturas.</strong> O ranking é válido apenas no escopo da {rotulo}.
          </li>
        </Lista>
      </Secao>

      <Secao id="atualizacao" titulo="Atualização e auditabilidade">
        <P>
          O processamento integral é executado uma vez por semana (domingo às 03:00 UTC) e armazenado em base de dados para garantir resposta
          instantânea às consultas. O código-fonte completo, incluindo o algoritmo de cálculo e a análise da v5, está disponível na página{' '}
          <Link href="/codigo/" className="ligacao">Código</Link> para escrutínio independente. Falha de coleta das autorias impede publicar uma
          nova apuração parcial. Edições já aprovadas conservam seu resultado e sua versão de metodologia.
        </P>
        <P>
          O ranking da {rotulo} fecha em {fim}. Correções e mudanças de método ficam registradas, com data, no{' '}
          <Link href="/metodologia/historico/" className="ligacao">histórico de correções</Link>.
        </P>
      </Secao>

      <Secao id="responsabilidade" titulo="Responsabilidade editorial">
        <P>
          Esta plataforma é uma iniciativa cidadã independente, sem vínculo institucional com o Senado Federal ou qualquer partido político. As
          análises aqui apresentadas refletem exclusivamente os indicadores quantitativos descritos nesta metodologia. Quem faz o projeto e por
          que a conta é publicada inteira está em <Link href="/sobre/" className="ligacao">Sobre o projeto</Link>.
        </P>
      </Secao>

      <Secao id="independencia" titulo="Financiamento e independência metodológica">
        <P>
          O financiamento voluntário da plataforma não interfere no cálculo do IDS. A metodologia é documentada publicamente, o código-fonte é
          aberto e os dados utilizados são obtidos de bases oficiais.
        </P>
        <P>
          Apoios financeiros, patrocínios ou contribuições não conferem qualquer influência sobre pesos, critérios, rankings, resultados
          individuais, classificações ou interpretações apresentadas pela plataforma. Saiba mais em{' '}
          <Link href="/transparencia/" className="ligacao">Transparência financeira</Link> e{' '}
          <Link href="/apoie/" className="ligacao">Apoie o projeto</Link>.
        </P>
      </Secao>
    </>
  )
}
