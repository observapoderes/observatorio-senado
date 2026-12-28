import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { logger } from 'hono/logger'
import { bodyLimit } from 'hono/body-limit'
import { secureHeaders } from 'hono/secure-headers'
import type { Context } from 'hono'
import { exigirAdmin } from './services/admin'
import { origemDoPainel } from './services/acesso'
import { acesso } from './routes/acesso'
import { ranking, rankingCsv } from './routes/ranking'
import { senador } from './routes/senador'
import { ceap } from './routes/ceap'
import { newsletter } from './routes/newsletter'
import { premiacao } from './routes/premiacao'
import { consultaPublica } from './routes/consulta-publica'
import { legislaturaRota } from './routes/legislatura'
import { computeRanking, persistRanking, getRankingSnapshot } from './services/ranking'
import { getSenadorList, getRawDimensions, mesesAtivos } from './services/legis'
import { getCeapLegislatura, getAuxiliosMoradia } from './services/adm'
import { lerPainelConsulta } from './services/consulta-publica'
import { gerarPreview, enviarEdicao } from './services/newsletter'
import type { Env } from './types'
import { IDS_VERSAO, chaveRaw, chaveAutor, PROCESSOS_CACHE_PREFIX } from './services/proposicoes'
import { agora, hojeBrasilia, legislaturaCorrente } from './services/legislatura'
import { chavesDoCache, lerCacheComRetorno } from './services/cache-legislatura'
import { aplicarMigracoes } from './services/migracoes'

export const app = new Hono<{ Bindings: Env }>()

// O log não pode guardar o que dá acesso: token de confirmação/cancelamento, assinatura do veto e e-mail.
app.use('*', logger((linha, ...resto) => {
  console.log(linha.replace(/([?&](?:token|sig|email|test_to|admin_email)=)[^&\s]+/g, '$1***'), ...resto)
}))
app.use('*', secureHeaders({
  crossOriginResourcePolicy: 'cross-origin',
  xFrameOptions: 'DENY',
  referrerPolicy: 'no-referrer',
  strictTransportSecurity: 'max-age=31536000',
}))
// Páginas HTML da API (confirmação, cancelamento e veto): só estilo embutido, sem script.
app.use('*', async (c, next) => {
  await next()
  if ((c.res.headers.get('Content-Type') ?? '').includes('text/html')) {
    c.res.headers.set(
      'Content-Security-Policy',
      "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
    )
  }
})
const grande = (c: Context) => c.json({ error: 'Requisição grande demais.' }, 413)
app.use('/api/newsletter/subscribe', bodyLimit({ maxSize: 4 * 1024, onError: grande }))
app.use('/api/newsletter/veto', bodyLimit({ maxSize: 4 * 1024, onError: grande }))
app.use('/api/acesso/*', bodyLimit({ maxSize: 64 * 1024, onError: grande }))
app.use('*', bodyLimit({ maxSize: 2 * 1024 * 1024, onError: grande }))

// CORS com credenciais (cookie de sessão) só nas rotas do painel e só para a origem do painel.
// Tudo o mais, inclusive o painel aberto por outro endereço com a senha, segue sem credenciais.
const ROTA_DO_PAINEL =
  /^\/(?:admin|api\/acesso|api\/(?:newsletter|premiacao)\/admin)(?:\/|$)|^\/api\/(?:premiacao\/(?:snapshots|congelar|descongelar)|ranking\/recalcular)$/
const corsDoPainel = cors({
  origin: (origin) => origin, // já conferida em `origemDoPainel`
  credentials: true,
  allowHeaders: ['Content-Type', 'X-Admin-Secret'],
  allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  maxAge: 600,
})
const corsPublico = cors({
  origin: (origin, c) => {
    const permitidas = [
      'https://observasenado.pages.dev',
      'https://observasenado.org',
      'https://www.observasenado.org',
    ]
    // localhost só fora de produção
    if (c.env?.ENVIRONMENT !== 'production') permitidas.push('http://localhost:3000', 'http://localhost:3001')
    return permitidas.includes(origin) ? origin : null
  },
  allowHeaders: ['Content-Type', 'Authorization', 'X-Admin-Secret'],
  allowMethods: ['GET', 'POST', 'OPTIONS'],
  maxAge: 86400,
})
app.use('*', (c, next) =>
  ROTA_DO_PAINEL.test(c.req.path) && origemDoPainel(c.env, c.req.header('Origin')) ? corsDoPainel(c, next) : corsPublico(c, next),
)

