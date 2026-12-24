import type { ReactNode } from 'react'

/** Seção de página de leitura: fio de 1 px, título logo abaixo e texto na medida de 68 caracteres. */
export function Secao({ id, titulo, children, className = '' }: { id: string; titulo: string; children: ReactNode; className?: string }) {
  return (
    <section id={id} className={`secao scroll-mt-6 ${className}`}>
      <h2 className="titulo-secao mt-2">{titulo}</h2>
      {children}
    </section>
  )
}

export function P({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <p className={`corpo texto-medida mt-3 ${className}`}>{children}</p>
}

export function Lista({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <ul className={`corpo texto-medida mt-3 list-disc space-y-1.5 pl-5 ${className}`}>{children}</ul>
}

/** Fórmula ou trecho de código em bloco: fonte monoespaçada de 14 px, rolagem horizontal. */
export function Bloco({ children, rotulo }: { children: string; rotulo?: string }) {
  return (
    <pre
      tabIndex={0}
      aria-label={rotulo}
      className="mt-3 max-w-full overflow-x-auto bg-gelo p-4 text-[14px] leading-6 text-tinta"
      style={{ fontFamily: 'ui-monospace, Menlo, Consolas, monospace' }}
    >
      {children}
    </pre>
  )
}

/** Código em linha. */
export function Cod({ children }: { children: ReactNode }) {
  return (
    <code className="text-[14px]" style={{ fontFamily: 'ui-monospace, Menlo, Consolas, monospace' }}>
      {children}
    </code>
  )
}

export function Externa({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a className="ligacao" href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  )
}
