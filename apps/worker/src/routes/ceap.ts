import { Hono } from 'hono'
import type { Env } from '../types'
import { ANO_INICIAL, limitePorIp, validarSenador } from '../services/validacao'
import { getCeapMensal } from '../services/adm'
import { hojeBrasilia } from '../services/legislatura'

const ceap = new Hono<{ Bindings: Env }>()

ceap.use('*', limitePorIp)
ceap.use('/:codigo', validarSenador)

ceap.get('/:codigo', async (c) => {
  const codigo = c.req.param('codigo')
  const anoParam = c.req.query('ano')
  const ano = anoParam ? parseInt(anoParam, 10) : Number(hojeBrasilia(c.env).slice(0, 4))

  if (isNaN(ano) || ano < ANO_INICIAL || ano > Number(hojeBrasilia(c.env).slice(0, 4))) {
    return c.json({ error: 'Ano inválido' }, 400)
  }

  let meses
  try {
    meses = await getCeapMensal(c.env, codigo, ano)
  } catch (err) {
    // Falha de upstream não pode virar "R$ 0,00" na tela do senador.
    console.error('[ceap] upstream indisponível:', err)
    return c.json({ error: 'Dados de cota indisponíveis no momento' }, 503)
  }

  return c.json(
    { codigo, ano, meses },
    200,
    { 'Cache-Control': 'public, max-age=300, stale-while-revalidate=3600' },
  )
})

export { ceap }
