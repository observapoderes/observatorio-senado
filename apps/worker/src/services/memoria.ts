import type { Env } from '../types'

interface Guardado<T> { valor?: T; em: number; falhouEm: number; inicio: number; busca?: Promise<T | null> }

/**
 * Guarda em memória um dado da fonte externa que só complementa a resposta. A rota
 * pública nunca espera mais que `esperaMs`: passado esse prazo, sai com o último valor
 * bom (ou null) e a busca termina em segundo plano. Há uma busca por vez e, depois de
 * uma falha, a próxima só começa após `treguaMs`.
 */
export function comMemoria<T>(
  buscar: (env: Env) => Promise<T>,
  { validadeMs, esperaMs, treguaMs }: { validadeMs: number; esperaMs: number; treguaMs: number },
): (env: Env) => Promise<T | null> {
  // Uma memória por cache configurado: os testes usam vários no mesmo processo.
  const memorias = new WeakMap<object, Guardado<T>>()
  return async (env) => {
    const chave = (env.SENADO_CACHE ?? env) as unknown as object
    const g: Guardado<T> = memorias.get(chave) ?? { em: 0, falhouEm: 0, inicio: 0 }
    memorias.set(chave, g)
    const agora = Date.now()
    if (g.valor !== undefined && agora - g.em < validadeMs) return g.valor
    if (!g.busca && agora - g.falhouEm >= treguaMs) {
      g.inicio = agora
      g.busca = buscar(env)
        .then((v) => { g.valor = v; g.em = Date.now(); return v })
        .catch((err) => {
          g.falhouEm = Date.now()
          console.error('[memoria] fonte indisponível:', err instanceof Error ? err.message : err)
          return null
        })
        .finally(() => { g.busca = undefined })
    }
    // O prazo conta do início da busca: quem chega depois não espera tudo de novo.
    const resta = g.inicio + esperaMs - agora
    if (g.busca && resta > 0) {
      let relogio: ReturnType<typeof setTimeout> | undefined
      const prazo = new Promise<null>((r) => { relogio = setTimeout(() => r(null), resta) })
      const v = await Promise.race([g.busca, prazo])
      clearTimeout(relogio)
      if (v !== null) return v
    }
    return g.valor ?? null
  }
}
