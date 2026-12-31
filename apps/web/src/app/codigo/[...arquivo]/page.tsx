import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { findSourceFile, sourcePublication, temPaginaPropria } from '@/lib/public-source'
import {
  decodeSourceSegment,
  encodeSourceSegment,
} from '@/lib/source-path'

type PageProps = {
  params: Promise<{ arquivo: string[] }>
}

export const dynamicParams = false

export function generateStaticParams() {
  return sourcePublication.files.filter((file) => temPaginaPropria(file.path)).map((file) => ({
    arquivo: file.path.split('/').map(encodeSourceSegment),
  }))
}

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { arquivo } = await params
  const file = findSourceFile(arquivo.map(decodeSourceSegment).join('/'))

  return {
    title: file
      ? `${file.path} | Código auditável`
      : 'Arquivo não encontrado',
    description: file
      ? `Código auditável do arquivo ${file.path}.`
      : undefined,
  }
}

function extensionLabel(filePath: string): string {
  const extension = filePath.split('.').pop()
  return extension && extension !== filePath ? extension.toUpperCase() : 'TXT'
}

export default async function CodigoArquivoPage({ params }: PageProps) {
  const { arquivo } = await params
  const file = findSourceFile(arquivo.map(decodeSourceSegment).join('/'))

  if (!file) notFound()

  const lines = file.content ? file.content.split('\n').length : 0

  return (
    <>
      <nav aria-label="Navegação do código">
        <Link href="/codigo/" prefetch={false} className="ligacao inline-flex min-h-11 items-center">
          Voltar à página do código
        </Link>
      </nav>

      <header className="mt-4 border-t border-tinta pt-2">
        <h1 className="break-all text-[20px] font-semibold leading-8 text-tinta sm:text-[24px]" style={{ fontFamily: 'ui-monospace, Menlo, Consolas, monospace' }}>
          {file.path}
        </h1>
        <p className="apoio mt-2 flex flex-wrap items-center gap-x-3 text-tinta-2">
          <span className="etiqueta">{extensionLabel(file.path)}</span>
          <span>{lines.toLocaleString('pt-BR')} linhas</span>
          <span>{file.size.toLocaleString('pt-BR')} bytes</span>
          <span>edição {sourcePublication.version}</span>
        </p>
        <p className="apoio mt-3 text-tinta-2">SHA-256</p>
        <p className="break-all text-[14px] text-tinta" style={{ fontFamily: 'ui-monospace, Menlo, Consolas, monospace' }}>
          {file.sha256}
        </p>
      </header>

      <pre
        tabIndex={0}
        aria-label={`Conteúdo de ${file.path}`}
        className="mt-6 max-h-[72vh] max-w-full overflow-auto bg-gelo p-4 text-[13px] leading-6 text-tinta"
        style={{ fontFamily: 'ui-monospace, Menlo, Consolas, monospace' }}
      >
        <code>{file.content}</code>
      </pre>
    </>
  )
}
