'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Aviso } from '@/components/ui'
import ResultadosDivulgados from '@/components/premiacao/ResultadosDivulgados'
import { premioAnteriorDivulgado, premioAnteriorEmApuracao, type LegislaturaArquivada } from '@/lib/legislatura'
import { situacaoDoPremio, type SituacaoPremio } from '@/lib/premio'

/** Resultado do prêmio de uma legislatura arquivada: os vencedores, se divulgados; senão, que a apuração segue. */
export default function ResultadoPremioArquivo({ arquivo }: { arquivo: LegislaturaArquivada }) {
  const [situacao, setSituacao] = useState<SituacaoPremio | null>(null)
  const [pronto, setPronto] = useState(false)
  useEffect(() => {
    let vivo = true
    situacaoDoPremio(arquivo.numero).then((s) => {
      if (!vivo) return
      setSituacao(s)
      setPronto(true)
    })
    return () => {
      vivo = false
    }
  }, [arquivo.numero])

  if (!pronto) return <p role="status" className="corpo mt-8 text-tinta-2">Buscando o resultado do prêmio</p>
  if (!situacao) return <p role="status" className="corpo mt-8 max-w-texto">Não foi possível buscar o resultado do prêmio agora. Recarregue a página para tentar de novo.</p>
  return situacao.divulgado ? (
    <>
      <Aviso className="mt-8 max-w-texto"><p>{premioAnteriorDivulgado(arquivo)}</p></Aviso>
      <ResultadosDivulgados legislatura={arquivo.numero} />
    </>
  ) : (
    <Aviso className="mt-8 max-w-texto">
      <p>{premioAnteriorEmApuracao(arquivo)}</p>
      <p className="mt-3"><Link href="/premiacao/" className="ligacao">Regras e categorias do prêmio</Link></p>
    </Aviso>
  )
}
