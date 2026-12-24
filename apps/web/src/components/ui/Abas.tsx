'use client'

import { useRef, type KeyboardEvent, type ReactNode } from 'react'
import { estiloDoTraco, useTraco } from './useTraco'

export interface OpcaoAba {
  id: string
  rotulo: string
}

interface AbasProps {
  opcoes: OpcaoAba[]
  valor: string
  aoMudar: (id: string) => void
  /** Nome do grupo, lido por leitor de tela ("Ano", "Tipo de votação"). */
  rotulo: string
  /** Prefixo dos ids; o painel de cada aba usa `PainelAba` com o mesmo `idBase`. */
  idBase: string
  /** No celular, vira `select` mesmo com 4 opções ou menos (rótulos longos não cabem em linha). */
  selectNoCelular?: boolean
  className?: string
}

/** Abas acessíveis (setas, Home, End). No celular, com mais de 4 opções, viram um `select`. O traço da ativa desliza até a nova. */
export function Abas({ opcoes, valor, aoMudar, rotulo, idBase, selectNoCelular = false, className = '' }: AbasProps) {
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  const grupo = useRef<HTMLDivElement>(null)
  const traco = useTraco(grupo, valor)
  const muitas = opcoes.length > 4 || selectNoCelular

  const aoTeclar = (e: KeyboardEvent, i: number) => {
    const n = opcoes.length
    const alvo =
      e.key === 'ArrowRight' ? (i + 1) % n : e.key === 'ArrowLeft' ? (i - 1 + n) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1
    if (alvo < 0) return
    e.preventDefault()
    aoMudar(opcoes[alvo].id)
    refs.current[alvo]?.focus()
  }

  return (
    <div className={className}>
      {muitas && (
        <div className="sm:hidden">
          <label htmlFor={`${idBase}-select`} className="campo-rotulo">
            {rotulo}
          </label>
          <select
            id={`${idBase}-select`}
            className="campo-controle"
            value={valor}
            onChange={(e) => aoMudar(e.target.value)}
          >
            {opcoes.map((o) => (
              <option key={o.id} value={o.id}>
                {o.rotulo}
              </option>
            ))}
          </select>
        </div>
      )}
      <div ref={grupo} role="tablist" aria-label={rotulo} className={`abas ${muitas ? 'hidden sm:flex' : ''}`} data-traco={traco ? '' : undefined}>
        {opcoes.map((o, i) => {
          const ativa = o.id === valor
          return (
            <button
              key={o.id}
              ref={(el) => {
                refs.current[i] = el
              }}
              type="button"
              role="tab"
              id={`${idBase}-aba-${o.id}`}
              aria-selected={ativa}
              aria-controls={`${idBase}-painel-${o.id}`}
              tabIndex={ativa ? 0 : -1}
              className="aba"
              onClick={() => aoMudar(o.id)}
              onKeyDown={(e) => aoTeclar(e, i)}
            >
              {o.rotulo}
            </button>
          )
        })}
        {traco && <span aria-hidden="true" className="aba-traco" style={estiloDoTraco(traco)} />}
      </div>
    </div>
  )
}

/** Painel da aba `id`. Renderize só o ativo ou use `ativo` para esconder os outros. */
export function PainelAba({ idBase, id, ativo = true, children }: { idBase: string; id: string; ativo?: boolean; children: ReactNode }) {
  return (
    <div role="tabpanel" id={`${idBase}-painel-${id}`} aria-labelledby={`${idBase}-aba-${id}`} hidden={!ativo} tabIndex={0} className="pt-4">
      {children}
    </div>
  )
}
