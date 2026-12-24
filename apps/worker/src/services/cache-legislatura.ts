import type { Env } from '../types'

/**
 * Retorno para as chaves de cache da 57ª legislatura, de antes de o número
 * entrar no nome (`raw:v5.2:<cod>` virou `raw:v5.2:<cod>:L57`, as de `legis:`
 * eram `...:leg57`). Sem ele, a primeira execução depois da publicação
 * recoletaria tudo a frio (~12 min contra a fonte do Senado).
 *
 * REMOVER depois de 01/02/2027: a 57ª encerra, o cache antigo já terá vencido
 * (TTL de 6 h a 8 dias) e as chaves novas valem sozinhas.
 */
export function chaveAntiga(chave: string): string | null {
  if (!chave.endsWith(':L57')) return null
  const base = chave.slice(0, -':L57'.length)
  return chave.startsWith('legis:') ? `${base}:leg57` : base
}

/** A chave e, para a 57ª, a que ela substituiu: quem apaga cache apaga as duas. */
export function chavesDoCache(chave: string): string[] {
  const antiga = chaveAntiga(chave)
  return antiga ? [chave, antiga] : [chave]
}

/**
 * Lê a chave nova; se não existir e for da 57ª, só lê a antiga. Não regrava na nova:
 * copiar com o TTL inteiro faria o dado valer até o dobro do prazo. Quem calcula grava
 * a chave nova no fim do cálculo, com o prazo certo. `_ttl` fica só para os chamadores.
 */
export async function lerCacheComRetorno(
  env: Pick<Env, 'SENADO_CACHE'>,
  chave: string,
  _ttl: number,
): Promise<unknown | null> {
  const atual = await env.SENADO_CACHE.get(chave, 'json')
  if (atual !== null) return atual
  const antiga = chaveAntiga(chave)
  if (!antiga) return null
  return env.SENADO_CACHE.get(antiga, 'json')
}