// Cache: as rotas públicas de leitura declaram o seu (curto, com stale-while-revalidate).
// O que não declara, e tudo em /admin ou fora de GET, sai sem cache.
app.use('*', async (c, next) => {
  await next()
  const semCache = c.req.path.startsWith('/admin') || c.req.method !== 'GET' || !c.res.headers.has('Cache-Control')
  if (semCache) c.res.headers.set('Cache-Control', 'no-store')
})

app.use('/admin/*', exigirAdmin)

/** Menos de 48 horas desde 00:00 (Brasília) do primeiro dia da legislatura corrente. */
function legislaturaRecemAberta(env: Env): boolean {
  const inicio = Date.parse(`${legislaturaCorrente(env).inicio}T00:00:00-03:00`)
  return agora(env).getTime() - inicio < 48 * 3_600_000
}

app.get('/health', async (c) => {
  const snap = await getRankingSnapshot(c.env)
  const scores = snap?.scores ?? []
  const dims = [
    'dimProdutividade',
    'dimEfetividade',
    'dimParticipacao',
    'dimFiscalizacao',
    'dimCeap',
    'dimTransparencia',
  ] as const
  const modePct: Record<string, number> = {}
  let dimensionsHealthy = true
  // Na fase de registros as notas não existem: não há dimensão a conferir.
  const semNota = scores.length > 0 && scores.every((s) => s.idsTotal === null)
  if (semNota) {
    dimensionsHealthy = true
  } else if (scores.length > 0) {
    for (const dim of dims) {
      const counts = new Map<number, number>()
      for (const s of scores) {
        const v = (s as unknown as Record<string, number>)[dim]
        counts.set(v, (counts.get(v) ?? 0) + 1)
      }
      const top = Math.max(...counts.values())
      const pct = top / scores.length
      modePct[dim] = Math.round(pct * 1000) / 10
      // Empates e zeros são esperados na efetividade; não provam falha da fonte.
      const efetividadeV5 = dim === 'dimEfetividade' &&
        scores.every((s) => s.metodologiaVersao === IDS_VERSAO && s.tramitacao)
      if (!efetividadeV5 && (pct > 0.5 || counts.size <= 5)) dimensionsHealthy = false
    }
  } else {
    dimensionsHealthy = false
  }
  // Painel de votos: data do último cálculo gravado (ausente = nunca rodou).
  const consulta = await lerPainelConsulta(c.env).then((p) => ({ ts: p?.atualizadoEm ?? null })).catch(() => ({ ts: null }))
  const rankingEm = snap?.computedAt ?? null
  const idade = rankingEm ? (Date.now() - Date.parse(rankingEm.includes('T') ? rankingEm : rankingEm.replace(' ', 'T') + 'Z')) / 86_400_000 : Infinity
  return c.json({
    status: 'ok',
    ts: new Date().toISOString(),
    ranking_em: rankingEm,
    consulta_publica_em: consulta?.ts ?? null,
    // Ranking com mais de 8 dias (ou inexistente) está atrasado.
    // Nas primeiras 48 horas de uma legislatura nova, sem snapshot ainda, não é atraso: a primeira coleta vem logo.
    atrasado: !(idade <= 8) && !(rankingEm === null && legislaturaRecemAberta(c.env)),
    ranking_count: scores.length,
    legislatura: legislaturaCorrente(c.env).numero,
    // Só fora de produção: mostra o relógio de ensaio em uso, para ninguém tomar a data simulada por real.
    relogio_simulado: c.env.ENVIRONMENT !== 'production' ? c.env.RELOGIO_SIMULADO ?? null : null,
    ranking_ready: scores.length > 0,
    metodologia_versao: scores[0]?.metodologiaVersao ?? null,
    dimensions_healthy: dimensionsHealthy,
    mode_pct: modePct,
  })
})

