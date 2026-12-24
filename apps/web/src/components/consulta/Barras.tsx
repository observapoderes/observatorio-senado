import type { Contagem, ProjetoConsulta } from '@/lib/consulta'
import { inteiro, MIN_VOTOS_PERCENTUAL, plural } from '@/lib/consulta'

/**
 * Cores do painel (DESIGN.md, seções 2 e 6).
 * Voto registrado usa as cores de voto, sempre com a palavra ao lado.
 * A comparação com a consulta é outra coisa: igual em azul, diferente em contorno.
 */
export const COR = {
  conforme: 'var(--azul)',
  contrario: 'var(--contorno)',
  sim: 'var(--voto-sim)',
  nao: 'var(--voto-nao)',
  abstencao: 'var(--voto-abstencao)',
} as const

export const corDoLado = (lado: 'S' | 'N') => (lado === 'S' ? COR.sim : COR.nao)

/** Quadrado de 11 px que liga um número ou um nome à cor da barra. */
export function Marca({ cor }: { cor: string }) {
  return <span aria-hidden className="inline-block h-[11px] w-[11px] shrink-0" style={{ background: cor }} />
}

export interface Parte { valor: number; cor: string; nome: string }

export function Barra({ partes, rotulo, media }: { partes: Parte[]; rotulo: string; media?: number | null }) {
  const visiveis = partes.filter((p) => p.valor > 0)
  return (
    // Só span: a barra também aparece dentro de botões.
    <span role="img" aria-label={rotulo} title={rotulo} className="relative block h-3 w-full bg-gelo">
      <span className="flex h-full gap-[2px]">
        {visiveis.map((p) => (
          <span key={p.nome} className="h-full min-w-[3px]" style={{ flexGrow: p.valor, flexBasis: 0, background: p.cor }} />
        ))}
      </span>
      {media != null && (
        <span aria-hidden className="absolute -bottom-1 -top-1 border-l-2 border-tinta" style={{ left: `${media}%` }} />
      )}
    </span>
  )
}

export function BarraContagem({ c, media }: { c: Contagem; media?: number | null }) {
  return (
    <Barra
      media={media}
      rotulo={`${plural(c.conforme, 'voto igual', 'votos iguais')} à consulta e ${plural(c.contrario, 'diferente', 'diferentes')}`}
      partes={[
        { valor: c.conforme, cor: COR.conforme, nome: 'conforme' },
        { valor: c.contrario, cor: COR.contrario, nome: 'contrario' },
      ]}
    />
  )
}

export function pctOuContagem(c: Contagem): string {
  const n = c.conforme + c.contrario
  if (!n) return 'sem votos'
  return n < MIN_VOTOS_PERCENTUAL || c.pct === null ? `${c.conforme} de ${n}` : inteiro(c.pct)
}

/** Sim à esquerda e Não à direita, nas cores de voto. */
export function BarraConsulta({ p }: { p: ProjetoConsulta }) {
  const { sim, nao } = p.consulta ?? { sim: 0, nao: 0 }
  return (
    <Barra
      rotulo={`Consulta pública: ${plural(sim, 'voto', 'votos')} Sim e ${nao.toLocaleString('pt-BR')} Não`}
      partes={[
        { valor: sim, cor: COR.sim, nome: 'sim' },
        { valor: nao, cor: COR.nao, nome: 'nao' },
      ]}
    />
  )
}

export function BarraSenado({ sim, nao, quem = 'Senado' }: { sim: number; nao: number; quem?: string }) {
  return (
    <Barra
      rotulo={`${quem}: ${sim} Sim e ${nao} Não`}
      partes={[
        { valor: sim, cor: COR.sim, nome: 'sim' },
        { valor: nao, cor: COR.nao, nome: 'nao' },
      ]}
    />
  )
}

export function Legenda({ itens }: { itens: Array<[string, string]> }) {
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-1 text-[14px] text-tinta">
      {itens.map(([cor, texto]) => (
        <li key={texto} className="flex items-center gap-2">
          <Marca cor={cor} />
          {texto}
        </li>
      ))}
    </ul>
  )
}
