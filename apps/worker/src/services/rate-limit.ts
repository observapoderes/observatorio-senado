/**
 * Rate limit simples em SQLite (tabela rate_limit_eventos). Os buckets usam
 * pseudônimos (HMAC) de IP/e-mail; eventos com mais de 24h são apagados.
 */

import type { Env } from '../types'

const UM_DIA_MS = 24 * 60 * 60 * 1000

export async function contarEventos(env: Env, bucket: string, janelaMs: number): Promise<number> {
  const row = await env.SENADO_DB.prepare(
    `SELECT COUNT(*) AS n FROM rate_limit_eventos WHERE bucket = ? AND em > ?`,
  ).bind(bucket, Date.now() - janelaMs).first<{ n: number }>()
  return Number(row?.n ?? 0)
}

export async function registrarEvento(env: Env, bucket: string): Promise<number> {
  const agora = Date.now()
  await env.SENADO_DB.prepare(`DELETE FROM rate_limit_eventos WHERE em < ?`).bind(agora - UM_DIA_MS).run()
  await env.SENADO_DB.prepare(`INSERT INTO rate_limit_eventos (bucket, em) VALUES (?, ?)`).bind(bucket, agora).run()
  return agora
}

/** Devolve ao limite o evento registrado por `registrarEvento` (tentativa que falhou por culpa do serviço). */
export async function desfazerEvento(env: Env, bucket: string, em: number): Promise<void> {
  await env.SENADO_DB.prepare(`DELETE FROM rate_limit_eventos WHERE bucket = ? AND em = ?`).bind(bucket, em).run()
}

/**
 * IPv6: quem tem uma conexão doméstica recebe um bloco /64 inteiro, então o
 * assinante é a rede e não o endereço. IPv4 (e IPv4 mapeado) fica como está.
 */
export function redeDoIp(ip: string): string {
  if (!ip.includes(':')) return ip
  if (ip.includes('.')) return ip.slice(ip.lastIndexOf(':') + 1)
  const [a = '', b = ''] = ip.toLowerCase().split('::')
  const A = a ? a.split(':') : []
  const B = b ? b.split(':') : []
  const grupos = ip.includes('::') ? [...A, ...Array(Math.max(0, 8 - A.length - B.length)).fill('0'), ...B] : A
  return grupos.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '')).join(':') + '::/64'
}

/** IP do visitante (cabeçalho da Cloudflare), já agrupado por rede. */
export function ipDoPedido(c: { req: { header: (k: string) => string | undefined } }): string {
  return redeDoIp(c.req.header('cf-connecting-ip') ?? 'desconhecido')
}

/**
 * Limite em memória: janela fixa por chave. Não passa pelo SQLite (que apaga e
 * insere a cada evento) e se esvazia sozinho; reiniciar o processo zera tudo.
 */
export function criarLimitePorJanela(max: number, janelaMs: number, tetoChaves = 50_000) {
  const janelas = new Map<string, { inicio: number; n: number }>()
  let ultimaLimpeza = Date.now()
  return function permitir(chave: string, agora = Date.now()): boolean {
    if (agora - ultimaLimpeza >= janelaMs || janelas.size > tetoChaves) {
      for (const [k, j] of janelas) if (agora - j.inicio >= janelaMs) janelas.delete(k)
      if (janelas.size > tetoChaves) janelas.clear()
      ultimaLimpeza = agora
    }
    const j = janelas.get(chave)
    if (!j || agora - j.inicio >= janelaMs) {
      janelas.set(chave, { inicio: agora, n: 1 })
      return true
    }
    j.n += 1
    return j.n <= max
  }
}
