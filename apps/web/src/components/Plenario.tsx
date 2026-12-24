'use client'

import { Fragment, type CSSProperties, type KeyboardEvent } from 'react'
import { NOME_UF } from '@/lib/ufs'
import {
  ORDEM_UFS,
  VIEWBOX,
  caminhoCadeira,
  caminhoRaio,
  distribuirFileiras,
  posicaoSigla,
  type CadeiraBase,
} from '@/lib/plenario'

export { SeletorUf } from './ui/SeletorUf'

export interface CadeiraPlenario extends CadeiraBase {
  /** Preenchimento CSS (p. ex. `COR_VOTO.sim.fundo`). Sem `cor`, a cadeira aparece vazia (contorno, sem preenchimento). */
  cor?: string
  /** Cadeira vaga (sem titular): sempre vazia, mesmo com `cor`. */
  vaga?: boolean
}

export interface UfPlenario {
  uf: string
  /** Até 3 cadeiras da UF, em qualquer ordem; a posição vem de `eleitoEm` e do nome. */
  cadeiras: CadeiraPlenario[]
  /** Frase lida ao focar o raio, p. ex. "2 Sim e 1 Não". */
  resumo: string
}

interface PlenarioProps {
  ufs: UfPlenario[]
  ufEscolhida?: string | null
  aoEscolher: (uf: string) => void
  /** Contorno do raio escolhido: `tinta` em gráfico de voto; `brasil` em gráfico de uma cor só. */
  destaque?: 'tinta' | 'brasil'
  /** Descrição do gráfico, com o resultado: "Votação de 12/03: 52 Sim, 20 Não, 3 Abstenções". */
  rotulo: string
  /**
   * Preenchimento raio a raio, uma vez (página inicial): `espera` mostra as cadeiras ocupadas ainda vazias, até o
   * gráfico entrar na tela; `anima` as preenche na ordem dos raios, de dentro para fora. Sem a propriedade, o gráfico
   * aparece pronto. O movimento é de CSS (`.plenario-espera` e `.plenario-anima`, em globals.css).
   */
  entrada?: 'espera' | 'anima'
  className?: string
}

/**
 * As 81 cadeiras do Senado (DESIGN.md seção 6). Cada raio (uma UF) é um botão: toque, Enter e Espaço escolhem.
 * Com cadeira vaga, a folga entre cadeiras sobe de 4 para 4,6. Acompanhe com legenda, frase do placar,
 * `SeletorUf` e uma tabela equivalente na mesma página.
 */
export default function Plenario({ ufs, ufEscolhida = null, aoEscolher, destaque = 'tinta', rotulo, entrada, className = '' }: PlenarioProps) {
  const porUf = new Map(ufs.map((u) => [u.uf, u]))
  const dados = ORDEM_UFS.map((uf) => {
    const u = porUf.get(uf)
    return { uf, resumo: u?.resumo ?? '', fileiras: distribuirFileiras(u?.cadeiras ?? []) }
  })
  const haVazia = dados.some((d) => d.fileiras.some((c) => !c || c.vaga))
  const folga = haVazia ? 4.6 : 4
  const corDestaque = destaque === 'brasil' ? 'var(--brasil)' : 'var(--tinta)'

  const aoTeclar = (e: KeyboardEvent, uf: string) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      aoEscolher(uf)
    }
  }

  return (
    <svg
      viewBox={VIEWBOX}
      role="group"
      aria-label={rotulo}
      className={`block h-auto w-full max-w-[560px] ${entrada ? `plenario-${entrada}` : ''} ${className}`}
      style={{ touchAction: 'manipulation' }}
    >
      {dados.map(({ uf, resumo, fileiras }, raio) => {
        const escolhida = uf === ufEscolhida
        const nome = NOME_UF[uf] ?? uf
        const s = posicaoSigla(uf)
        return (
          <g
            key={uf}
            className="plenario-uf"
            role="button"
            tabIndex={0}
            aria-pressed={escolhida}
            aria-label={resumo ? `${uf}, ${nome}: ${resumo}` : `${uf}, ${nome}`}
            onClick={() => aoEscolher(uf)}
            onKeyDown={(e) => aoTeclar(e, uf)}
          >
            <path className="alvo" d={caminhoRaio(uf, 4, 20)} />
            {fileiras.map((c, i) => {
              const d = caminhoCadeira(uf, i as 0 | 1 | 2, folga)
              const cheia = !!c && !c.vaga && !!c.cor
              if (!cheia) return <path key={i} d={d} fill="#fff" stroke="var(--contorno)" strokeWidth={1.5} />
              if (!entrada) return <path key={i} d={d} fill={c!.cor} />
              // Com entrada, o contorno da cadeira vazia fica por baixo e some enquanto a cor aparece.
              const ordem = { '--i': raio, '--f': i } as CSSProperties
              return (
                <Fragment key={`cheia-${i}`}>
                  <path className="cadeira-contorno" d={d} fill="#fff" stroke="var(--contorno)" strokeWidth={1.5} style={ordem} />
                  <path className="cadeira-cheia" d={d} fill={c!.cor} style={ordem} />
                </Fragment>
              )
            })}
            {escolhida && <path d={caminhoRaio(uf, 2, 2)} fill="none" stroke={corDestaque} strokeWidth={2} pointerEvents="none" />}
            <text
              x={s.x}
              y={s.y}
              textAnchor="middle"
              dominantBaseline="central"
              fontSize={11}
              fontWeight={escolhida ? 700 : 500}
              fill={escolhida && destaque === 'brasil' ? 'var(--brasil)' : 'var(--tinta)'}
              pointerEvents="none"
            >
              {uf}
            </text>
          </g>
        )
      })}
    </svg>
  )
}
