'use client'

import { useState } from 'react'

/** Copia um texto e diz o que aconteceu. Se o navegador recusar, mostra o texto para a pessoa copiar à mão. */
export function CopiarTexto({ texto, rotulo, avisoOk, className = 'botao botao-secundario', mostrarTextoSeFalhar = true }: { texto: string; rotulo: string; avisoOk: string; className?: string; mostrarTextoSeFalhar?: boolean }) {
  const [aviso, setAviso] = useState('')
  const [falhou, setFalhou] = useState(false)
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(texto)
      setFalhou(false)
      setAviso(avisoOk)
    } catch {
      setFalhou(true)
      setAviso('Não foi possível copiar sozinho. Selecione e copie o texto abaixo.')
    }
    setTimeout(() => setAviso(''), 5000)
  }
  return (
    <span className="inline-flex flex-col gap-2">
      <span className="inline-flex flex-wrap items-center gap-3">
        <button type="button" className={className} onClick={copiar}>
          {rotulo}
        </button>
        <span role="status" aria-live="polite" className="apoio text-tinta-2">
          {aviso}
        </span>
      </span>
      {falhou && mostrarTextoSeFalhar && <span className="apoio max-w-[60ch] select-all rounded-sm bg-gelo p-2">{texto}</span>}
    </span>
  )
}