app.get('/api/ranking.csv', rankingCsv)
app.route('/api/ranking', ranking)
app.route('/api/senador', senador)
app.route('/api/ceap', ceap)
app.route('/api/newsletter', newsletter)
app.route('/api/premiacao', premiacao)
app.route('/api/consulta-publica', consultaPublica)
app.route('/api/legislatura', legislaturaRota)
app.route('/api/acesso', acesso)

// Endpoint admin: dispara recálculo manual (senha no cabeçalho ou sessão do painel)
app.post('/admin/recalculate', async (c) => {
  try {
    const leg = legislaturaCorrente(c.env)
    const scores = await computeRanking(c.env, { legislatura: leg.numero })
    await persistRanking(c.env, scores, { legislatura: leg.numero })
    return c.json({
      status: 'ok',
      ranking_count: scores.length,
      computed_at: new Date().toISOString(),
    })
  } catch (err) {
    console.error('[admin/recalculate] erro:', err)
    return c.json(
      { error: 'recalc failed' },
      500,
    )
  }
})

// Warmup: popula KV cache em chunks (workaround p/ limite de 1000 subrequests)
// Uso: POST /admin/warmup?offset=0&limit=20
app.post('/admin/warmup', async (c) => {
  const offset = Number(c.req.query('offset') ?? '0')
  const limit = Number(c.req.query('limit') ?? '5')

  try {
    // Pré-aquece auxiliares globais 1 vez (CEAP + auxilio moradia)
    if (offset === 0) {
      await Promise.allSettled([
        getCeapLegislatura(c.env),
        getAuxiliosMoradia(c.env),
      ])
    }

    const leg = legislaturaCorrente(c.env)
    const senadores = await getSenadorList(c.env, leg)
    const slice = senadores.slice(offset, offset + limit)

    const results = await Promise.allSettled(
      // O fim do exercício entra na conta das funções (Fiscalização): o cache gravado
      // aqui tem de sair igual ao que o cálculo do ranking grava.
      slice.map((s) => getRawDimensions(c.env, s.codigo, leg, { fimExercicio: s.dataFimExercicio })),
    )

    // Persiste rawDimensions consolidado por senador (1 chave KV por sen)
    // Permite que /admin/recalculate funcione com poucos subrequests
    let ok = 0
    let fail = 0
    let suspeitos = 0
    await Promise.all(
      results.map(async (r, idx) => {
        if (r.status !== 'fulfilled') {
          fail += 1
          return
        }
        const sen = slice[idx]
        const v = r.value
        // Guarda anti cache-poisoning: senador veterano (>3 meses) sem
        // NENHUM sinal em 4 dimensões independentes é quase certamente
        // cascata de fetches falhos, não realidade.
        //
        // Usa mesesAtivos da coorte (exercício real na legislatura), não a distância
        // até hoje: para quem encerrou o mandato a data de início ficaria a
        // anos de distância e transformaria 1 mês de exercício em "veterano".
        const meses =
          sen.mesesAtivos ??
          mesesAtivos(sen.dataInicioExercicio ?? leg.inicio, hojeBrasilia(c.env))
        const semSinal =
          v.autoriasTotal === 0 &&
          v.relatoriasTotal === 0 &&
          v.discursosTotal === 0 &&
          v.votacoesTotal <= 1
        if (meses > 3 && semSinal) {
          suspeitos += 1
          fail += 1
          return
        }
        await c.env.SENADO_CACHE.put(
          chaveRaw(sen.codigo, leg),
          JSON.stringify(v),
          { expirationTtl: 6 * 60 * 60 },
        )
        ok += 1
      }),
    )

    return c.json({
      status: 'ok',
      offset,
      processed: slice.length,
      ok,
      fail,
      suspeitos,
      next_offset: offset + slice.length,
      total: senadores.length,
      done: offset + slice.length >= senadores.length,
    })
  } catch (err) {
    console.error('[admin/warmup] erro:', err)
    return c.json({ error: 'warmup failed' }, 500)
  }
})

