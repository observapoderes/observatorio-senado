'use client'

import { useEffect, useState, type ReactNode } from 'react'

/**
 * A página 404 serve `/senador/<codigo>/` quando o senador não existia no último build (por exemplo, um suplente
 * empossado depois dele). Nesse caso leva à rota dinâmica `/senador/?codigo=<codigo>`, que busca tudo no navegador.
 */
export default function RotaSenadorAusente({ children }: { children: ReactNode }) {
  const [codigo, setCodigo] = useState<string | null>(null)
  useEffect(() => {
    const m = /^\/senador\/(\d{1,8})\/?$/.exec(window.location.pathname)
    if (!m) return
    setCodigo(m[1])
    window.location.replace(`/senador/?codigo=${m[1]}${window.location.search.replace(/^\?/, '&')}`)
  }, [])
  if (codigo) return <p role="status" className="corpo text-tinta-2">Abrindo a página do senador</p>
  return <>{children}</>
}
