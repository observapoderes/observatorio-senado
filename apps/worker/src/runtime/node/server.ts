import { serve } from '@hono/node-server'
import { app } from '../../index'
import { env, prepararBanco } from './env'

const port = Number(process.env.PORT || 3012)
const hostname = process.env.HOST || '127.0.0.1'

const fetchHandler: typeof app.fetch = (req, _passedEnv, ctx) =>
  app.fetch(req, env as never, ctx)

let server: ReturnType<typeof serve> | undefined

// Migra antes de abrir a porta: nenhum pedido chega ao código novo com o banco antigo.
prepararBanco()
  .then(() => {
    server = serve({ fetch: fetchHandler, hostname, port }, (info) => {
      console.log(`[observasenado] listening on http://${info.address}:${info.port}`)
    })
  })
  .catch((err) => {
    console.error('[observasenado] não subiu:', err)
    process.exit(1)
  })

const shutdown = (signal: string) => {
  console.log(`[observasenado] received ${signal}, shutting down`)
  if (server) server.close(() => process.exit(0))
  else process.exit(0)
  setTimeout(() => process.exit(1), 5000).unref()
}
process.on('SIGINT', () => shutdown('SIGINT'))
process.on('SIGTERM', () => shutdown('SIGTERM'))
