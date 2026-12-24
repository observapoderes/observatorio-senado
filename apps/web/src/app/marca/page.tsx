import type { Metadata } from 'next'
import Link from 'next/link'
import type { CSSProperties, ReactNode } from 'react'
import Simbolo from '@/components/marca/Simbolo'
import { Cod, Externa, Lista, P, Secao } from '@/components/texto'
import { Aviso, Tabela, estiloBotao } from '@/components/ui'
import { CORES, DESENHOS, KIT, type DesenhoDaMarca, type VersaoDaMarca } from '@/lib/marca-kit'
import { redes } from '@/lib/meta'

const TITULO = 'Identidade visual | Observatório do Senado'
const DESCRICAO =
  'Arquivos da marca do Observatório do Senado para baixar, regras de aplicação, quem pode usar sem pedir, e-mail para pedir autorização e licenças.'

export const metadata: Metadata = {
  title: TITULO,
  description: DESCRICAO,
  alternates: { canonical: '/marca/' },
  ...redes(TITULO, DESCRICAO, '/marca/', 'website'),
}

const EMAIL = 'marca@observasenado.org'

const ROTEIRO = [
  'Quem vai usar (pessoa, veículo, gabinete ou organização):',
  'Onde a marca vai aparecer:',
  'Período de uso:',
  'Link ou anexo da peça ou do rascunho:',
].join('\n')

const MAILTO = `mailto:${EMAIL}?subject=${encodeURIComponent('Autorização de uso da marca')}&body=${encodeURIComponent(ROTEIRO)}`

/** Atalho de âncora sobre a faixa azul da abertura: branco, com o sublinhado das ligações do rodapé. */
const ATALHO = 'inline-flex min-h-11 items-center text-papel underline decoration-1 underline-offset-[3px] hover:text-papel hover:decoration-2'

const megas = (bytes: number) => (bytes / 1e6).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })

/** Nome de cada versão e o fundo da amostra, que é o fundo em que ela pode ser aplicada. */
const VERSAO: Record<VersaoDaMarca, { nome: string; fundo: string }> = {
  cor: { nome: 'Em cores', fundo: 'border border-linha bg-papel' },
  preta: { nome: 'Preta', fundo: 'bg-gelo' },
  branca: { nome: 'Branca', fundo: 'bg-azul' },
}

/**
 * Texto de cada desenho e as medidas da amostra. A amostra obedece à regra que a página ensina: fica dentro da
 * faixa de tamanho do desenho e tem em volta, no mínimo, um quarto da altura do símbolo.
 */
const DESENHO: Record<string, { nome: string; uso: string; tamanho: string; amostra: string; caixa: string; grade: string }> = {
  'assinatura-horizontal': {
    nome: 'Assinatura horizontal',
    uso: 'Símbolo de 27 raios e nome lado a lado. É a de uso geral: cabeçalho, rodapé, crédito em reportagem, assinatura de e-mail.',
    tamanho: 'Altura de 32 a 80\u00a0px na tela, ou de 8,5 a 21\u00a0mm no papel. Acima disso, use a empilhada.',
    amostra: 'h-10 w-auto',
    caixa: 'h-28',
    grade: 'grid-cols-1 sm:grid-cols-3',
  },
  'assinatura-empilhada': {
    nome: 'Assinatura empilhada',
    uso: 'Símbolo de 81 cadeiras em cima e nome embaixo. Para capa, cartaz e certificado.',
    tamanho: 'Largura de 96\u00a0px ou mais na tela, ou de 25,5\u00a0mm no papel.',
    amostra: 'h-auto w-24',
    caixa: 'h-48',
    grade: 'grid-cols-1 sm:grid-cols-3',
  },
  simbolo: {
    nome: 'Símbolo',
    uso: 'As 81 cadeiras, sem o nome. Para imagem de perfil e para lugar em que o nome do Observatório já aparece escrito ao lado.',
    tamanho: '64\u00a0px ou mais na tela, ou 17\u00a0mm no papel.',
    amostra: 'h-16 w-16 sm:h-20 sm:w-20',
    caixa: 'h-28 sm:h-36',
    grade: 'grid-cols-3',
  },
  'simbolo-medio': {
    nome: 'Símbolo médio',
    uso: 'Os 27 raios inteiros, um por unidade da federação. Entra no lugar do símbolo quando o espaço diminui.',
    tamanho: 'De 32 a 63\u00a0px na tela, ou de 8,5 a 16,5\u00a0mm no papel. A amostra tem 48\u00a0px.',
    amostra: 'h-12 w-12',
    caixa: 'h-24',
    grade: 'grid-cols-3',
  },
  'simbolo-pequeno': {
    nome: 'Símbolo pequeno',
    uso: 'As cinco regiões em anel. Para ícone e para lista em que a marca aparece miúda.',
    tamanho: 'De 16 a 31\u00a0px na tela, ou de 4,5 a 8\u00a0mm no papel. A amostra tem 24\u00a0px.',
    amostra: 'h-6 w-6',
    caixa: 'h-16',
    grade: 'grid-cols-3',
  },
}

