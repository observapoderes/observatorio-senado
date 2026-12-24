import Link from 'next/link'
import { Aviso } from '@/components/ui'
import {
  avisoParcial, caminhoArquivo, legislaturaAnterior, paragrafoAvisoRegistros, rotuloDoArquivo, tituloAvisoRegistros,
  type RespostaLegislatura,
} from '@/lib/legislatura'

/**
 * Aviso da página inicial no começo de legislatura: na fase de registros (sem nota) diz quando a nota sai e leva ao
 * ranking da legislatura anterior; na fase parcial diz que a nota é parcial. Na fase plena não aparece.
 */
export default function AvisoFase({ legislaturas }: { legislaturas: RespostaLegislatura }) {
  const { corrente } = legislaturas
  const anterior = legislaturaAnterior(legislaturas)
  if (corrente.fase === 'registros') {
    return (
      <Aviso className="mt-8 max-w-texto" titulo={tituloAvisoRegistros(corrente)}>
        <p>
          {paragrafoAvisoRegistros(corrente)}
          {anterior && (
            <>
              {' '}
              Veja o{' '}
              <Link href={caminhoArquivo(anterior.numero)} prefetch={false} className="ligacao">
                {rotuloDoArquivo(anterior)}
              </Link>
              .
            </>
          )}
        </p>
      </Aviso>
    )
  }
  if (corrente.fase === 'parcial') {
    return (
      <Aviso className="mt-8 max-w-texto">
        <p>{avisoParcial(corrente)}</p>
      </Aviso>
    )
  }
  return null
}
