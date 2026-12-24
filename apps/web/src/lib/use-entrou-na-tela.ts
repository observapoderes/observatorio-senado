'use client'

import { useEffect, useState, type RefObject } from 'react'

/** Na primeira medida (a carga da página), basta esta fração do elemento estar na tela. */
const NA_CARGA = 0.1

/**
 * Passa a `true` na primeira vez que a fração pedida do elemento aparece na tela e não volta atrás: o que depende
 * disso acontece uma vez só, sem repetir ao rolar. Se o elemento já aparece na carga da página (10% dele ou mais),
 * vale `true` na hora: o que está na primeira tela não fica parado à espera da rolagem.
 * Sem `IntersectionObserver`, vale `true` desde a montagem.
 */
export function useEntrouNaTela(alvo: RefObject<Element | null>, fracao = 0.5): boolean {
  const [entrou, setEntrou] = useState(false)
  useEffect(() => {
    const el = alvo.current
    if (!el || typeof IntersectionObserver === 'undefined') {
      setEntrou(true)
      return
    }
    let primeira = true
    const obs = new IntersectionObserver(
      (entradas) => {
        const basta = primeira ? Math.min(NA_CARGA, fracao) : fracao
        primeira = false
        if (entradas.some((e) => e.intersectionRatio >= basta)) {
          setEntrou(true)
          obs.disconnect()
        }
      },
      { threshold: fracao },
    )
    obs.observe(el)
    return () => obs.disconnect()
  }, [alvo, fracao])
  return entrou
}
