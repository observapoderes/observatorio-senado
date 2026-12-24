import { Aviso } from '@/components/ui'

/** A fase da legislatura mudou depois que a página foi gerada. Recarregar não resolve: a página se atualiza quando o site for publicado de novo. */
export default function AvisoBuildAntigo({ className = 'mt-4 max-w-texto' }: { className?: string }) {
  return (
    <div role="status">
      <Aviso className={className} titulo="Esta página está desatualizada">
        <p>Os dados mudaram de fase desde que a página foi gerada. O site está sendo atualizado.</p>
      </Aviso>
    </div>
  )
}
