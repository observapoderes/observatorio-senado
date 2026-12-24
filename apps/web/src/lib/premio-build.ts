// Edições do prêmio já divulgadas, lidas no build (servidor), uma vez por legislatura e por processo.
// Com elas o resultado sai no próprio HTML da página: quem lê sem script (buscador, prévia de link,
// leitor automático) vê os vencedores, e o navegador só confirma com a API.
// Sem resposta da API o build falha de propósito, como nas outras leituras do build.
import { enxugarEdicao, type EdicaoDivulgada } from './premio'

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'https://api.observasenado.org'

const memo = new Map<number, Promise<EdicaoDivulgada[]>>()

/** Lê a resposta de /api/premiacao/edicoes e guarda só o que a página mostra. Sem a lista, erro. */
export function lerEdicoesDivulgadas(corpo: unknown): EdicaoDivulgada[] {
  const edicoes = (corpo as { edicoes?: unknown } | null)?.edicoes
  if (!Array.isArray(edicoes)) throw new Error('resposta sem a lista de edições')
  return (edicoes as EdicaoDivulgada[]).map(enxugarEdicao)
}

/** Edições divulgadas de uma legislatura que a API conhece. Lista vazia é resposta válida: nada foi divulgado ainda. */
export function edicoesDoBuild(legislatura: number): Promise<EdicaoDivulgada[]> {
  let p = memo.get(legislatura)
  if (!p) {
    const url = `${API_URL}/api/premiacao/edicoes?legislatura=${legislatura}`
    p = (async () => {
      let res: Response
      try {
        // O parâmetro evita resposta guardada de um build antigo.
        res = await fetch(`${url}&build=${Date.now()}`, { cache: 'force-cache', signal: AbortSignal.timeout(30_000) })
      } catch (e) {
        throw new Error(`Build interrompido: a API (${url}) não respondeu (${(e as Error).message}). A página do prêmio traz no HTML o resultado já divulgado. Suba a API ou defina NEXT_PUBLIC_API_URL.`)
      }
      if (!res.ok) throw new Error(`Build interrompido: ${url} respondeu ${res.status}. Publique a API antes do site.`)
      try {
        return lerEdicoesDivulgadas(await res.json())
      } catch (e) {
        throw new Error(`Build interrompido: ${url} veio inválida (${(e as Error).message}).`)
      }
    })()
    memo.set(legislatura, p)
  }
  return p
}
