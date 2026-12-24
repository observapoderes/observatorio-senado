import { Hono } from 'hono'
import type { Env } from '../types'
import { lerPainelConsulta } from '../services/consulta-publica'
import type { PainelConsulta } from '../services/consulta-publica'
import { envelope, lerArquivo, resolverLegislatura } from '../services/legislatura-api'

const consultaPublica = new Hono<{ Bindings: Env }>()

consultaPublica.get('/', async (c) => {
  const pedida = await resolverLegislatura(c.env, c.req.query('legislatura'))
  if (!pedida.ok) return c.json({ error: pedida.erro }, 404)
  let painel: PainelConsulta | null = null
  // Legislatura encerrada: o painel final do arquivo; se a chave não existir, o que o job diário deixou no cache.
  if (pedida.arquivo?.status === 'encerrada') {
    const arq = await lerArquivo(c.env, pedida.leg.numero, 'consulta-publica')
    if (arq) painel = JSON.parse(arq.json) as PainelConsulta
  }
  painel ??= await lerPainelConsulta(c.env, pedida.leg)
  if (!painel) return c.json({ error: 'Painel ainda não calculado' }, 503)
  return c.json({ ...painel, ...envelope(pedida) }, 200, { 'Cache-Control': 'public, max-age=300, stale-while-revalidate=3600' })
})

export { consultaPublica }
