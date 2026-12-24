import type { Metadata } from 'next'

/**
 * Open Graph de uma página. A página que define `openGraph` substitui o do layout inteiro,
 * então imagem e nome do site precisam vir junto.
 */
export function openGraph(title: string, description: string, url: string, type: 'website' | 'article' = 'website'): NonNullable<Metadata['openGraph']> {
  return {
    title,
    description,
    url,
    type,
    siteName: 'Observatório do Senado',
    images: [{ url: '/og-image.png', width: 1200, height: 630, alt: 'Observatório do Senado: Índice de Desempenho Senatorial' }],
  }
}

/** `openGraph` e `twitter` de uma página, com título e descrição próprios (o `twitter` do layout vale para a inicial). */
export function redes(title: string, description: string, url: string, type: 'website' | 'article' = 'website'): Pick<Metadata, 'openGraph' | 'twitter'> {
  return {
    openGraph: openGraph(title, description, url, type),
    twitter: { card: 'summary_large_image', title, description, images: ['/og-image.png'] },
  }
}