const REGRAS: [string, string][] = [
  ['Área livre', 'Deixe livre, em toda a volta, um quarto da altura do símbolo. Texto, foto, borda e outra marca ficam fora dessa área.'],
  [
    'Tamanho',
    'Cada desenho tem um tamanho mínimo, indicado em Arquivos. Quando o espaço diminui, troque o desenho em vez de encolher: do símbolo para o médio, do médio para o pequeno.',
  ],
  ['Nome', 'O nome já está desenhado em curvas. Não o redigite com outra letra nem mude a distância entre ele e o símbolo.'],
  [
    'Posição',
    'O alto do símbolo é o norte. Cada grupo de raios fica, em linhas gerais, onde a região está no mapa, e o raio em destaque é o do Distrito Federal, sede do Senado. Por isso a marca não gira.',
  ],
]

/** Aplicações erradas mais comuns. A legenda diz a regra; o traço por cima marca a amostra como erro sem depender de cor. */
const ERROS: { legenda: string; src: string; estilo?: CSSProperties; sobreAzul?: boolean }[] = [
  { legenda: 'Não gire nem incline.', src: '/marca/assinatura-horizontal.svg', estilo: { transform: 'rotate(12deg)' } },
  { legenda: 'Não estique nem achate.', src: '/marca/assinatura-horizontal.svg', estilo: { transform: 'scaleY(1.6)' } },
  { legenda: 'Não clareie nem troque as cores.', src: '/marca/assinatura-horizontal-preta.svg', estilo: { opacity: 0.3 } },
  { legenda: 'Sobre azul, foto ou cor cheia, não use a versão em cores.', src: '/marca/assinatura-horizontal.svg', sobreAzul: true },
]

const LICENCAS: { item: string; licenca: ReactNode; permite: ReactNode }[] = [
  {
    item: 'Símbolo e assinaturas',
    licenca: 'Direitos reservados ao Observatório do Senado.',
    permite: 'Uso nas condições desta página. O que ela não prevê depende de autorização.',
  },
  {
    item: 'Letra Archivo',
    licenca: (
      <>
        <Externa href="https://openfontlicense.org/">SIL Open Font License 1.1</Externa>. Copyright 2020 The Archivo Project Authors.
      </>
    ),
    permite:
      'A licença permite usar, modificar e redistribuir, inclusive em trabalho comercial. Cada cópia leva o aviso de direitos e a licença, a versão modificada segue sob a mesma licença e a fonte não pode ser vendida sozinha. A Archivo não faz parte do kit.',
  },
  {
    item: 'Fotos do site',
    licenca: (
      <>
        Agência Senado,{' '}
        <Externa href="https://creativecommons.org/licenses/by/2.0/deed.pt-br">Creative Commons Atribuição 2.0 (CC BY 2.0)</Externa>.
      </>
    ),
    permite: (
      <>
        As fotos não fazem parte da marca nem do kit. O autor e o endereço de cada uma estão em{' '}
        <Link href="/creditos/" className="ligacao">Créditos das fotos</Link>.
      </>
    ),
  },
  {
    item: 'Código do site',
    licenca: (
      <>
        MIT, no arquivo <Cod>LICENSE</Cod> do pacote publicado em <Link href="/codigo/" className="ligacao">Código</Link>.
      </>
    ),
    permite:
      'Uso, cópia, modificação e distribuição permitidos, com o aviso de direitos e a licença em cada cópia. A licença do código não alcança o nome nem a marca do Observatório.',
  },
  {
    item: 'Dados e textos',
    licenca: (
      <>
        <Link href="/termos/#uso" className="ligacao">Termos de uso</Link>.
      </>
    ),
    permite: 'Uso, citação e republicação com atribuição ao Observatório, para fins jornalísticos, acadêmicos, cívicos e educacionais.',
  },
]

