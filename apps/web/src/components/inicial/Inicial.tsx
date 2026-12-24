'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { getRanking } from '@/lib/api'
import { getPainelConsulta } from '@/lib/consulta'
import { dataDoInstante, diasDesde } from '@/lib/formato'
import { temNota } from '@/lib/senador'
import { FILTROS_INICIAIS, calcularPosicoes, concorre, lerEndereco, montarEndereco, type Filtros } from '@/lib/inicial'
import type { RankingResponse } from '@/lib/types'
import AoMudarEndereco from '@/components/AoMudarEndereco'
import NewsletterForm from '@/components/NewsletterForm'
import { Aviso } from '@/components/ui'
import Abertura from './Abertura'
import Cadeiras from './Cadeiras'
import { useFaseMudou, useLegislatura, useLegislaturas } from '@/lib/legislatura-contexto'
import AvisoBuildAntigo from '@/components/AvisoBuildAntigo'
import AvisoFase from './AvisoFase'
import ComoLer from './ComoLer'
import EstadoEscolhido, { type Situacao } from './EstadoEscolhido'
import Lista from './Lista'
import VotoConsulta, { type ResumoConsulta } from './VotoConsulta'

/** Depois destes dias sem recálculo, a página avisa (a atualização é semanal). */
const DIAS_ATRASO = 8

/**
 * Página inicial. Uma chamada ao ranking (todos os 108, filtro no navegador) e uma à consulta pública.
 * Estado e filtros vivem no endereço (`?uf=SP&ver=exercicio`); o voltar do navegador restaura o anterior.
 */
