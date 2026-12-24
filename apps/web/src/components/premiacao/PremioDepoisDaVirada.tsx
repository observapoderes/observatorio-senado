'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import AvisoBuildAntigo from '@/components/AvisoBuildAntigo'
import { Aviso } from '@/components/ui'
import {
  aberturaPremioNovo, caminhoArquivoPremiacao, legislaturaAnterior, premioAnteriorDivulgado, premioAnteriorEmApuracao,
  textoLinkVencedores,
} from '@/lib/legislatura'
import { useFaseMudou, useLegislatura, useLegislaturas } from '@/lib/legislatura-contexto'
import { situacaoDoPremio, type SituacaoPremio } from '@/lib/premio'

/** Estado do prêmio da legislatura corrente, de /api/premiacao (sem parâmetro). */
function useSituacao(legislatura?: number): { situacao: SituacaoPremio | null; pronto: boolean } {
  const [situacao, setSituacao] = useState<SituacaoPremio | null>(null)
  const [pronto, setPronto] = useState(false)
  useEffect(() => {
    let vivo = true
    situacaoDoPremio(legislatura).then((s) => {
      if (!vivo) return
      setSituacao(s)
      setPronto(true)
    })
    return () => {
      vivo = false
    }
  }, [legislatura])
  return { situacao, pronto }
}

/** Abertura da página do prêmio no começo de legislatura: as regras do prêmio da corrente e, se a API disser, quando os primeiros concorrem. */
export function AberturaPremioNovo() {
  const leg = useLegislatura()
  const { situacao } = useSituacao()
  const desatualizada = useFaseMudou()
  return (
    <>
      {desatualizada && <AvisoBuildAntigo className="mb-4 max-w-texto" />}
      <p className="corpo mt-3 max-w-texto">{aberturaPremioNovo(leg, situacao?.concorrentesAPartirDe ?? null)}</p>
    </>
  )
}

/**
 * No alto da página: o resultado do prêmio da legislatura anterior, lido de /api/premiacao?legislatura=<anterior>
 * enquanto a corrente não tem edição divulgada. Sem anterior ou sem resposta da API, não ocupa espaço.
 */
export function ResultadoDaAnterior() {
  const anterior = legislaturaAnterior(useLegislaturas())
  const { situacao } = useSituacao(anterior?.numero)
  if (!anterior || !situacao) return null
  return (
    <Aviso className="mb-10 max-w-texto">
      {situacao.divulgado ? (
        <>
          <p>{premioAnteriorDivulgado(anterior)}</p>
          <p className="mt-3">
            <Link href={caminhoArquivoPremiacao(anterior.numero)} prefetch={false} className="ligacao">
              {textoLinkVencedores(anterior)}
            </Link>
          </p>
        </>
      ) : (
        <p>{premioAnteriorEmApuracao(anterior)}</p>
      )}
    </Aviso>
  )
}
