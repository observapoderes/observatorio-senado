'use client'

import { useEffect, useRef, useState } from 'react'
import { MIN_VOTOS_PERCENTUAL, getPainelConsulta, type PainelConsulta, type SenadorConsulta } from '@/lib/consulta'
import { dataDoInstante, inteiro, nota } from '@/lib/formato'
import { Estado } from '@/components/ui'
import { caminhoArquivoVoto, fraseVotoArquivoVazio, fraseVotoSemPainel, fraseVotoVazio, tituloVotoVazio } from '@/lib/legislatura'
import { useLegislatura, useNumeroDoArquivo } from '@/lib/legislatura-contexto'
import { useCarga } from './useCarga'

/** Só consulta o painel (cerca de 500 KB) quando esta parte da página chega perto da tela. */
function useVisivel<T extends HTMLElement>(): [React.RefObject<T | null>, boolean] {
  const ref = useRef<T | null>(null)
  const [visivel, setVisivel] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el || typeof IntersectionObserver === 'undefined') {
      setVisivel(true)
      return
    }
    const obs = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && setVisivel(true), { rootMargin: '400px' })
    obs.observe(el)
    return () => obs.disconnect()
  }, [])
  return [ref, visivel]
}

function Corpo({ s, atualizadoEm }: { s: SenadorConsulta; atualizadoEm: string }) {
  const lados = s.conforme + s.contrario
  const resto = s.abstencao + s.semVoto
  return (
    <>
      {lados === 0 ? (
        <p className="corpo">Nos projetos do painel, este senador não votou Sim nem Não em nenhum com consulta pública válida.</p>
      ) : lados < MIN_VOTOS_PERCENTUAL ? (
        <p className="corpo">
          Votou do mesmo lado que a maioria da consulta pública em {inteiro(s.conforme)} e do lado contrário em {inteiro(s.contrario)} {lados === 1 ? 'projeto' : 'projetos'}. São poucos para calcular um percentual.
        </p>
      ) : (
        <p className="corpo">
          Votou do mesmo lado que a maioria da consulta pública em <strong className="num">{inteiro(s.conforme)} de {inteiro(lados)}</strong> projetos em que votou Sim ou Não{s.pct !== null ? ` (${nota(s.pct)}%)` : ''}.
        </p>
      )}
      {resto > 0 && <p className="apoio mt-1 text-tinta-2">Em outros {inteiro(resto)}, absteve-se ou não votou.</p>}
      <p className="apoio mt-1 text-tinta-2">Painel de {dataDoInstante(atualizadoEm)}. Esta comparação não entra na nota.</p>
    </>
  )
}

/** 503 é o painel da legislatura nova ainda não gravado: vale como painel sem senadores, não como falha. */
const painelOuVazio = (legislatura?: number): Promise<PainelConsulta> =>
  getPainelConsulta(legislatura).catch((e: { status?: number }) =>
    e?.status === 503 ? ({ atualizadoEm: '', senadores: [], projetos: [], semPainel: true } as unknown as PainelConsulta & { semPainel: true }) : Promise.reject(e),
  )

/** Compara o voto do senador com a consulta pública do e-Cidadania e leva ao recorte dele no painel. */
export default function ConsultaLinha({ codigo }: { codigo: string }) {
  const [ref, visivel] = useVisivel<HTMLDivElement>()
  const leg = useLegislatura()
  const arquivo = useNumeroDoArquivo()
  const { estado, dados, tentar } = useCarga(() => (visivel ? painelOuVazio(arquivo) : new Promise<never>(() => {})), `${visivel}`)
  const s = dados?.senadores.find((x) => String(x.codigo) === codigo)
  // Painel sem nenhum projeto votado (200 vazio, ou 503 antes do primeiro cálculo): estado vazio, não "Buscando".
  const painelVazio = !!dados && dados.projetos.length === 0
  const base = arquivo ? caminhoArquivoVoto(arquivo) : '/voto-e-consulta/'

  return (
    <div ref={ref} className="max-w-texto">
      {!visivel || estado === 'carregando' ? (
        <Estado tipo="carregando" texto="Buscando a comparação com a consulta pública" altura={72} />
      ) : estado === 'falhou' ? (
        <Estado tipo="falhou" texto="Não foi possível carregar a comparação com a consulta pública." aoTentar={tentar} altura={72} />
      ) : painelVazio ? (
        <p className="corpo text-tinta-2">{arquivo ? fraseVotoArquivoVazio(leg) : (dados as { semPainel?: boolean }).semPainel ? fraseVotoSemPainel(leg, false) : `${tituloVotoVazio(leg)}. ${fraseVotoVazio(leg, false)}`}</p>
      ) : s && dados ? (
        <Corpo s={s} atualizadoEm={dados.atualizadoEm} />
      ) : (
        <p className="corpo text-tinta-2">Este senador não aparece no painel de voto e consulta pública.</p>
      )}
      <p className="mt-3">
        <a className="ligacao" href={`${base}?ver=senadores&senador=${encodeURIComponent(codigo)}`}>Ver o recorte deste senador no painel</a>
      </p>
    </div>
  )
}
