import Link from 'next/link'
import type { ReactNode } from 'react'
import { FOTOS, fontes, type NomeFoto } from '@/lib/fotos'

/**
 * Abertura de página sobre foto, de borda a borda (DESIGN.md, seção 7).
 * O véu é liso, na opacidade medida para cada foto em lib/fotos.ts, para o texto
 * branco ter contraste AA. A foto é decorativa; quem informa é o texto.
 */
export default function FotoFundo({
  foto,
  prioridade,
  className = '',
  emCaixa = false,
  children,
}: {
  foto: NomeFoto
  /** A abertura está sempre no alto da página: carrega sem esperar (padrão). Dentro do diálogo fechado, adia. */
  prioridade?: boolean
  /** Altura e espaços do miolo. */
  className?: string
  /** Dentro de um diálogo ou caixa: não sai da moldura da página. */
  emCaixa?: boolean
  children: ReactNode
}) {
  const f = FOTOS[foto]
  const alta = prioridade ?? !emCaixa
  return (
    <div className={`sobre-foto ${emCaixa ? 'sobre-foto-caixa ' : ''}relative isolate overflow-hidden bg-tinta text-papel`}>
      <picture>
        <source type="image/avif" srcSet={fontes(foto, 'avif')} sizes="100vw" />
        <img
          src={`/fotos/${foto}-1024.webp`}
          srcSet={fontes(foto, 'webp')}
          sizes="100vw"
          width={f.largura}
          height={f.altura}
          alt=""
          loading={alta ? 'eager' : 'lazy'}
          fetchPriority={alta ? 'high' : 'auto'}
          decoding="async"
          className="absolute inset-0 -z-20 h-full w-full object-cover"
          style={{ objectPosition: f.foco }}
        />
      </picture>
      <div aria-hidden="true" className="absolute inset-0 -z-10 bg-tinta" style={{ opacity: f.veu }} />
      <div className={`sobre-foto-miolo mx-auto flex min-h-[240px] max-w-conteudo flex-col justify-end px-4 pb-9 pt-12 sm:min-h-[320px] sm:px-6 lg:px-10 ${className}`}>
        {children}
      </div>
      <Link href={`/creditos/#${foto}`} prefetch={false} className="credito-foto">
        Foto: {f.autor}/Agência Senado
      </Link>
    </div>
  )
}
