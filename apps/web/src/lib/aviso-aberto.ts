'use client'

import { useSyncExternalStore } from 'react'

/**
 * O aviso de novidade cobre a página inicial na primeira visita. Enquanto ele vai abrir ou está aberto, o que se
 * move atrás dele espera (as 81 cadeiras), para o movimento não acontecer escondido.
 */
let pendente = false
const ouvintes = new Set<() => void>()

/** Quem abre o aviso marca `true` ao decidir abrir e `false` ao fechar (ou ao desistir de abrir). */
export function marcarAviso(valor: boolean) {
  if (pendente === valor) return
  pendente = valor
  ouvintes.forEach((ouvinte) => ouvinte())
}

const assinar = (ouvinte: () => void) => {
  ouvintes.add(ouvinte)
  return () => {
    ouvintes.delete(ouvinte)
  }
}

/** `false` enquanto o aviso de novidade vai abrir ou está aberto. */
export function useSemAviso(): boolean {
  return useSyncExternalStore(
    assinar,
    () => !pendente,
    () => true,
  )
}
