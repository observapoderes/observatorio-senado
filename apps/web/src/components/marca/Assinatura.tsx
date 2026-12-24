'use client'

import type { CSSProperties } from 'react'
import { DESTAQUE, LARGURA_ASSINATURA, NOME, RAIOS_MEDIO } from '@/lib/marca-desenho'

/**
 * Assinatura horizontal desenhada em linha, com os caminhos que `scripts/gerar-marca.mjs` gera (DESIGN.md, seção 1).
 * Na carga do documento os 27 raios saem do centro, um depois do outro, e o nome entra quando o círculo fecha.
 * O movimento é só de CSS (`.marca-monta`, em globals.css) e parte do desenho pronto: sem script, ou com movimento
 * reduzido, a marca aparece inteira. Fica no layout, que não é refeito na navegação interna, então roda uma vez.
 * É componente de cliente para os caminhos não irem duas vezes em cada página (no HTML e nos dados do roteador).
 */
export default function Assinatura({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox={`0 0 ${LARGURA_ASSINATURA} 240`}
      width={143}
      height={40}
      aria-hidden="true"
      focusable="false"
      className={`marca-monta ${className}`.trim()}
    >
      {RAIOS_MEDIO.map((r, i) => (
        <path
          key={r.uf}
          className="marca-raio"
          style={{ '--i': i } as CSSProperties}
          fill={r.uf === DESTAQUE ? 'var(--brasil)' : 'var(--azul)'}
          d={r.d}
        />
      ))}
      <g className="marca-nome" fill="var(--tinta)">
        {NOME.map((l) => (
          <path key={l.transform} transform={l.transform} d={l.d} />
        ))}
      </g>
    </svg>
  )
}
