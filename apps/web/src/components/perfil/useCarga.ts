'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

export type EstadoCarga = 'carregando' | 'falhou' | 'ok'

/**
 * Busca um dado quando `chave` muda e guarda o estado em três valores (carregando, falhou, ok).
 * Resposta de uma busca antiga é descartada. `tentar` repete a busca atual.
 */
export function useCarga<T>(buscar: () => Promise<T>, chave: string): { estado: EstadoCarga; dados: T | null; tentar: () => void } {
  const [estado, setEstado] = useState<EstadoCarga>('carregando')
  const [dados, setDados] = useState<T | null>(null)
  const [tentativa, setTentativa] = useState(0)
  const buscarRef = useRef(buscar)
  buscarRef.current = buscar

  useEffect(() => {
    let vivo = true
    setEstado('carregando')
    buscarRef
      .current()
      .then((r) => {
        if (!vivo) return
        setDados(r)
        setEstado('ok')
      })
      .catch(() => {
        if (vivo) setEstado('falhou')
      })
    return () => {
      vivo = false
    }
  }, [chave, tentativa])

  const tentar = useCallback(() => setTentativa((n) => n + 1), [])
  return { estado, dados, tentar }
}
