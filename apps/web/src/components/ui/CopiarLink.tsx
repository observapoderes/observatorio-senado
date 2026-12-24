'use client'

import { useState } from 'react'

/** Compartilha (navigator.share, quando há) ou copia o endereço. Sem `url`, usa o da página. */
export function CopiarLink({ url, titulo, rotulo = 'Copiar link', className = 'botao botao-secundario' }: { url?: string; titulo?: string; rotulo?: string; className?: string }) {
  const [aviso, setAviso] = useState('')

  const acionar = async () => {
    const alvo = url ?? window.location.href
    try {
      if (typeof navigator.share === 'function') {
        await navigator.share({ url: alvo, title: titulo ?? document.title })
        return
      }
      await navigator.clipboard.writeText(alvo)
      setAviso('Link copiado')
    } catch (e) {
      if ((e as Error)?.name === 'AbortError') return // a pessoa fechou a folha de compartilhamento
      setAviso('Não foi possível copiar. Copie o endereço pela barra do navegador.')
    }
    setTimeout(() => setAviso(''), 4000)
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-3">
      <button type="button" className={className} onClick={acionar}>
        {rotulo}
      </button>
      <span role="status" aria-live="polite" className="apoio text-tinta-2">
        {aviso}
      </span>
    </span>
  )
}
