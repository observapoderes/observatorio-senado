// Legislatura lida no build (servidor), uma vez por processo, como rankingDoBuild.
// Sem a API, ou com resposta sem número de legislatura, o build falha de propósito: não há valor padrão.
import { lerRespostaLegislatura, type RespostaLegislatura } from './legislatura'

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'https://api.observasenado.org'

let memo: Promise<RespostaLegislatura> | null = null

/** Uma leitura de /api/legislatura por processo de build. O parâmetro evita resposta guardada de um build antigo. */
export function legislaturaDoBuild(): Promise<RespostaLegislatura> {
  memo ??= (async () => {
    let res: Response
    try {
      res = await fetch(`${API_URL}/api/legislatura?build=${Date.now()}`, { cache: 'force-cache', signal: AbortSignal.timeout(30_000) })
    } catch (e) {
      throw new Error(`Build interrompido: a API (${API_URL}/api/legislatura) não respondeu (${(e as Error).message}). O site não escreve o número da legislatura à mão. Suba a API ou defina NEXT_PUBLIC_API_URL.`)
    }
    if (!res.ok) throw new Error(`Build interrompido: ${API_URL}/api/legislatura respondeu ${res.status}. Publique a API antes do site.`)
    try {
      return lerRespostaLegislatura(await res.json())
    } catch (e) {
      throw new Error(`Build interrompido: ${API_URL}/api/legislatura veio inválida (${(e as Error).message}).`)
    }
  })()
  return memo
}

/** A legislatura corrente, para componentes de servidor. */
export async function legislaturaCorrenteDoBuild() {
  return (await legislaturaDoBuild()).corrente
}
