'use client'

import type { ReactNode } from 'react'

/**
 * Passagem direta do conteúdo da página, num componente de cliente.
 *
 * O roteador do Next recebe o componente de `error.tsx` como propriedade e, enquanto o arquivo dele carrega, a página
 * chega à hidratação como um filho ainda pendente. Se esse filho fica direto dentro de um elemento do layout, o React
 * embutido no Next 15.5 (19.2 canary) reexecuta o elemento quando o arquivo chega e lê o HTML um nível abaixo do certo:
 * erro #418 em cerca de 3 a cada mil aberturas, com a página inteira redesenhada no navegador. Com este componente no
 * meio, quem é reexecutado é ele, que não lê o HTML. Pode sair quando o Next trouxer um React com a correção.
 */
export default function Miolo({ children }: { children: ReactNode }) {
  return children
}
