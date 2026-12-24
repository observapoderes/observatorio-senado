'use client'

import { useLayoutEffect, useState, type RefObject } from 'react'

export interface Traco {
  x: number
  largura: number
}

/**
 * Posição do traço da aba ativa dentro do grupo `.abas`, para ele deslizar de uma aba à outra (DESIGN.md, seção 4).
 * Mede a aba marcada com `aria-selected` ou `aria-current` depois de cada troca e quando a largura das abas muda
 * (a fonte que chega, a janela que encolhe). Enquanto não há medida, vale o traço fixo do CSS, desenhado na própria aba.
 */
export function useTraco(grupo: RefObject<HTMLElement | null>, valor: string): Traco | null {
  const [traco, setTraco] = useState<Traco | null>(null)
  useLayoutEffect(() => {
    const el = grupo.current
    if (!el) return
    const medir = () => {
      const ativa = el.querySelector<HTMLElement>('.aba[aria-selected="true"], .aba[aria-current="page"]')
      const novo = ativa && ativa.offsetWidth > 0 ? { x: ativa.offsetLeft, largura: ativa.offsetWidth } : null
      setTraco((antes) => (antes?.x === novo?.x && antes?.largura === novo?.largura ? antes : novo))
    }
    medir()
    if (typeof ResizeObserver === 'undefined') return
    const obs = new ResizeObserver(medir)
    el.querySelectorAll('.aba').forEach((a) => obs.observe(a))
    return () => obs.disconnect()
  }, [grupo, valor])
  return traco
}

/** O traço que desliza. Vai dentro do grupo `.abas`, que recebe `data-traco` quando há medida. */
export const estiloDoTraco = (t: Traco) => ({ transform: `translateX(${t.x}px) scaleX(${t.largura})` })
