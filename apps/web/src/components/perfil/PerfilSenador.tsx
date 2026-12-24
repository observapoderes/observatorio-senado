'use client'

import Link from 'next/link'
import { useCallback, useEffect, useState } from 'react'
import { Abas, Aviso, BarraNota, CopiarLink, Estado, Etiqueta, FotoSenador, PainelAba, Tabela, corDaFaixa, estiloBotao } from '@/components/ui'
import { getRanking, getSenador } from '@/lib/api'
import { dataCurta, dataDoInstante, diasDesde, inteiro, nota, reais } from '@/lib/formato'
import { faixa } from '@/lib/faixas'
import AvisoBuildAntigo from '@/components/AvisoBuildAntigo'
import FaixaDoArquivo from '@/components/arquivo/FaixaDoArquivo'
import {
  ROTULO_NOTA_PARCIAL, ajudaNotaParcial, caminhoArquivoSenador, fraseSemNotaNoPerfil, haConcorrentes, legislaturaAnterior, rotuloLegislatura, textoLinkNotaAnterior, textoReguaReferencia, topoSenadorArquivado,
} from '@/lib/legislatura'
import { useFaseMudou, useArquivo, useLegislatura, useLegislaturas } from '@/lib/legislatura-contexto'
import { vinculo } from '@/lib/inicial'
import {
  ABAS_PERFIL, DIMENSOES, EMAIL_CORRECOES, fraseDaPosicao, lerAba, linkContestacao, mediasDoSenado, montarCitacao, temAba,
  separarFuncoes, temNota, textoSituacao, urlArquivoSenador, urlSenador, type IdAba, type MediasDoSenado,
} from '@/lib/senador'
import type { IdsScore } from '@/lib/types'
import { deUf } from '@/lib/ufs'
import { CopiarTexto } from './Acoes'
import ConsultaLinha from './ConsultaLinha'
import AbaBiografia from './AbaBiografia'
import AbaComissoesCargos from './AbaComissoesCargos'
import AbaDespesas from './AbaDespesas'
import { AbaAutorias, AbaDiscursos, AbaRelatorias } from './AbaProducao'
import AbaVotacoes from './AbaVotacoes'

const DIAS_ATRASO = 8

export interface PerfilProps {
  codigo: string
  /** Dados do build (página própria). Sem eles (rota antiga), a página busca tudo no navegador. */
  inicial?: IdsScore | null
  medias?: MediasDoSenado | null
  computedAt?: string | null
}

type Situacao = 'ok' | 'carregando' | 'falhou' | 'inexistente'

