import { legislaturaDoBuild } from '@/lib/legislatura-build'
import {
  caminhoCsv, dataDoFechamento, fraseDadosPlanilhaFinal, fraseDadosSemNota, legislaturaAnterior, rotuloLegislatura, textoLinkPlanilhaFinal,
} from '@/lib/legislatura'
import type { Metadata } from 'next'
import { redes } from '@/lib/meta'
import Link from 'next/link'
import FotoFundo from '@/components/FotoFundo'
import { estiloBotao, Tabela } from '@/components/ui'
import { Bloco, Cod, Externa, Lista, P, Secao } from '@/components/texto'
import { COLUNAS_DADOS, colunasDados } from '@/lib/dados'

const API = process.env.NEXT_PUBLIC_API_URL ?? 'https://api.observasenado.org'
const API_PUBLICA = 'https://api.observasenado.org'

const DESCRICAO = `Baixe a planilha do ranking do IDS, veja o dicionário das ${COLUNAS_DADOS.length} colunas, as rotas públicas da API, as fontes do Senado e como citar os dados.`

export const metadata: Metadata = {
  title: 'Dados do ranking: planilha e API | Observatório do Senado',
  description: DESCRICAO,
  alternates: { canonical: '/dados/' },
  ...redes('Dados do ranking: planilha e API | Observatório do Senado', DESCRICAO, '/dados/', 'website'),
}

const ROTAS: [string, string][] = [
  ['/api/ranking.csv', 'A planilha do ranking, com uma linha por senador.'],
  ['/api/ranking', 'O ranking em JSON. Aceita uf, partido, bloco, status, meses_min e ordenar na busca.'],
  ['/api/ranking/meta', 'Partidos, estados, blocos, filtros e a data do último cálculo.'],
  ['/api/senador/{codigo}', 'Um senador: nota, dimensões, posição e os números da conta.'],
  [
    '/api/senador/{codigo}/{recurso}',
    'Detalhe de um senador. Recursos: perfil, autorias, relatorias, votacoes, comissoes, cargos, discursos, apartes e despesas.',
  ],
  ['/api/ceap/{codigo}?ano=2026', 'Gasto mensal da cota parlamentar de um senador em um ano.'],
  ['/api/consulta-publica', 'Voto dos senadores diante do resultado da consulta pública do e-Cidadania.'],
  ['/api/premiacao/edicoes/{edicao}/ranking.csv', 'A planilha do resultado de uma edição divulgada do prêmio (por exemplo, leg57): o ranking do período da edição, com as mesmas colunas.'],
  ['/api/premiacao/verificar/{codigo}', 'Situação e dados de um certificado do prêmio.'],
  ['/health', 'Estado da API e datas do último ranking e da última consulta pública.'],
]

const EXEMPLO_RANKING = `GET ${API_PUBLICA}/api/ranking?uf=PR

{
  "total": 3,
  "computedAt": "2026-12-22T10:44:39.772Z",
  "metodologiaVersao": "v5",
  "concorrentes": 81,
  "data": [
    {
      "senadorCod": "345",
      "nome": "Flávio Arns",
      "partido": "PSB",
      "uf": "PR",
      "posicao": 1,
      "concorrePremio": true,
      "emExercicio": true,
      "eleitoEm": 2018,
      "idsTotal": 77.4,
      "dimProdutividade": 75,
      "dimEfetividade": 84.8,
      ...
    },
    ...
  ]
}`

const EXCEL = `Dados > De Texto/CSV
Origem do arquivo: 65001: Unicode (UTF-8)
Delimitador: Ponto e vírgula`

const R = `url <- "${API_PUBLICA}/api/ranking.csv"
d <- read.csv2(url, fileEncoding = "UTF-8-BOM")
head(d[, c("posicao", "nome", "uf", "ids")])`

const PYTHON = `import pandas as pd

url = "${API_PUBLICA}/api/ranking.csv"
df = pd.read_csv(url, sep=";", decimal=",", encoding="utf-8-sig")
print(df[["posicao", "nome", "uf", "ids"]].head())`

const citacao = (rotulo: string) => `Observatório do Senado. Índice de Desempenho Senatorial, ${rotulo} (método v5).
Planilha do ranking, calculada em DD/MM/AAAA. https://observasenado.org/dados/.
Acesso em DD/MM/AAAA.`

