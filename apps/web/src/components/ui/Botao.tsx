import type { ButtonHTMLAttributes } from 'react'

export type VarianteBotao = 'principal' | 'secundario' | 'perigo'

/** Classes de botão para usar em `<Link>` ou `<a>` (ligação que parece botão). */
export const estiloBotao = (variante: VarianteBotao = 'secundario', extra = '') => `botao botao-${variante} ${extra}`.trim()

/** Botão de 44 px. Um `principal` por tela; `perigo` só para ação que apaga. Texto diz o que acontece. */
export function Botao({ variante = 'secundario', className = '', type = 'button', ...resto }: ButtonHTMLAttributes<HTMLButtonElement> & { variante?: VarianteBotao }) {
  return <button type={type} className={estiloBotao(variante, className)} {...resto} />
}

/**
 * Rótulo de botão de envio que troca de texto sem mudar a largura do botão: os dois textos ocupam a mesma célula,
 * que fica com a largura do maior, e só o da vez aparece e é lido.
 */
export function RotuloDeEnvio({ parado, enviando, ocupado }: { parado: string; enviando: string; ocupado: boolean }) {
  return (
    <span className="grid justify-items-center">
      <span className={`col-start-1 row-start-1 ${ocupado ? 'invisible' : ''}`.trim()}>{parado}</span>
      <span className={`col-start-1 row-start-1 ${ocupado ? '' : 'invisible'}`.trim()}>{enviando}</span>
    </span>
  )
}
