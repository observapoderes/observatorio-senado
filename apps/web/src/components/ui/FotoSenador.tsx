'use client'

import { useEffect, useState } from 'react'

const iniciais = (nome: string) => {
  const p = nome.replace(/^(senador|senadora)\s+/i, '').split(/\s+/).filter((x) => x.length > 2 || /^[A-ZÁÉÍÓÚÂÊÔÃÕÇ]/.test(x))
  return ((p[0]?.[0] ?? '') + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase()
}

/** Foto redonda de tamanho fixo, em https, preguiçosa. Se falhar, mostra as iniciais. `alt` fica vazio: o nome vai ao lado. */
export function FotoSenador({ src, nome, tamanho = 48, className = '' }: { src?: string | null; nome: string; tamanho?: number; className?: string }) {
  const url = src ? src.replace(/^http:\/\//i, 'https://') : ''
  const [falhou, setFalhou] = useState(!url)
  useEffect(() => setFalhou(!url), [url])
  const estilo = { width: tamanho, height: tamanho }
  if (falhou) {
    return (
      <span
        aria-hidden="true"
        className={`inline-flex shrink-0 items-center justify-center rounded-full bg-gelo font-semibold text-tinta-2 ${className}`}
        style={{ ...estilo, fontSize: Math.max(12, Math.round(tamanho * 0.34)) }}
      >
        {iniciais(nome)}
      </span>
    )
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={url}
      alt=""
      width={tamanho}
      height={tamanho}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFalhou(true)}
      className={`shrink-0 rounded-full bg-gelo object-cover ${className}`}
      style={estilo}
    />
  )
}
