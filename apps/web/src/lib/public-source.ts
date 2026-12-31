import publication from '@/generated/public-source.json'
import { encodeSourceSegment } from '@/lib/source-path'

export interface PublicSourceFile {
  path: string
  content: string
  size: number
  sha256: string
}

export interface PublicSourcePublication {
  version: string
  publishedAt: string
  archiveUrl: string
  archiveSha256: string
  files: PublicSourceFile[]
}

export const sourcePublication = publication as PublicSourcePublication

export function sourceFileHref(filePath: string): string {
  const encodedPath = filePath.split('/').map(encodeSourceSegment).join('/')
  return `/codigo/${encodedPath}/`
}

export function findSourceFile(
  filePath: string,
): PublicSourceFile | undefined {
  return sourcePublication.files.find((file) => file.path === filePath)
}

/** Arquivo com página própria em /codigo/. Os endereços dos demais redirecionam para o GitHub (public/_redirects). */
export const temPaginaPropria = (filePath: string): boolean => filePath.startsWith('docs/')
