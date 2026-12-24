'use client'

import Link from 'next/link'
import { useEffect } from 'react'
import { useSearchParams } from 'next/navigation'
import { Estado } from '@/components/ui'
import { urlSenador } from '@/lib/senador'
import PerfilSenador from './PerfilSenador'

/** `/senador/?codigo=345`: abre o perfil no navegador e aponta o endereço canônico para a página própria. */
export default function SenadorLegado() {
  const codigo = (useSearchParams().get('codigo') ?? '').trim()
  const valido = /^\d{1,8}$/.test(codigo)

  useEffect(() => {
    if (!valido) return
    let link = document.querySelector<HTMLLinkElement>('link[rel="canonical"]')
    if (!link) {
      link = document.createElement('link')
      link.rel = 'canonical'
      document.head.appendChild(link)
    }
    link.href = urlSenador(codigo)
  }, [codigo, valido])

  if (!valido) {
    return <Estado tipo="vazio" altura={160} motivo={<><p>Faltou o código do senador no endereço.</p><Link className="ligacao" href="/">Escolher um senador na lista</Link></>} />
  }
  return <PerfilSenador codigo={codigo} />
}