/** Uma versão de um desenho no fundo em que ela vale, com os arquivos para baixar. */
function Amostra({ desenho, indice }: { desenho: DesenhoDaMarca; indice: number }) {
  const t = DESENHO[desenho.id]
  const v = desenho.versoes[indice]
  const versao = VERSAO[v.versao]
  const descricao = `${t.nome.toLowerCase()}, versão ${versao.nome.toLowerCase()}`
  const baixar = 'ligacao inline-flex min-h-11 min-w-11 items-center'
  return (
    <figure>
      <div className={`flex items-center justify-center ${t.caixa} ${versao.fundo}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={v.svg.href}
          alt=""
          width={Math.round(desenho.largura)}
          height={Math.round(desenho.altura)}
          loading="lazy"
          decoding="async"
          className={t.amostra}
        />
      </div>
      <figcaption className="tabela mt-2">
        <span className="block font-semibold">{versao.nome}</span>
        <span className="flex gap-x-2">
          <a href={v.svg.href} download className={baixar} aria-label={`Baixar ${descricao}, em SVG`}>
            SVG
          </a>
          {v.png && (
            <a href={v.png.href} download className={baixar} aria-label={`Baixar ${descricao}, em PNG`}>
              PNG
            </a>
          )}
        </span>
      </figcaption>
    </figure>
  )
}

/** A área livre desenhada sobre a assinatura: o quadrado dos cantos é a medida, um quarto da altura do símbolo. */
function AreaLivre({ className = '' }: { className?: string }) {
  const canto =
    'absolute flex h-4 w-4 items-center justify-center border border-azul bg-azul-lavado text-[12px] leading-none text-azul sm:h-5 sm:w-5'
  return (
    <figure className={className}>
      <div
        role="img"
        aria-label="Assinatura horizontal com a área livre marcada em toda a volta. A largura da área é um quarto da altura do símbolo."
        className="flex justify-center border border-linha px-4 py-8"
      >
        <div className="relative border border-dashed border-contorno p-4 sm:p-5">
          <span className={`${canto} left-0 top-0`}>x</span>
          <span className={`${canto} right-0 top-0`} />
          <span className={`${canto} bottom-0 left-0`} />
          <span className={`${canto} bottom-0 right-0`} />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/marca/assinatura-horizontal.svg"
            alt=""
            width={229}
            height={64}
            loading="lazy"
            decoding="async"
            className="h-16 w-auto outline outline-1 outline-linha sm:h-20"
          />
        </div>
      </div>
      <figcaption className="legenda mt-2">x é um quarto da altura do símbolo. Nada entra entre a marca e a linha tracejada.</figcaption>
    </figure>
  )
}

export default function MarcaPage() {
  return (
    <>
      <div className="sobre-foto bg-azul text-papel">
        <div className="sobre-foto-miolo mx-auto grid max-w-conteudo gap-x-6 px-4 pb-8 pt-12 sm:px-6 lg:grid-cols-12 lg:items-center lg:px-10 lg:py-[72px]">
          <Simbolo versao="branca" className="hidden lg:order-last lg:col-span-5 lg:block lg:h-[280px] lg:w-[280px] lg:justify-self-center" />
          <div className="lg:col-span-7">
            <h1 className="titulo-pagina">Identidade visual</h1>
            <p className="abertura mt-3 max-w-texto">
              A marca do Observatório do Senado é o plenário: 81 cadeiras, três por unidade da federação, em 27 raios.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2">
              <a href={KIT.href} download className={estiloBotao('secundario')}>
                Baixar o kit da marca (.zip, {megas(KIT.bytes)} MB)
              </a>
              <p className="corpo flex gap-x-6">
                <a href="#uso" className={ATALHO}>
                  Quem pode usar
                </a>
                <a href="#pedir" className={ATALHO}>
                  Pedir autorização
                </a>
              </p>
            </div>
          </div>
        </div>
      </div>

      <Secao id="arquivos" titulo="Arquivos" className="!mt-0">
        <P>
          São cinco desenhos, cada um em três versões: em cores, para fundo branco ou claro; preta, para impressão em uma cor; branca, para
          fundo azul, foto ou cor cheia. O SVG é vetorial e serve para impressão em qualquer tamanho. O PNG tem fundo transparente e serve para
          documento, slide e rede social.
        </P>
        <P>
          O{' '}
          <a href={KIT.href} download className="ligacao">
            kit da marca
          </a>{' '}
          reúne os {KIT.arquivos - 1} arquivos e um resumo das regras.
        </P>
        <ul className="mt-6 border-t border-linha">
          {DESENHOS.map((d) => {
            const t = DESENHO[d.id]
            const png = d.versoes[0].png
            return (
              <li key={d.id} className="grid gap-x-6 gap-y-4 border-b border-linha py-6 lg:grid-cols-12">
                <div className="lg:col-span-4">
                  <h3 className="titulo-bloco">{t.nome}</h3>
                  <p className="corpo mt-2">{t.uso}</p>
                  <p className="apoio mt-2 text-tinta-2">
                    {t.tamanho} {png ? `PNG de ${png.largura} × ${png.altura}\u00a0px.` : 'Só em SVG.'}
                  </p>
                </div>
                <div className={`grid gap-4 lg:col-span-8 ${t.grade}`}>
                  {d.versoes.map((v, i) => (
                    <Amostra key={v.versao} desenho={d} indice={i} />
                  ))}
                </div>
              </li>
            )
          })}
        </ul>
      </Secao>

      <Secao id="uso" titulo="Quem pode usar">
        <div className="grid gap-x-10 gap-y-8 lg:grid-cols-12">
          <div className="lg:col-span-8">
            <P>
              Citar a nota, a posição ou o prêmio de um senador não pede autorização e segue os{' '}
              <Link href="/termos/#uso" className="ligacao">Termos de uso</Link>, que exigem atribuição ao Observatório. As regras abaixo
              tratam do desenho da marca.
            </P>

            <h3 className="titulo-bloco mt-8">Sem pedir autorização</h3>
            <Lista>
              <li>
                Para dar crédito ao Observatório como fonte, em reportagem, pesquisa, aula, apresentação ou publicação que mostre ou comente dados
                do site.
              </li>
              <li>
                Para divulgar um prêmio recebido. O senador premiado e a equipe dele podem aplicar a marca em peça própria, com o endereço{' '}
                <Link href="/premiacao/" className="ligacao">observasenado.org/premiacao</Link>.
              </li>
              <li>Para indicar o site em lista de fontes ou em recomendação de leitura.</li>
            </Lista>

            <h3 className="titulo-bloco mt-8">Com autorização</h3>
            <P className="!mt-2">Estes casos pedem autorização mesmo quando a peça só dá crédito ao Observatório como fonte.</P>
            <Lista>
              <li>Material de partido, de campanha ou de candidatura, inclusive de quem recebeu o prêmio.</li>
              <li>Uso comercial: produto, anúncio, embalagem ou material de venda.</li>
              <li>Parceria, apoio ou patrocínio.</li>
              <li>
                Qualquer caso que a lista de cima não cubra. Veja{' '}
                <a href="#pedir" className="ligacao">
                  como pedir
                </a>
                .
              </li>
            </Lista>

            <h3 className="titulo-bloco mt-8">Em qualquer uso</h3>
            <Lista>
              <li>Use os arquivos desta página, sem alterar o desenho.</li>
              <li>
                Não sugira que o Observatório apoia ou recomenda pessoa, partido, candidatura, empresa ou produto. O Observatório não recomenda
                voto.
              </li>
              <li>Não sugira vínculo com o Senado Federal nem caráter oficial.</li>
              <li>Não use a marca como parte de outra marca, nome, perfil ou endereço na internet.</li>
            </Lista>
            <P>O Observatório pode pedir a retirada da marca de uma peça que descumpra estas regras.</P>
          </div>

          <div id="pedir" className="scroll-mt-6 self-start lg:col-span-4 lg:mt-3">
            <Aviso titulo="Pedir autorização">
              <p>
                Escreva para{' '}
                <a href={`mailto:${EMAIL}`} className="ligacao break-all">
                  {EMAIL}
                </a>{' '}
                e informe quem vai usar, onde a marca vai aparecer e por quanto tempo. Mande a peça ou um rascunho dela.
              </p>
              <a href={MAILTO} className={estiloBotao('principal', 'mt-4')}>
                Escrever o pedido
              </a>
              <p className="apoio mt-4">
                O botão abre o seu programa de e-mail com o assunto e um roteiro para preencher. Não há prazo fixo de resposta. Sem resposta, o
                uso não está autorizado.
              </p>
              <p className="apoio mt-2">O mesmo endereço recebe pedido da marca em outro formato de arquivo.</p>
            </Aviso>
          </div>
        </div>
      </Secao>

      <Secao id="aplicacao" titulo="Regras de aplicação">
        <div className="mt-4 grid gap-x-6 gap-y-8 lg:grid-cols-12">
          <AreaLivre className="lg:order-last lg:col-span-5" />
          <dl className="lg:col-span-7">
            {REGRAS.map(([termo, texto], i) => (
              <div key={termo} className={i ? 'mt-5' : undefined}>
                <dt className="titulo-bloco">{termo}</dt>
                <dd className="corpo texto-medida mt-1">{texto}</dd>
              </div>
            ))}
          </dl>
        </div>

        <h3 className="titulo-bloco mt-10">O que não fazer</h3>
        <ul className="mt-4 grid grid-cols-2 gap-x-4 gap-y-6 lg:grid-cols-4">
          {ERROS.map((e) => (
            <li key={e.legenda}>
              <div className={`relative flex h-28 items-center justify-center overflow-hidden ${e.sobreAzul ? 'bg-azul' : 'border border-linha'}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={e.src} alt="" width={114} height={32} loading="lazy" decoding="async" className="h-8 w-auto" style={e.estilo} />
                <svg aria-hidden="true" focusable="false" viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
                  <line x1="0" y1="100" x2="100" y2="0" stroke={e.sobreAzul ? '#fff' : 'var(--tinta)'} strokeWidth="1" vectorEffect="non-scaling-stroke" />
                </svg>
              </div>
              <p className="apoio mt-2">{e.legenda}</p>
            </li>
          ))}
        </ul>
        <Lista className="!mt-6">
          <li>Não ponha contorno, sombra nem degradê.</li>
          <li>Não escreva slogan colado ao nome.</li>
          <li>Não anime a marca em laço nem a use como indicador de carregamento.</li>
          <li>Não junte a marca a brasão, armas da República, bandeira ou verde e amarelo: o Observatório não é órgão oficial.</li>
        </Lista>
      </Secao>

      <Secao id="cores" titulo="Cores e letra">
        <Tabela legenda="Cores da marca, em hexadecimal e RGB" className="mt-4 max-w-texto">
          <thead>
            <tr>
              <th scope="col">Cor</th>
              <th scope="col">Hexadecimal</th>
              <th scope="col">RGB</th>
              <th scope="col" className="hidden sm:table-cell">No desenho</th>
            </tr>
          </thead>
          <tbody>
            {CORES.map((c) => (
              <tr key={c.id}>
                <th scope="row">
                  <span className="inline-flex items-center gap-2">
                    <span aria-hidden="true" className="h-4 w-4 shrink-0 border border-linha" style={{ background: c.hex }} />
                    {c.nome}
                  </span>
                  <span className="mt-0.5 block text-[13px] font-normal leading-[18px] text-tinta-2 sm:hidden">{c.papel}</span>
                </th>
                <td className="whitespace-nowrap">
                  <Cod>{c.hex}</Cod>
                </td>
                <td className="whitespace-nowrap tabular-nums">{c.rgb.join(', ')}</td>
                <td className="hidden sm:table-cell">{c.papel}</td>
              </tr>
            ))}
          </tbody>
        </Tabela>
        <P>Não há valores oficiais de CMYK nem de Pantone. Para imprimir, converta a partir do RGB com o perfil de cor da gráfica.</P>
        <P>
          O nome é composto em Archivo, da Omnibus-Type, fonte de licença aberta. Como ele já vem desenhado, ninguém precisa instalar a fonte
          para aplicar a marca. Quem quiser a mesma letra em peça própria encontra a{' '}
          <Externa href="https://fonts.google.com/specimen/Archivo">Archivo no Google Fonts</Externa>.
        </P>
      </Secao>

      <Secao id="licencas" titulo="Licenças">
        <ul className="mt-4 border-t border-linha">
          {LICENCAS.map((l) => (
            <li key={l.item} className="grid gap-x-6 gap-y-1 border-b border-linha py-3 md:grid-cols-[14rem_minmax(0,1fr)]">
              <span className="font-semibold">{l.item}</span>
              <div className="texto-medida">
                <p className="corpo">{l.licenca}</p>
                <p className="corpo mt-1 text-tinta-2">{l.permite}</p>
              </div>
            </li>
          ))}
        </ul>
      </Secao>
    </>
  )
}
