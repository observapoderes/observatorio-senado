import { Hono } from 'hono'
import type { Env } from '../types'
import { legislaturasArquivadas } from '../services/legislatura-api'
import {
  MESES_PREMIO, hojeBrasilia, legislatura, legislaturaEm, notaAPartirDe, reguaVigente,
} from '../services/legislatura'

const legislaturaRota = new Hono<{ Bindings: Env }>()

/** Contrato público: a legislatura corrente, a fase e as regras que o site mostra. */
legislaturaRota.get('/', async (c) => {
  const hoje = hojeBrasilia(c.env)
  const leg = legislatura(legislaturaEm(hoje))
  const regua = reguaVigente(leg, hoje)

  // Só "tabela não existe" vira lista vazia; qualquer outro erro do banco é 500 e não pode ir para o cache.
  let arquivadas
  try {
    arquivadas = await legislaturasArquivadas(c.env)
  } catch (err) {
    console.error('[legislatura] erro ao listar as arquivadas:', err)
    return c.json({ error: 'Erro ao ler as legislaturas arquivadas' }, 500, { 'Cache-Control': 'no-store' })
  }

  return c.json({
    corrente: {
      numero: leg.numero,
      inicio: leg.inicio,
      fim: leg.fim,
      anos: leg.anos,
      rotulo: leg.rotulo,
      fase: regua.fase,
      publicaNota: regua.publicaNota,
      mesesMinReferencia: regua.mesesMinReferencia,
      mesesMinPosicao: regua.mesesMinPosicao,
      mesesMinPremio: MESES_PREMIO,
      notaAPartirDe: notaAPartirDe(leg),
    },
    arquivadas,
  }, 200, { 'Cache-Control': 'public, max-age=60, stale-while-revalidate=300' })
})

export { legislaturaRota }
