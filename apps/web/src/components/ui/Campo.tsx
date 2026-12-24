import { createElement, useId, type ReactNode } from 'react'

type Controle = 'input' | 'select' | 'textarea'

interface CampoProps {
  rotulo: string
  /** Frase do problema, sem "Erro:"; o componente acrescenta. */
  erro?: string
  ajuda?: string
  controle?: Controle
  className?: string
  children?: ReactNode
  // demais atributos vão ao controle
  [atributo: string]: unknown
}

/** Rótulo de 13 px sobre o controle, ligado por `htmlFor`. Erro: borda de 2 px `brasil` e frase abaixo. */
export function Campo({ rotulo, erro, ajuda, controle = 'input', className = '', children, ...resto }: CampoProps) {
  const id = useId()
  const descricao = [ajuda ? `${id}-ajuda` : '', erro ? `${id}-erro` : ''].filter(Boolean).join(' ') || undefined
  return (
    <div className={className}>
      <label htmlFor={id} className="campo-rotulo">
        {rotulo}
      </label>
      {createElement(controle, { id, className: 'campo-controle', 'aria-invalid': erro ? true : undefined, 'aria-describedby': descricao, ...resto }, children)}
      {ajuda && (
        <p id={`${id}-ajuda`} className="campo-ajuda">
          {ajuda}
        </p>
      )}
      {erro && (
        <p id={`${id}-erro`} className="campo-erro" role="alert">
          Erro: {erro}
        </p>
      )}
    </div>
  )
}
