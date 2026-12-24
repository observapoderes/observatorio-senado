'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { urlDaApi } from '@/lib/api'
import { dataDoInstante } from '@/lib/formato'


interface Meta {
  computedAt?: string
  premio?: { elegiveis?: number; total?: number }
}

/** Quantos senadores concorrem hoje, lido de /api/ranking/meta. Se a leitura falha, a frase some: a página não depende dela. */
export default function ConcorrentesHoje() {
  const [meta, setMeta] = useState<Meta | null>(null)

  useEffect(() => {
    const ctl = new AbortController()
    fetch(urlDaApi('/api/ranking/meta'), { signal: ctl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((m: Meta | null) => setMeta(m))
      .catch(() => setMeta(null))
    return () => ctl.abort()
  }, [])

  const n = meta?.premio?.elegiveis
  const total = meta?.premio?.total
  if (typeof n !== 'number' || typeof total !== 'number') return null
  return (
    <p className="corpo mt-3">
      Hoje concorrem {n} dos {total} senadores da legislatura (ranking de {dataDoInstante(meta?.computedAt)}).{' '}
      <Link href="/?ver=premio" className="ligacao">Ver a lista dos que concorrem</Link>
    </p>
  )
}
