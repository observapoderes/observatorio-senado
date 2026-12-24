import type { ReactNode } from 'react'

type EstadoProps =
  | { tipo: 'carregando'; texto: string; altura?: number; className?: string }
  | { tipo: 'falhou'; texto?: string; aoTentar?: () => void; altura?: number; className?: string }
  | { tipo: 'vazio'; motivo: ReactNode; altura?: number; className?: string }

/**
 * Os três estados de uma área de dados. Reserva a altura final (`altura`, em px) para a página não pular.
 * - carregando: diga o que se busca ("Buscando votações de 2026").
 * - falhou: mensagem e "Tentar de novo".
 * - vazio: diga por que não há dado.
 */
export function Estado(props: EstadoProps) {
  const base = `flex flex-col items-start justify-center gap-3 text-[15px] ${props.className ?? ''}`
  const style = { minHeight: props.altura ?? 96 }
  if (props.tipo === 'carregando') {
    return (
      <div role="status" aria-live="polite" className={`${base} text-tinta-2`} style={style}>
        {props.texto}
      </div>
    )
  }
  if (props.tipo === 'falhou') {
    return (
      <div role="alert" className={`${base} text-tinta`} style={style}>
        <p>{props.texto ?? 'Não foi possível carregar estes dados.'}</p>
        {props.aoTentar && (
          <button type="button" className="botao botao-secundario" onClick={props.aoTentar}>
            Tentar de novo
          </button>
        )}
      </div>
    )
  }
  return (
    <div role="status" className={`${base} text-tinta-2`} style={style}>
      {props.motivo}
    </div>
  )
}