export default function PerfilSenador({ codigo, inicial = null, medias: mediasInicial = null, computedAt: computedInicial = null }: PerfilProps) {
  const leg = useLegislatura()
  const arquivo = useArquivo()
  const legislaturas = useLegislaturas()
  const anterior = legislaturaAnterior(legislaturas)
  const [s, setS] = useState<IdsScore | null>(inicial)
  const [situacao, setSituacao] = useState<Situacao>(inicial ? 'ok' : 'carregando')
  const [medias, setMedias] = useState<MediasDoSenado | null>(mediasInicial)
  const [aba, setAba] = useState<IdAba>('votacoes')
  // O senador também tem nota na legislatura anterior? Só se pergunta enquanto a atual está sem nota.
  const [notaAnterior, setNotaAnterior] = useState(false)
  // Legislaturas em que a API diz que o código existe (corpo do 404): leva ao arquivo, quando o build o tem.
  const [legislaturasDele, setLegislaturasDele] = useState<number[]>([])
  const desatualizada = useFaseMudou()
  // O aviso de atraso depende do dia de hoje, que não é o do build: só entra depois de montar.
  const [montado, setMontado] = useState(false)
  useEffect(() => setMontado(true), [])

  // Os dados do senador: o HTML já traz os do build; o navegador troca pelos de agora.
  const carregar = useCallback(() => {
    if (!inicial) setSituacao('carregando')
    getSenador(codigo, arquivo?.numero)
      .then((r) => {
        setS(r)
        setSituacao('ok')
        // A média precisa ser do mesmo cálculo da nota: se o ranking mudou desde o build, busca de novo.
        if (!mediasInicial || r.computedAt !== computedInicial) {
          getRanking({ legislatura: arquivo?.numero }).then((rk) => setMedias(mediasDoSenado(rk.data, leg.mesesMinPremio, leg.mesesMinPosicao))).catch(() => undefined)
        }
      })
      .catch((e: { status?: number; corpo?: { legislaturas?: unknown } | null }) => {
        if (e?.status === 404) {
          // O corpo do 404 diz em que legislaturas o código existe; os dados do build, se houver, não valem mais para este senador.
          const lista = e.corpo?.legislaturas
          setLegislaturasDele(Array.isArray(lista) ? lista.filter((n): n is number => Number.isInteger(n)) : [])
          setS(null)
          setSituacao('inexistente')
        }
        else if (!inicial) setSituacao('falhou')
      })
  }, [codigo, inicial, mediasInicial, computedInicial, leg.mesesMinPremio, leg.mesesMinPosicao, arquivo?.numero])
  useEffect(carregar, [carregar])

  const numeroAnterior = anterior?.numero
  useEffect(() => {
    if (leg.publicaNota || !numeroAnterior) {
      setNotaAnterior(false)
      return
    }
    let vivo = true
    getSenador(codigo, numeroAnterior)
      .then((r) => vivo && setNotaAnterior(temNota(r)))
      .catch(() => vivo && setNotaAnterior(false))
    return () => {
      vivo = false
    }
  }, [codigo, leg.publicaNota, numeroAnterior])

  // A aba vem do endereço (`?aba=`), na entrada e no voltar do navegador.
  useEffect(() => {
    const ler = () => setAba(lerAba(window.location.search))
    ler()
    if (temAba(window.location.search)) requestAnimationFrame(() => document.getElementById('registros')?.scrollIntoView())
    window.addEventListener('popstate', ler)
    return () => window.removeEventListener('popstate', ler)
  }, [])

  const abrirAba = useCallback((id: IdAba, rolar = false) => {
    setAba(id)
    const p = new URLSearchParams(window.location.search)
    p.set('aba', id)
    window.history.replaceState(null, '', `${window.location.pathname}?${p}${rolar ? '#registros' : ''}`)
    if (rolar) document.getElementById('registros')?.scrollIntoView()
  }, [])

  if (!s) {
    return (
      <div className="mt-6">
        {situacao === 'inexistente' ? (
          <Estado
            tipo="vazio"
            altura={160}
            motivo={
              <>
                <p>Este código não pertence a um senador da {rotuloLegislatura(leg)}.</p>
                {legislaturasDele.map((n) => {
                  const noArquivo = legislaturas.arquivadas.find((a) => a.numero === n)
                  return noArquivo ? (
                    <p key={n}>
                      <Link className="ligacao" href={caminhoArquivoSenador(n, codigo)} prefetch={false}>{textoLinkNotaAnterior(noArquivo)}</Link>
                    </p>
                  ) : (
                    <p key={n}>O código consta da {rotuloLegislatura({ numero: n })}.</p>
                  )
                })}
                <Link className="ligacao" href="/">Ver todos os senadores</Link>
              </>
            }
          />
        ) : situacao === 'falhou' ? (
          <Estado tipo="falhou" texto="Não foi possível carregar este senador." aoTentar={carregar} altura={240} />
        ) : (
          <Estado tipo="carregando" texto="Buscando o senador" altura={480} />
        )}
      </div>
    )
  }

  // Quem tomou posse depois do último cálculo já está na lista do Senado, mas ainda não tem nota.
  // Fase com nota e senador sem ela: acabou de tomar posse. Na fase de registros ninguém tem nota e a página é completa.
  const comNota = temNota(s)
  if (!comNota && leg.publicaNota) return <SemNota s={s} />
  const parcial = leg.fase === 'parcial'

  const computedAt = s.computedAt ?? computedInicial
  const dataRanking = dataDoInstante(computedAt)
  const dias = montado && computedAt ? diasDesde(computedAt) : 0
  const concorrentes = s.concorrentes
  const posicao = typeof s.posicao === 'number' ? s.posicao : null
  const saiu = s.emExercicio === false
  const f = typeof s.idsTotal === 'number' ? faixa(s.idsTotal) : null
  const vinc = vinculo(s)
  const urlDaPagina = arquivo ? urlArquivoSenador(arquivo.numero, s.senadorCod) : urlSenador(s.senadorCod)
  // Em fechamento, o aviso do alto vem do layout do arquivo; congelado, a página diz que é final.
  const topoArquivo = arquivo?.status === 'encerrada' && arquivo.fechadaEm ? topoSenadorArquivado(arquivo, arquivo.fechadaEm) : null
  const funcoes = separarFuncoes(s.cargosTitulos, !saiu)
  const irAba = (id: IdAba) => ({ href: `?aba=${id}#registros`, onClick: (e: React.MouseEvent) => { e.preventDefault(); abrirAba(id, true) } })

  const atividade: { rotulo: string; valor: string; aba?: IdAba }[] = [
    { rotulo: 'Autorias apresentadas', valor: inteiro(s.autoriasTotal), aba: 'autorias' },
    { rotulo: s.tramitacao ? 'Proposições normativas com aprovação' : 'Autorias aprovadas', valor: inteiro(s.autoriasAprovadas), aba: 'autorias' },
    { rotulo: 'Presença em votações no plenário', valor: `${inteiro(s.votacaoPresentes)} de ${inteiro(s.votacoesTotal)}`, aba: 'votacoes' },
    { rotulo: 'Presença em votações de comissão', valor: `${inteiro(s.votacoesComissaoPresentes ?? 0)} de ${inteiro(s.votacoesComissaoTotal ?? 0)}` },
    { rotulo: 'Relatorias assumidas', valor: inteiro(s.relatoriasTotal), aba: 'relatorias' },
    { rotulo: 'Discursos em plenário', valor: inteiro(s.discursosTotal), aba: 'discursos' },
    { rotulo: 'Apartes', valor: inteiro(s.apartesTotal), aba: 'discursos' },
    { rotulo: 'Cota parlamentar (CEAP) na janela avaliada', valor: reais(s.ceapTotalAno || 0), aba: 'despesas' },
    { rotulo: 'Parte da cota gasta em divulgação', valor: `${nota(s.pctDivulgacao ?? 0)}%`, aba: 'despesas' },
    { rotulo: 'Escritórios de apoio', valor: inteiro(s.escritoriosCount ?? 0), aba: 'despesas' },
  ]

  return (
    <div className="grupos">
      <FaixaDoArquivo />
      {!arquivo && (
        <p className="apoio">
          <Link className="ligacao" href={`/?uf=${s.uf}`}>
            Senadores {deUf(s.uf)}
          </Link>
          <span className="mx-2 text-tinta-3" aria-hidden="true">/</span>
          <Link className="ligacao" href="/">Todos os senadores</Link>
        </p>
      )}

      {topoArquivo && <Aviso className="mt-6 max-w-texto"><p>{topoArquivo}</p></Aviso>}

      <header className="mt-6 grid gap-8 lg:grid-cols-12">
        <div className="flex gap-4 sm:gap-6 lg:col-span-8">
          <FotoSenador src={s.fotoUrl} nome={s.nome} tamanho={96} className="hidden sm:inline-flex" />
          <FotoSenador src={s.fotoUrl} nome={s.nome} tamanho={64} className="sm:hidden" />
          <div className="min-w-0">
            <h1 className="titulo-pagina">{s.nome}</h1>
            <p className="corpo mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
              <span>{s.partido}, {s.uf}</span>
              {vinc && <Etiqueta>{vinc}</Etiqueta>}
              {saiu && <Etiqueta>Fora de exercício</Etiqueta>}
            </p>
            <p className="tabela mt-1 text-tinta-2">{textoSituacao(s, !!arquivo)}</p>
          </div>
        </div>

        <div className="lg:col-span-4">
          {comNota && f ? (
            <>
              <p className="apoio text-tinta-2">
                Nota no Índice de Desempenho Senatorial
                {parcial && (
                  <>
                    {' '}
                    <Etiqueta>{ROTULO_NOTA_PARCIAL}</Etiqueta>
                  </>
                )}
              </p>
              <p className="num numero-destaque mt-1">
                {nota(s.idsTotal)} <span className="text-[16px] font-normal leading-6 text-tinta-2">de 100</span>
              </p>
              <div className="trilho mt-2" aria-hidden="true">
                <span style={{ width: `${Math.max(0, Math.min(100, s.idsTotal ?? 0))}%`, background: corDaFaixa(s.idsTotal) }} />
              </div>
              <p className="tabela mt-2 font-semibold">{f.nome}</p>
              {parcial && <p className="apoio mt-1 text-tinta-2">{ajudaNotaParcial(leg)}</p>}
              <p className="tabela text-tinta-2">{fraseDaPosicao(s, posicao, concorrentes, leg.mesesMinPremio, leg.mesesMinPosicao)}</p>
              <p className="apoio mt-1 text-tinta-3">
                {dataRanking ? `Ranking de ${dataRanking}` : 'Ranking'}
                {s.metodologiaVersao ? `, IDS ${s.metodologiaVersao}` : ''}
              </p>
            </>
          ) : (
            <>
              <p className="corpo">{fraseSemNotaNoPerfil(leg)}</p>
              {anterior && notaAnterior && (
                <p className="mt-3">
                  <Link href={caminhoArquivoSenador(anterior.numero, s.senadorCod)} prefetch={false} className="ligacao">
                    {textoLinkNotaAnterior(anterior)}
                  </Link>
                </p>
              )}
            </>
          )}
        </div>
      </header>

      <div className="mt-6 flex flex-wrap items-start gap-x-4 gap-y-3">
        {!arquivo && <Link href={`/comparar/?s=${s.senadorCod}`} className={estiloBotao('secundario')}>Comparar com outros</Link>}
        <CopiarLink url={urlDaPagina} titulo={`${s.nome} | Observatório do Senado`} />
        {comNota && <CopiarTexto texto={montarCitacao(s, posicao, concorrentes, computedAt, leg.mesesMinPremio, leg.mesesMinPosicao, urlDaPagina)} rotulo="Copiar citação" avisoOk="Citação copiada" />}
        <a href={linkContestacao(s, computedAt, urlDaPagina)} className={estiloBotao('secundario')}>Contestar um dado</a>
      </div>

      {desatualizada && <AvisoBuildAntigo className="mt-6 max-w-texto" />}

      {!arquivo && comNota && dias > DIAS_ATRASO && (
        <Aviso className="mt-6 max-w-texto" titulo="O ranking está atrasado">
          <p>O último cálculo é de {dataRanking}, há {dias} dias. A atualização é semanal, então a nota pode não incluir a semana mais recente.</p>
        </Aviso>
      )}

      {comNota && (
        <section className="secao" aria-labelledby="dimensoes">
          <h2 id="dimensoes" className="titulo-secao">Como a nota se forma</h2>
          <p className="corpo mt-3 max-w-texto">
            A nota é a soma ponderada de seis dimensões, cada uma de 0 a 100, medida contra quem exerceu ao menos {textoReguaReferencia(leg)}. A coluna Média mostra a dos {haConcorrentes(leg) ? 'senadores que concorrem ao prêmio' : `senadores com ao menos ${leg.mesesMinPosicao ?? leg.mesesMinPremio} meses de exercício`}. A nota descreve atividade registrada e não mede mérito.{' '}
            <Link className="ligacao" href="/metodologia/">Como a nota é calculada</Link>
          </p>
          <Tabela legenda={`Notas de ${s.nome} por dimensão, com o peso na nota final e a média dos que concorrem. ${dataRanking ? `Ranking de ${dataRanking}.` : ''}`} className="mt-4 max-w-[900px]">
            <thead>
              <tr>
                <th scope="col" className="prende text-left">Dimensão</th>
                <th scope="col" className="num hidden sm:table-cell">Peso</th>
                <th scope="col" className="text-left">Nota</th>
                <th scope="col" className="num">Média</th>
              </tr>
            </thead>
            <tbody>
              {DIMENSOES.map((d) => (
                <tr key={d.chave}>
                  <th scope="row" className="prende min-w-[130px] !px-2 text-left sm:!px-3">
                    {d.nome}
                    <span className="apoio block font-normal text-tinta-2 sm:hidden">peso {d.peso}%</span>
                    <span className="apoio hidden max-w-[44ch] font-normal text-tinta-2 lg:block">{d.descricao}</span>
                  </th>
                  <td className="num hidden sm:table-cell">{d.peso}%</td>
                  <td className="min-w-[150px] !px-2 sm:!px-3"><BarraNota nota={s[d.chave]} rotulo={d.nome} /></td>
                  <td className="num !px-2 sm:!px-3">{medias ? nota(medias[d.chave]) : '...'}</td>
                </tr>
              ))}
              <tr className="font-semibold">
                <th scope="row" className="prende !px-2 text-left sm:!px-3">Nota final</th>
                <td className="num hidden sm:table-cell">100%</td>
                <td className="min-w-[150px] !px-2 sm:!px-3"><BarraNota nota={s.idsTotal} rotulo="Nota final" /></td>
                <td className="num !px-2 sm:!px-3">{medias ? nota(medias.idsTotal) : '...'}</td>
              </tr>
            </tbody>
          </Tabela>
        </section>
      )}

      <section className="secao" aria-labelledby="atividade">
        <h2 id="atividade" className="titulo-secao">{comNota ? 'O que está por trás da nota' : 'O que está registrado'}</h2>
        <p className="corpo mt-3 max-w-texto">Números registrados desde {dataCurta(leg.inicio)}. O número com sublinhado leva à lista que o explica.</p>
        <Tabela legenda={`Atividade registrada de ${s.nome}`} className="mt-4 max-w-[760px]">
          <thead><tr><th scope="col" className="text-left">Indicador</th><th scope="col" className="num">Valor</th></tr></thead>
          <tbody>
            {atividade.map((a) => (
              <tr key={a.rotulo}>
                <th scope="row" className="text-left">{a.rotulo}</th>
                <td className="num whitespace-nowrap">{a.aba ? <a className="ligacao font-semibold" {...irAba(a.aba)}>{a.valor}</a> : a.valor}</td>
              </tr>
            ))}
          </tbody>
        </Tabela>
      </section>

      {(funcoes.hoje.length > 0 || funcoes.semFim.length > 0 || funcoes.anteriores.length > 0) && (
        <section className="secao" aria-labelledby="funcoes">
          <h2 id="funcoes" className="titulo-secao">Funções de liderança e de comissões</h2>
          <div className="mt-4 grid gap-10 lg:grid-cols-2">
            <div>
              <h3 className="titulo-bloco">{arquivo ? 'Funções que exercia no fim da legislatura' : 'Funções que exerce hoje'}</h3>
              {funcoes.hoje.length ? (
                <ul className="mt-2 border-t border-tinta">{funcoes.hoje.map((t) => <li key={t} className="tabela border-b border-linha py-2">{t}</li>)}</ul>
              ) : (
                <p className="corpo mt-2 text-tinta-2">{saiu ? (arquivo ? 'Deixou o exercício do mandato antes do fim da legislatura.' : 'Deixou o exercício do mandato; não exerce funções hoje.') : arquivo ? 'Nenhuma função registrada no fim da legislatura.' : 'Nenhuma função registrada hoje.'}</p>
              )}
            </div>
            {funcoes.semFim.length > 0 && (
              <div>
                <h3 className="titulo-bloco">Funções sem data de fim no registro do Senado</h3>
                <p className="ressalva mt-2">O registro não diz se seguem valendo.</p>
                <ul className="mt-2 border-t border-tinta">{funcoes.semFim.map((t) => <li key={t} className="tabela border-b border-linha py-2">{t}</li>)}</ul>
              </div>
            )}
            <div>
              <h3 className="titulo-bloco">Funções que já exerceu</h3>
              {funcoes.anteriores.length ? (
                <ul className="mt-2 border-t border-tinta">{funcoes.anteriores.map((t) => <li key={t} className="tabela border-b border-linha py-2">{t}</li>)}</ul>
              ) : (
                <p className="corpo mt-2 text-tinta-2">Nenhuma função encerrada no registro.</p>
              )}
            </div>
          </div>
          {funcoes.parcial && (
            <p className="ressalva mt-4 max-w-texto">
              A lista traz no máximo 10 funções. Para ver todas, com as datas, abra <a className="ligacao" {...irAba('comissoes')}>Comissões e cargos</a>.
            </p>
          )}
        </section>
      )}

      <section className="secao" aria-labelledby="consulta">
        <h2 id="consulta" className="titulo-secao">Voto e consulta pública</h2>
        <div className="mt-3"><ConsultaLinha codigo={s.senadorCod} /></div>
      </section>

      <section className="secao" id="registros" aria-labelledby="h-registros">
        <h2 id="h-registros" className="titulo-secao scroll-mt-4">Os registros, um a um</h2>
        <Abas className="mt-4" idBase="perfil" rotulo="Registros do senador" valor={aba} aoMudar={(id) => abrirAba(id as IdAba)} opcoes={ABAS_PERFIL.map((a) => ({ id: a.id, rotulo: a.rotulo }))} />
        <PainelAba idBase="perfil" id={aba}>
          {aba === 'votacoes' && <AbaVotacoes codigo={s.senadorCod} />}
          {aba === 'autorias' && <AbaAutorias codigo={s.senadorCod} score={s} />}
          {aba === 'relatorias' && <AbaRelatorias codigo={s.senadorCod} />}
          {aba === 'discursos' && <AbaDiscursos codigo={s.senadorCod} />}
          {aba === 'comissoes' && <AbaComissoesCargos codigo={s.senadorCod} />}
          {aba === 'despesas' && <AbaDespesas codigo={s.senadorCod} score={s} />}
          {aba === 'biografia' && <AbaBiografia codigo={s.senadorCod} />}
        </PainelAba>
      </section>

      <section className="secao" aria-labelledby="contestar">
        <h2 id="contestar" className="titulo-secao">Contestar um dado</h2>
        <p className="corpo mt-3 max-w-texto">
          Se algum número não confere com o registro do Senado Federal, escreva para <span className="font-mono text-[14px]">{EMAIL_CORRECOES}</span> com o dado, o que deveria constar e o endereço do registro oficial. A mensagem abaixo já sai com o nome e a data do ranking.
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-3">
          <a href={linkContestacao(s, computedAt, urlDaPagina)} className={estiloBotao('secundario')}>Escrever para as correções</a>
          <CopiarTexto texto={EMAIL_CORRECOES} rotulo="Copiar o endereço" avisoOk="Endereço copiado" mostrarTextoSeFalhar={false} />
        </div>
      </section>

      <p className="ressalva mt-16 max-w-texto">
        O Observatório do Senado é independente e não tem vínculo com o Senado Federal, partidos ou governo. As fontes são os dados abertos do Senado.
      </p>
    </div>
  )
}

function SemNota({ s }: { s: Pick<IdsScore, 'nome' | 'partido' | 'uf' | 'fotoUrl'> }) {
  return (
    <div className="grupos">
      <p className="apoio">
        <Link className="ligacao" href={`/?uf=${s.uf}`}>Senadores {deUf(s.uf)}</Link>
        <span className="mx-2 text-tinta-3" aria-hidden="true">/</span>
        <Link className="ligacao" href="/">Todos os senadores</Link>
      </p>
      <header className="mt-6 flex gap-4 sm:gap-6">
        <FotoSenador src={s.fotoUrl} nome={s.nome} tamanho={64} />
        <div className="min-w-0">
          <h1 className="titulo-pagina">{s.nome}</h1>
          <p className="corpo mt-3">{s.partido}, {s.uf}</p>
        </div>
      </header>
      <Aviso className="mt-6 max-w-texto" titulo="Ainda sem nota">
        <p>Este senador ainda não entrou no ranking. A nota sai no próximo cálculo, feito uma vez por semana.</p>
      </Aviso>
    </div>
  )
}
