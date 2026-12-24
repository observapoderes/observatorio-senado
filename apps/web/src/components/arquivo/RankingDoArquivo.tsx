'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { getRanking } from '@/lib/api'
import { dataDoInstante } from '@/lib/formato'
import { FILTROS_INICIAIS, calcularPosicoes, concorre, type Filtros } from '@/lib/inicial'
import { useLegislatura } from '@/lib/legislatura-contexto'
import type { RankingResponse } from '@/lib/types'
import Lista from '@/components/inicial/Lista'
import type { Situacao } from '@/components/inicial/EstadoEscolhido'

const FILTROS_DO_ARQUIVO: Filtros = { ...FILTROS_INICIAIS, ver: 'premio' }

/** O ranking final de uma legislatura arquivada: a mesma tabela do ranking corrente em fase plena. */
export default function RankingDoArquivo({ numero }: { numero: number }) {
  const leg = useLegislatura()
  const [filtros, setFiltros] = useState<Filtros>(FILTROS_DO_ARQUIVO)
  const [situacao, setSituacao] = useState<Situacao>('carregando')
  const [ranking, setRanking] = useState<RankingResponse | null>(null)

  const carregar = useCallback(() => {
    setSituacao('carregando')
    getRanking({ legislatura: numero })
      .then((r) => {
        if (!r.data?.length) throw new Error('ranking vazio')
        setRanking(r)
        setSituacao('ok')
      })
      .catch(() => setSituacao('falhou'))
  }, [numero])
  useEffect(carregar, [carregar])

  const mudar = useCallback((parcial: Partial<Filtros>) => setFiltros((atual) => ({ ...atual, ...parcial })), [])
  const scores = useMemo(() => ranking?.data ?? [], [ranking])
  const posicoes = useMemo(() => calcularPosicoes(scores, leg.mesesMinPremio), [scores, leg.mesesMinPremio])
  const concorrentes = ranking?.concorrentes ?? scores.filter((s) => concorre(s, leg.mesesMinPremio)).length

  return (
    <section className="secao" aria-labelledby="todos">
      <h2 id="todos" className="titulo-secao">Todos os senadores da legislatura</h2>
      <Lista situacao={situacao} scores={scores} filtros={filtros} posicoes={posicoes} concorrentes={concorrentes} dataRanking={dataDoInstante(ranking?.computedAt)} aoMudar={mudar} aoTentar={carregar} />
    </section>
  )
}
