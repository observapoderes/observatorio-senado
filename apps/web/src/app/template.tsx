'use client'

import { useEffect, useState, type ReactNode } from 'react'

/** A abertura inteira leva 340 ms (o terceiro grupo espera 100 ms e se move por 240 ms); aqui, com folga. */
const ABERTURA_MS = 500

/**
 * Abertura de página (DESIGN.md, seção 4). O Next monta este componente de novo a cada navegação: a classe `abre`
 * volta e os grupos da página entram outra vez. O movimento é só de CSS e parte da página pronta, então sem script
 * ela aparece inteira. Passada a abertura a classe sai, para um bloco que nasça depois (um aviso, um resultado)
 * não entrar animado. `display: contents`: a caixa não existe para o layout e as margens da página ficam como eram.
 */
export default function Template({ children }: { children: ReactNode }) {
  const [abrindo, setAbrindo] = useState(true)
  useEffect(() => {
    const espera = setTimeout(() => setAbrindo(false), ABERTURA_MS)
    return () => clearTimeout(espera)
  }, [])
  return <div className={abrindo ? 'contents abre' : 'contents'}>{children}</div>
}
