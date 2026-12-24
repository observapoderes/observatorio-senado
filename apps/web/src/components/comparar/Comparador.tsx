'use client'

import Link from 'next/link'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import AoMudarEndereco from '@/components/AoMudarEndereco'
import { Aviso, BarraNota, CopiarLink, Estado, FotoSenador, SeletorUf, Tabela } from '@/components/ui'
import { getRanking } from '@/lib/api'
import { dataCurta, dataDoInstante, diasDesde, nota } from '@/lib/formato'
import AvisoBuildAntigo from '@/components/AvisoBuildAntigo'
import { TITULO_COMPARAR_VAZIO, caminhoArquivo, fraseCompararVazio, legislaturaAnterior, textoLinkArquivo, textoReguaReferencia } from '@/lib/legislatura'
import { useFaseMudou, useLegislatura, useLegislaturas } from '@/lib/legislatura-contexto'
import { buscar, calcularPosicoes, emExercicio, posicaoDe } from '@/lib/inicial'
import { DIMENSOES, MAX_COMPARAR, caminhoSenador, fraseDaPosicao, lerSelecao, montarSelecao, temNota } from '@/lib/senador'
import type { RankingResponse } from '@/lib/types'

const DIAS_ATRASO = 8

/** Comparar até 4 senadores. A escolha vive no endereço (`?s=345,5979,22`): voltar, recarregar e compartilhar levam ao mesmo quadro. */
export default function Comparador() {
  const leg = useLegislatura()
  const anterior = legislaturaAnterior(useLegislaturas())
  const [codigos, setCodigos] = useState<string[]>([])
  const [ranking, setRanking] = useState<RankingResponse | null>(null)
  const [estado, setEstado] = useState<'carregando' | 'falhou' | 'ok'>('carregando')
  const [termo, setTermo] = useState('')
  const [aviso, setAviso] = useState('')
  const busca = useRef<HTMLInputElement>(null)

  const lerCodigos = useCallback(() => setCodigos(lerSelecao(window.location.search)), [])
  useEffect(() => {
    lerCodigos()
    window.addEventListener('popstate', lerCodigos)
    return () => window.removeEventListener('popstate', lerCodigos)
  }, [lerCodigos])

  const carregar = useCallback(() => {
    setEstado('carregando')
    getRanking()
      .then((r) => {
        setRanking(r)
        setEstado('ok')
      })
      .catch(() => setEstado('falhou'))
  }, [])
  useEffect(carregar, [carregar])

  const escolher = useCallback((proximos: string[]) => {
    setCodigos(proximos)
    const alvo = window.location.pathname + montarSelecao(proximos)
    if (alvo !== window.location.pathname + window.location.search) window.history.pushState(null, '', alvo)
  }, [])

  const scores = useMemo(() => ranking?.data ?? [], [ranking])
  const posicoes = useMemo(() => calcularPosicoes(scores, leg.mesesMinPremio), [scores, leg.mesesMinPremio])
  const concorrentes = ranking?.concorrentes ?? posicoes.size
  const escolhidos = useMemo(() => codigos.map((c) => scores.find((s) => s.senadorCod === c)).filter((s): s is NonNullable<typeof s> => !!s), [codigos, scores])
  const desconhecidos = estado === 'ok' ? codigos.filter((c) => !scores.some((s) => s.senadorCod === c)) : []
  const cheio = codigos.length >= MAX_COMPARAR

  const sugestoes = useMemo(
    () => (termo.trim() ? buscar(scores, termo).filter((s) => !codigos.includes(s.senadorCod)).slice(0, 8) : []),
    [termo, scores, codigos],
  )

  const adicionar = (cod: string) => {
    if (cheio || codigos.includes(cod)) return
    escolher([...codigos, cod])
    setTermo('')
    setAviso('')
    busca.current?.focus()
  }
  const tirar = (cod: string, nome: string) => {
    escolher(codigos.filter((c) => c !== cod))
    setAviso(`${nome} saiu da comparação.`)
    busca.current?.focus()
  }

  const dataRanking = dataDoInstante(ranking?.computedAt)
  const dias = ranking?.computedAt ? diasDesde(ranking.computedAt) : 0
  const desatualizada = useFaseMudou()

  // Sem nota (decide o dado recebido; antes dele, o build): não há o que comparar.
  const semNota = ranking ? ranking.publicaNota === false || !scores.some(temNota) : !leg.publicaNota
  if (semNota) {
    return (
      <div>
        <h1 className="titulo-pagina">Comparar senadores</h1>
        {desatualizada && <AvisoBuildAntigo />}
        <section className="mt-8 max-w-texto" aria-labelledby="sem-nota">
          <h2 id="sem-nota" className="titulo-bloco">{TITULO_COMPARAR_VAZIO}</h2>
          <p className="corpo mt-2">
            {fraseCompararVazio(leg, anterior)}
            {anterior && (
              <>
                {' '}
                <Link className="ligacao" href={caminhoArquivo(anterior.numero)} prefetch={false}>{textoLinkArquivo(anterior)}</Link>.
              </>
            )}
          </p>
        </section>
      </div>
    )
  }

  return (
    <div className="grupos">
      <AoMudarEndereco aoMudar={lerCodigos} />
      <h1 className="titulo-pagina">Comparar senadores</h1>
      <p className="abertura mt-3 max-w-texto">
        Escolha até {MAX_COMPARAR} senadores para ver, lado a lado, a nota em cada uma das seis dimensões do Índice de Desempenho Senatorial.
      </p>
      {estado === 'ok' && dataRanking && (
        <p className="apoio mt-2 text-tinta-3">
          Ranking de {dataRanking}
          {ranking?.metodologiaVersao ? `, IDS ${ranking.metodologiaVersao}` : ''}
        </p>
      )}

      {desatualizada && <AvisoBuildAntigo />}
      {estado === 'ok' && dias > DIAS_ATRASO && (
        <Aviso className="mt-4 max-w-texto" titulo="O ranking está atrasado">
          <p>O último cálculo é de {dataRanking}, há {dias} dias. A atualização é semanal, então as notas podem não incluir a semana mais recente.</p>
        </Aviso>
      )}

      <section className="mt-8" aria-labelledby="escolher">
        <h2 id="escolher" className="titulo-bloco">Escolher senadores</h2>
        {estado === 'carregando' && <Estado tipo="carregando" texto="Buscando a lista de senadores" altura={96} />}
        {estado === 'falhou' && <Estado tipo="falhou" texto="Não foi possível carregar a lista de senadores." aoTentar={carregar} altura={96} />}
        {estado === 'ok' && (
          <div className="mt-2 max-w-[560px]">
            <label htmlFor="busca-senador" className="campo-rotulo">Buscar pelo nome, partido ou estado</label>
            <input
              ref={busca}
              id="busca-senador"
              type="search"
              autoComplete="off"
              className="campo-controle"
              value={termo}
              disabled={cheio}
              aria-describedby="busca-ajuda"
              placeholder={cheio ? `Já há ${MAX_COMPARAR} senadores` : 'Por exemplo: flavio, PSB ou sao paulo'}
              onChange={(e) => setTermo(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && sugestoes[0]) {
                  e.preventDefault()
                  adicionar(sugestoes[0].senadorCod)
                }
                if (e.key === 'Escape') setTermo('')
              }}
            />
            <p id="busca-ajuda" className="campo-ajuda">
              {cheio ? `O limite é ${MAX_COMPARAR}. Tire um senador para escolher outro.` : 'Não precisa de acento. Enter escolhe o primeiro da lista.'}
            </p>
            {termo.trim() && (
              <ul className="mt-2 border-t border-tinta" aria-label="Senadores encontrados">
                {sugestoes.length === 0 ? (
                  <li className="apoio py-3 text-tinta-2" role="status">Nenhum senador encontrado para “{termo.trim()}”.</li>
                ) : (
                  sugestoes.map((s) => (
                    <li key={s.senadorCod} className="border-b border-linha">
                      <button type="button" onClick={() => adicionar(s.senadorCod)} className="flex min-h-11 w-full items-center gap-3 py-2 text-left hover:bg-azul-lavado">
                        <FotoSenador src={s.fotoUrl} nome={s.nome} tamanho={32} />
                        <span className="tabela min-w-0 flex-1">
                          <span className="font-semibold">{s.nome}</span>
                          <span className="ml-2 text-tinta-2">{s.partido}, {s.uf}{emExercicio(s) ? '' : ', fora de exercício'}</span>
                        </span>
                        <span className="num tabela shrink-0 pr-2">{nota(s.idsTotal)}</span>
                      </button>
                    </li>
                  ))
                )}
              </ul>
            )}
          </div>
        )}
        <p role="status" aria-live="polite" className="apoio mt-2 min-h-[18px] text-tinta-2">{aviso}</p>
      </section>

      {desconhecidos.length > 0 && (
        <p className="ressalva mt-2 max-w-texto">Não encontrei na legislatura o código {desconhecidos.join(', ')}. Ele foi ignorado.</p>
      )}

      {estado === 'ok' && escolhidos.length === 0 && (
        <section className="mt-8 max-w-texto" aria-labelledby="vazio">
          <h2 id="vazio" className="titulo-bloco">Nenhum senador escolhido</h2>
          <p className="corpo mt-2">Busque um nome acima ou comece pelos senadores de um estado: a tabela abre com os que exercem o mandato hoje.</p>
          <SeletorUf
            className="mt-4 max-w-[320px]"
            id="comparar-uf"
            rotulo="Comparar os senadores de"
            vazio="Escolha um estado"
            valor=""
            aoMudar={(uf) => {
              const doEstado = scores.filter((s) => s.uf === uf && emExercicio(s)).sort((a, b) => (b.idsTotal ?? 0) - (a.idsTotal ?? 0))
              if (doEstado.length) escolher(doEstado.slice(0, MAX_COMPARAR).map((s) => s.senadorCod))
            }}
          />
          <p className="apoio mt-4 text-tinta-2">
            Também dá para abrir a página de um senador e usar “Comparar com outros”. <Link className="ligacao" href="/">Ver todos os senadores</Link>
          </p>
        </section>
      )}

      {escolhidos.length > 0 && (
        <section className="mt-8" aria-labelledby="quadro">
          <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
            <h2 id="quadro" className="titulo-secao">A nota, dimensão por dimensão</h2>
            <CopiarLink titulo="Comparação de senadores | Observatório do Senado" />
          </div>
          {escolhidos.length === 1 && <p className="corpo mt-2 text-tinta-2">Escolha mais um senador para comparar.</p>}
          {escolhidos.length > 1 && <p className="apoio mt-2 text-tinta-2 sm:hidden">Deslize a tabela para o lado para ver todos os senadores.</p>}
          <Tabela legenda={`Notas de ${escolhidos.map((s) => s.nome).join(', ')} em cada dimensão, de 0 a 100. ${dataRanking ? `Ranking de ${dataRanking}.` : ''}`} className="mt-4">
            <thead>
              <tr>
                <th scope="col" className="prende min-w-[104px] text-left">Dimensão</th>
                {escolhidos.map((s) => (
                  <th key={s.senadorCod} scope="col" className="min-w-[156px] text-left align-top">
                    <div className="flex items-start gap-2">
                      <FotoSenador src={s.fotoUrl} nome={s.nome} tamanho={40} />
                      <div className="min-w-0">
                        <Link href={caminhoSenador(s.senadorCod)} className="ligacao-sutil font-semibold">{s.nome}</Link>
                        <p className="apoio font-normal text-tinta-2">{s.partido}, {s.uf}</p>
                      </div>
                    </div>
                    <button type="button" className="ligacao mt-1 min-h-11 text-[14px] font-normal" onClick={() => tirar(s.senadorCod, s.nome)} aria-label={`Tirar ${s.nome} da comparação`}>
                      Tirar
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr className="font-semibold">
                <th scope="row" className="prende text-left">Nota final</th>
                {escolhidos.map((s) => (
                  <td key={s.senadorCod}><BarraNota nota={s.idsTotal} rotulo={`Nota final de ${s.nome}`} /></td>
                ))}
              </tr>
              <tr>
                <th scope="row" className="prende text-left">Posição</th>
                {escolhidos.map((s) => (
                  <td key={s.senadorCod} className="apoio align-top text-tinta-2">{fraseDaPosicao(s, posicaoDe(s, posicoes), concorrentes, leg.mesesMinPremio, leg.mesesMinPosicao)}</td>
                ))}
              </tr>
              {DIMENSOES.map((d) => (
                <tr key={d.chave}>
                  <th scope="row" className="prende text-left">
                    {d.nome}
                    <span className="apoio block font-normal text-tinta-2">peso {d.peso}%</span>
                  </th>
                  {escolhidos.map((s) => (
                    <td key={s.senadorCod}><BarraNota nota={s[d.chave]} rotulo={`${d.nome} de ${s.nome}`} /></td>
                  ))}
                </tr>
              ))}
              <tr>
                <th scope="row" className="prende text-left">Situação</th>
                {escolhidos.map((s) => (
                  <td key={s.senadorCod} className="apoio align-top text-tinta-2">
                    {emExercicio(s) ? 'Em exercício' : s.dataFimExercicio ? `Deixou o exercício em ${dataCurta(s.dataFimExercicio)}` : 'Fora de exercício'}
                  </td>
                ))}
              </tr>
            </tbody>
          </Tabela>
          <p className="ressalva mt-4 max-w-texto">
            A nota descreve atividade registrada e não mede mérito. Cada dimensão vai de 0 a 100, medida contra quem exerceu ao menos {textoReguaReferencia(leg)}.{' '}
            <Link className="ligacao" href="/metodologia/">Como a nota é calculada</Link>
          </p>
        </section>
      )}
    </div>
  )
}
