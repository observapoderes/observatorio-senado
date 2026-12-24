'use client'

import type { ReactNode } from 'react'
import { Campo, Estado } from '@/components/ui'
import { anosDaLegislatura } from '@/lib/anos'
import { useLegislatura } from '@/lib/legislatura-contexto'
import type { EstadoCarga } from './useCarga'

/** Seletor de ano com os anos da legislatura (`anos.ts`). `todos` acrescenta a opção "Todos os anos". */
export function SeletorAno({ valor, aoMudar, todos = false, className = '' }: { valor: number | undefined; aoMudar: (a: number | undefined) => void; todos?: boolean; className?: string }) {
  const { anos } = useLegislatura()
  return (
    <Campo rotulo="Ano" controle="select" className={className} value={valor ?? ''} onChange={(e: { target: { value: string } }) => aoMudar(e.target.value ? Number(e.target.value) : undefined)}>
      {todos && <option value="">Todos os anos</option>}
      {anosDaLegislatura(anos).map((a) => (
        <option key={a} value={a}>
          {a}
        </option>
      ))}
    </Campo>
  )
}

/** Carregando, falha com nova tentativa ou o conteúdo. `vazio` aparece quando a resposta veio 200 e sem itens. */
export function Carga({ estado, carregando, falha, aoTentar, vazio, mostrarVazio, children }: { estado: EstadoCarga; carregando: string; falha: string; aoTentar: () => void; vazio?: ReactNode; mostrarVazio?: boolean; children: ReactNode }) {
  if (estado === 'carregando') return <Estado tipo="carregando" texto={carregando} altura={160} />
  if (estado === 'falhou') return <Estado tipo="falhou" texto={falha} aoTentar={aoTentar} altura={160} />
  if (mostrarVazio) return <Estado tipo="vazio" motivo={vazio} altura={96} />
  return <>{children}</>
}

export const Ligacao = ({ href, children }: { href: string; children: ReactNode }) => (
  <a href={href} target="_blank" rel="noopener noreferrer" className="ligacao">
    {children}
  </a>
)