// Purge de caches específicos (KV) — útil após mudanças de classificação
// Uso: POST /admin/purge?keys=raw,processos,cargos&offset=0&limit=15
app.post('/admin/purge', async (c) => {
  const keysParam = String(
    c.req.query('keys') ?? 'raw,processos,cargos,liderancas',
  )
  const targets = keysParam.split(',').map((k) => k.trim())
  const offset = Number(c.req.query('offset') ?? '0')
  const limit = Number(c.req.query('limit') ?? '15')

  const leg = legislaturaCorrente(c.env)
  const senadores = await getSenadorList(c.env, leg)
  const slice = senadores.slice(offset, offset + limit)
  let deleted = 0
  await Promise.all(
    slice.map(async (s) => {
      const ks: string[] = []
      if (targets.includes('raw')) ks.push(chaveRaw(s.codigo, leg))
      if (targets.includes('processos')) {
        const lista = await lerCacheComRetorno(c.env, chaveAutor(s.codigo, leg), 6 * 3600)
        if (Array.isArray(lista)) {
          for (const p of lista as { id?: number }[]) {
            if (Number.isSafeInteger(p.id) && Number(p.id) > 0) ks.push(`${PROCESSOS_CACHE_PREFIX}:detalhe:${p.id}`)
          }
        }
        ks.push(chaveAutor(s.codigo, leg))
      }
      if (targets.includes('cargos')) ks.push(`legis:${s.codigo}:cargos`)
      if (targets.includes('liderancas'))
        ks.push(`legis:${s.codigo}:liderancas`)
      await Promise.all(ks.flatMap(chavesDoCache).map((k) => c.env.SENADO_CACHE.delete(k)))
      deleted += ks.length
    }),
  )
  return c.json({
    status: 'ok',
    deleted,
    targets,
    offset,
    processed: slice.length,
    next_offset: offset + slice.length,
    total: senadores.length,
    done: offset + slice.length >= senadores.length,
  })
})

// Migrações manuais via admin (D1) — idempotentes
app.post('/admin/migrate', async (c) => {
  const results = await aplicarMigracoes(c.env)
  return c.json({ status: 'ok', results })
})

// Newsletter — admin only
app.post('/admin/newsletter/preview', async (c) => {
  const forcar = c.req.query('forcar') === '1'
  const semanaCorrente = c.req.query('semanaCorrente') === '1'
  try {
    const p = await gerarPreview(c.env, forcar, { semanaCorrente })
    const accept = c.req.header('Accept') ?? ''
    if (accept.includes('text/html')) {
      return c.html(p.html)
    }
    return c.json({
      edicao: p.edicao,
      subject: p.subject,
      preheader: p.preheader,
      modelo: p.modelo,
      promptTokens: p.promptTokens,
      outputTokens: p.outputTokens,
      status: p.status,
      reused: p.reused,
      markdown: p.markdown,
      // html omitido do JSON por tamanho — pegar via Accept: text/html
    })
  } catch (err) {
    console.error('[admin/newsletter/preview]', err)
    return c.json({ error: 'preview failed' }, 500)
  }
})

app.post('/admin/newsletter/enviar', async (c) => {
  const edicao = c.req.query('edicao')
  if (!edicao) return c.json({ error: 'edicao obrigatória' }, 400)
  const adminOnly = c.req.query('adminOnly') === '1'
  const adminEmail = c.req.query('email') ?? undefined
  try {
    const r = await enviarEdicao(c.env, edicao, { adminOnly, adminEmail })
    return c.json(r)
  } catch (err) {
    console.error('[admin/newsletter/enviar]', err)
    return c.json({ error: 'envio falhou' }, 500)
  }
})

app.notFound((c) => c.json({ error: 'Not found' }, 404))
app.onError((err, c) => {
  console.error('[worker error]', err)
  return c.json({ error: 'Internal server error' }, 500)
})

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    return app.fetch(request, env, ctx)
  },

  // Cron: roda 1x por semana, domingos às 03:00 UTC
  async scheduled(_event: ScheduledEvent, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(
      (async () => {
        console.log('[cron] Iniciando recálculo semanal do ranking IDS...')
        try {
          const leg = legislaturaCorrente(env)
          const scores = await computeRanking(env, { legislatura: leg.numero })
          await persistRanking(env, scores, { legislatura: leg.numero })
          console.log(`[cron] OK — ${scores.length} senadores calculados`)
        } catch (err) {
          console.error('[cron] Erro:', err)
        }
      })(),
    )
  },
}