export default async function DadosPage() {
  const todas = await legislaturaDoBuild()
  const leg = todas.corrente
  const rotulo = rotuloLegislatura(leg)
  const anterior = legislaturaAnterior(todas)
  const colunas = colunasDados({ legislatura: leg.numero, fase: leg.fase, mesesMinPosicao: leg.mesesMinPosicao, mesesMinPremio: leg.mesesMinPremio })
  const fechamento = anterior ? dataDoFechamento(anterior) : null
  return (
    <>
      <FotoFundo foto="congresso-cupulas">
        <h1 className="titulo-pagina">Dados do ranking</h1>
        <p className="abertura mt-3 max-w-texto">
          Uma planilha com a nota de cada senador da {rotulo}, as seis dimensões e os números que entram na conta. Traz os mesmos números
          das páginas do site.
        </p>
        {!leg.publicaNota && <p className="apoio mt-3 max-w-texto">{fraseDadosSemNota(leg)}</p>}
        <div className="mt-5">
          <a href={`${API}${caminhoCsv(leg.numero)}`} download={`ranking-ids-leg${leg.numero}.csv`} className={estiloBotao('principal', 'inline-flex items-center')}>
            Baixar planilha
          </a>
        </div>
      </FotoFundo>

      <nav aria-label="Seções desta página">
        <ul className="corpo flex flex-wrap gap-x-6 gap-y-1">
          {[
            ['planilha', 'Como abrir a planilha'],
            ['colunas', 'Colunas'],
            ['api', 'API'],
            ['fontes', 'Fontes do Senado'],
            ['licenca', 'Licença'],
            ['citar', 'Como citar'],
          ].map(([id, titulo]) => (
            <li key={id}>
              <a className="ligacao" href={`#${id}`}>{titulo}</a>
            </li>
          ))}
        </ul>
      </nav>

      {anterior && (
        <Secao id="anterior" titulo="Legislatura anterior">
          {anterior.status === 'encerrada' && fechamento && anterior.csvSha256 && (
            <>
              <P>{fraseDadosPlanilhaFinal(anterior, fechamento)}</P>
              <p className="mt-2 break-all"><Cod>{anterior.csvSha256}</Cod></p>
            </>
          )}
          <p className="mt-3">
            <a href={`${API}${caminhoCsv(anterior.numero)}`} download={`ranking-ids-leg${anterior.numero}.csv`} className="ligacao">
              {anterior.status === 'encerrada' ? textoLinkPlanilhaFinal(anterior) : `Baixar a planilha da ${rotuloLegislatura(anterior)}, em fechamento (CSV)`}
            </a>
          </p>
        </Secao>
      )}

      <Secao id="planilha" titulo="Como abrir a planilha">
        <P>
          O arquivo <Cod>ranking-ids.csv</Cod> vem em UTF-8 com marca de ordem de bytes (BOM), separado por ponto e vírgula, com vírgula decimal
          e quebra de linha CRLF. Tem uma linha por senador da coorte da {rotulo}, ordenada por posição; quem não concorre ao prêmio vem
          depois, sem posição. Campo sem valor fica vazio. Texto que começa com <Cod>=</Cod>, <Cod>+</Cod>, <Cod>-</Cod> ou <Cod>@</Cod> ganha um
          apóstrofo na frente, por segurança em planilhas. A coluna <Cod>data_ranking</Cod> diz quando o ranking foi calculado.
        </P>
        <P>
          Esta planilha acompanha o ranking do site, que segue atualizado. O resultado do prêmio conta os registros até a data oficial e tem
          planilha própria, com as mesmas colunas, na <Link href="/premiacao/" className="ligacao">página do prêmio</Link>.
        </P>

        <h3 className="titulo-bloco mt-6">Excel</h3>
        <P className="!mt-2">
          Em um Excel configurado em português, o duplo clique no arquivo costuma abrir com acentos e colunas certos. Se algo sair trocado, abra
          por este caminho:
        </P>
        <Bloco rotulo="Passos no Excel">{EXCEL}</Bloco>

        <h3 className="titulo-bloco mt-6">LibreOffice Calc</h3>
        <P className="!mt-2">
          Use Arquivo, Abrir. Na janela de importação de texto, escolha o conjunto de caracteres Unicode (UTF-8) e marque Ponto e vírgula como
          separador. Para que valores como 77,4 sejam lidos como número, o idioma do documento deve ser Português (Brasil), ou marque Detectar
          números especiais.
        </P>

        <h3 className="titulo-bloco mt-6">R</h3>
        <Bloco rotulo="Código em R">{R}</Bloco>

        <h3 className="titulo-bloco mt-6">Python</h3>
        <Bloco rotulo="Código em Python">{PYTHON}</Bloco>
        <p className="apoio texto-medida mt-2 text-tinta-2">
          Os valores sim e nao, nas colunas concorre_premio e em_exercicio, são escritos sem acento.
        </p>
      </Secao>

      <Secao id="colunas" titulo="Colunas da planilha">
        <P>São {colunas.length} colunas, na ordem do arquivo.</P>
        <Tabela legenda={`Dicionário das ${colunas.length} colunas de ranking-ids.csv`} className="mt-4">
          <thead>
            <tr>
              <th scope="col" className="prende">Coluna</th>
              <th scope="col" className="hidden sm:table-cell">Tipo</th>
              <th scope="col">O que traz</th>
            </tr>
          </thead>
          <tbody>
            {colunas.map((c) => (
              <tr key={c.chave}>
                <th scope="row" className="prende">
                  <Cod>{c.chave}</Cod>
                </th>
                <td className="hidden whitespace-nowrap sm:table-cell">{c.tipo}</td>
                <td className="min-w-[16rem]">{c.descricao}</td>
              </tr>
            ))}
          </tbody>
        </Tabela>
      </Secao>

      <Secao id="api" titulo="API pública">
        <P>
          O site lê estas rotas. Elas são abertas, de leitura, sem cadastro nem chave. O endereço base é{' '}
          <Cod>{API_PUBLICA}</Cod>.
        </P>
        <Tabela legenda="Rotas públicas da API" className="mt-4">
          <thead>
            <tr>
              <th scope="col">Rota (GET)</th>
              <th scope="col">O que devolve</th>
            </tr>
          </thead>
          <tbody>
            {ROTAS.map(([rota, texto]) => (
              <tr key={rota}>
                <th scope="row" className="whitespace-nowrap font-normal">
                  <Cod>{rota}</Cod>
                </th>
                <td>{texto}</td>
              </tr>
            ))}
          </tbody>
        </Tabela>
        <p className="corpo texto-medida mt-4">Exemplo de resposta, abreviado:</p>
        <Bloco rotulo="Exemplo de resposta de /api/ranking">{EXEMPLO_RANKING}</Bloco>
        <P>
          O campo <Cod>posicao</Cod> é o mesmo em toda rota: conta só os senadores que concorrem ao prêmio (<Cod>concorrentes</Cod>) e vale para
          qualquer filtro. Para quem não concorre, vem <Cod>null</Cod>.
        </P>
        <h3 className="titulo-bloco mt-6">Limite de uso</h3>
        <Lista className="!mt-2">
          <li>
            As rotas <Cod>/api/senador</Cod> e <Cod>/api/ceap</Cod> aceitam até 120 pedidos por minuto de cada endereço de rede. Acima disso a
            resposta é 429, com <Cod>Retry-After: 60</Cod>.
          </li>
          <li>
            A verificação de certificado aceita até 60 consultas por hora de cada endereço de rede. Acima disso a resposta é 429.
          </li>
          <li>
            O ranking muda uma vez por semana. Para uma análise completa, baixe a planilha em vez de pedir um senador por vez.
          </li>
        </Lista>
      </Secao>

      <Secao id="fontes" titulo="Fontes do Senado">
        <P>
          Os números vêm de dados abertos do Senado Federal. A <Link href="/metodologia/#fontes" className="ligacao">metodologia</Link> diz qual
          informação sai de cada fonte.
        </P>
        <Lista>
          <li>
            Dados Abertos do Senado, área legislativa (LEGIS):{' '}
            <Externa href="https://legis.senado.leg.br/dadosabertos">legis.senado.leg.br/dadosabertos</Externa>. Autorias, relatorias, votações,
            discursos, apartes, lideranças e cargos.
          </li>
          <li>
            Dados Abertos do Senado, área administrativa (ADM):{' '}
            <Externa href="https://adm.senado.gov.br/adm-dadosabertos">adm.senado.gov.br/adm-dadosabertos</Externa>. Despesas da cota
            parlamentar, auxílio-moradia e imóvel funcional.
          </li>
        </Lista>
      </Secao>

      <Secao id="licenca" titulo="Licença">
        <Lista className="!mt-3">
          <li>
            Código: licença MIT, no arquivo <Cod>LICENSE</Cod> do pacote. O código publicado está em{' '}
            <Link href="/codigo/" className="ligacao">Código</Link>.
          </li>
          <li>
            Dados: os dados parlamentares pertencem às fontes públicas oficiais do Senado Federal. O projeto não declara uma licença aberta
            própria para a planilha e para a API. Vale o que dizem os{' '}
            <Link href="/termos/" className="ligacao">Termos de uso</Link>: o conteúdo pode ser utilizado, citado e republicado para fins
            jornalísticos, acadêmicos, cívicos e educacionais, com atribuição ao Observatório.
          </li>
          <li>
            Fotos: Agência Senado, licença CC BY 2.0, com crédito individual em{' '}
            <Link href="/creditos/" className="ligacao">Créditos das fotos</Link>. As fotos não fazem parte da planilha.
          </li>
          <li>
            Marca: o símbolo e as assinaturas têm direitos reservados e não entram na licença do código. Os arquivos e as regras de uso estão em{' '}
            <Link href="/marca/" className="ligacao">Identidade visual</Link>.
          </li>
        </Lista>
      </Secao>

      <Secao id="citar" titulo="Como citar">
        <P>
          Cite a data em que o ranking foi calculado (coluna <Cod>data_ranking</Cod>) e a versão do método (coluna <Cod>metodologia</Cod>).
          Sem elas, o número não pode ser conferido depois, porque o ranking muda toda semana.
        </P>
        <Bloco rotulo="Modelo de citação">{citacao(rotulo)}</Bloco>
        <p className="ressalva texto-medida mt-4">
          O IDS descreve atividade registrada nas bases do Senado. Não é medida oficial nem juízo sobre o mérito de um senador. O Observatório
          não tem vínculo com o Senado, com partidos ou com o governo.
        </p>
      </Secao>
    </>
  )
}