export default function Inicial() {
  const leg = useLegislatura()
  const legislaturas = useLegislaturas()
  const [filtros, setFiltros] = useState<Filtros>(FILTROS_INICIAIS)
  const [situacao, setSituacao] = useState<Situacao>('carregando')
  const [ranking, setRanking] = useState<RankingResponse | null>(null)
  const [consulta, setConsulta] = useState<ResumoConsulta | null>(null)

  // Endereço -> estado, na entrada e no voltar/avançar do navegador.
  const lerFiltros = useCallback(() => setFiltros(lerEndereco(window.location.search)), [])
  useEffect(() => {
    lerFiltros()
    window.addEventListener('popstate', lerFiltros)
    return () => window.removeEventListener('popstate', lerFiltros)
  }, [lerFiltros])

  const carregar = useCallback(() => {
    setSituacao('carregando')
    getRanking()
      .then((r) => {
        // Ranking vazio não é "nenhum senador em exercício": é cálculo que falta.
        // Exceção: começo de legislatura, quando a coorte nova ainda não foi calculada e a API diz isso (`fase: registros`).
        if (!r.data?.length && r.fase !== 'registros') throw new Error('ranking vazio')
        setRanking(r)
        setSituacao('ok')
      })
      .catch(() => setSituacao('falhou'))
  }, [])
  useEffect(carregar, [carregar])

  // Segunda e última chamada: o número do dia do "Voto e consulta pública". Falhar aqui não derruba a página.
  // O painel inteiro pesa quase meio megabyte: só é buscado quando a seção está perto de aparecer na tela.
  useEffect(() => {
    if (situacao !== 'ok') return
    const alvo = document.getElementById('voto-consulta')
    const buscar = () =>
      getPainelConsulta()
        .then((p) => setConsulta({ pct: p.geral.pct, projetos: p.cobertura.projetosNaConta, atualizadoEm: p.atualizadoEm }))
        .catch(() => setConsulta(null))
    if (!alvo || typeof IntersectionObserver === 'undefined') {
      buscar()
      return
    }
    const obs = new IntersectionObserver(
      (e) => {
        if (e.some((x) => x.isIntersecting)) {
          obs.disconnect()
          buscar()
        }
      },
      { rootMargin: '600px 0px' },
    )
    obs.observe(alvo)
    return () => obs.disconnect()
  }, [situacao])

  const mudar = useCallback((parcial: Partial<Filtros>, empurrar = false) => {
    setFiltros((atual) => {
      const prox = { ...atual, ...parcial }
      const alvo = window.location.pathname + montarEndereco(prox)
      if (alvo !== window.location.pathname + window.location.search) {
        if (empurrar || 'uf' in parcial) window.history.pushState(null, '', alvo)
        else window.history.replaceState(null, '', alvo)
      }
      return prox
    })
  }, [])

  const escolherNoGrafico = (uf: string) => {
    mudar({ uf })
    // O bloco do estado nasce abaixo do gráfico; leva o foco até ele para não passar despercebido.
    requestAnimationFrame(() => {
      const alvo = document.getElementById('estado')
      alvo?.scrollIntoView({ block: 'start' })
      alvo?.focus({ preventScroll: true })
    })
  }

  const desatualizada = useFaseMudou()
  const scores = useMemo(() => ranking?.data ?? [], [ranking])
  // Quem decide "sem nota" é o dado recebido: ninguém com nota, ou a própria resposta dizendo que não publica. Antes da resposta, o build.
  const semNota = ranking ? ranking.publicaNota === false || !scores.some(temNota) : !leg.publicaNota
  // Sem nota, não se ordena por nota: a lista abre por nome.
  const filtrosDaLista = useMemo<Filtros>(
    () => (semNota && !['nome', 'partido', 'uf'].includes(filtros.ordenar) ? { ...filtros, ordenar: 'nome', sentido: 'asc' } : filtros),
    [semNota, filtros],
  )
  const posicoes = useMemo(() => calcularPosicoes(scores, leg.mesesMinPremio), [scores, leg.mesesMinPremio])
  const concorrentes = ranking?.concorrentes ?? scores.filter((s) => concorre(s, leg.mesesMinPremio)).length
  const dataRanking = dataDoInstante(ranking?.computedAt)
  const dias = ranking?.computedAt ? diasDesde(ranking.computedAt) : 0

  return (
    <>
      <AoMudarEndereco aoMudar={lerFiltros} />
      <Abertura uf={filtros.uf} aoEscolher={(uf) => mudar({ uf })} dataRanking={dataRanking} />
      {desatualizada && <AvisoBuildAntigo className="mt-8 max-w-texto" />}
      <AvisoFase legislaturas={legislaturas} />

      <section className="secao" aria-labelledby="cadeiras">
        <h2 id="cadeiras" className="titulo-secao">
          Quem ocupa as 81 cadeiras hoje
        </h2>
        <Cadeiras scores={situacao === 'ok' ? scores : null} uf={filtros.uf} aoEscolher={escolherNoGrafico} />
        {filtros.uf && (
          <EstadoEscolhido
            uf={filtros.uf}
            situacao={situacao}
            scores={scores}
            posicoes={posicoes}
            concorrentes={concorrentes}
            semNota={semNota}
            aoTentar={carregar}
            aoLimpar={() => mudar({ uf: '' })}
          />
        )}
      </section>

      <section className="secao" aria-labelledby="todos">
        <h2 id="todos" className="titulo-secao">
          Todos os senadores da legislatura
        </h2>
        {situacao === 'ok' && dias > DIAS_ATRASO && (
          <Aviso className="mt-3 max-w-texto" titulo="O ranking está atrasado">
            <p>
              O último cálculo é de {dataRanking}, há {dias} dias. A atualização é semanal, então as notas abaixo podem não incluir a semana mais recente.
            </p>
          </Aviso>
        )}
        <Lista
          situacao={situacao}
          scores={scores}
          filtros={filtrosDaLista}
          posicoes={posicoes}
          concorrentes={concorrentes}
          dataRanking={dataRanking}
          semNota={semNota}
          aoMudar={mudar}
          aoTentar={carregar}
        />
      </section>

      {!semNota && <ComoLer />}
      <VotoConsulta resumo={consulta} />

      <section className="secao" aria-labelledby="newsletter">
        <h2 id="newsletter" className="titulo-secao">
          Receba o resumo da semana por e-mail
        </h2>
        <p className="corpo mt-3 max-w-texto">Uma edição por semana, com o que mudou no ranking e nas votações. Você cancela quando quiser.</p>
        <div className="mt-4 max-w-[520px]">
          <NewsletterForm variant="inline" />
        </div>
      </section>
    </>
  )
}
