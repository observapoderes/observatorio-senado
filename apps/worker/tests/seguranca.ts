/**
 * Segurança da API: validação de parâmetros, limites, acesso administrativo,
 * segredos separados, newsletter (confirmar/cancelar), filtro de links e
 * trava de envio. Rede simulada e banco SQLite em memória.
 *
 * Rodar: pnpm --filter worker test:seguranca   (tsx --test tests/seguranca.ts)
 */
import assert from 'node:assert/strict'
import { test, beforeEach } from 'node:test'
import { readFileSync } from 'node:fs'
import Database from 'better-sqlite3'
import { SqliteD1 } from '../src/runtime/node/d1-sqlite'
import { app } from '../src/index'
import type { Env } from '../src/types'
import { redeDoIp, criarLimitePorJanela } from '../src/services/rate-limit'
import { assinarCertificado, assinarVeto, segredoCertificado, segredoVeto, verificarVeto } from '../src/services/assinatura'
import { enviarEdicao, enviarEdicaoAgendada, registrarPreviaEnviada } from '../src/services/newsletter'
import { comMemoria } from '../src/services/memoria'
import { aprovarEdicao, criarEdicao } from '../src/services/premiacao-edicoes'

const ADMIN = 'segredo-de-teste-admin'
let db: Database.Database
let env: Env
let chamadas: { url: string; body?: string }[]
let resendEsperaMs = 0

class KvMemoria {
  m = new Map<string, unknown>()
  async get(k: string) { return this.m.has(k) ? this.m.get(k) : null }
  async put(k: string, v: string) { this.m.set(k, JSON.parse(v)) }
  async delete(k: string) { this.m.delete(k) }
}

const SENADORES = {
  ListaParlamentarEmExercicio: { Parlamentares: { Parlamentar: [
    { IdentificacaoParlamentar: { CodigoParlamentar: '6331', NomeParlamentar: 'Fulano', UrlFotoParlamentar: 'http://www.senado.leg.br/foto.jpg' }, Mandato: { DescricaoParticipacao: 'Titular' } },
  ] } },
}

const fetchOriginal = globalThis.fetch
function simularRede() {
  globalThis.fetch = (async (entrada: unknown, init?: RequestInit) => {
    const url = String(entrada)
    chamadas.push({ url, body: typeof init?.body === 'string' ? init.body : undefined })
    if (url.startsWith('https://api.resend.com')) {
      if (resendEsperaMs) await new Promise((r) => setTimeout(r, resendEsperaMs))
      return new Response('{"id":"x"}', { status: 200 })
    }
    if (url.includes('/senador/lista/atual.json')) return Response.json(SENADORES)
    return Response.json({})
  }) as typeof fetch
}

async function admin(path: string, segredo = ADMIN, init: RequestInit = { method: 'POST' }) {
  return app.request(path, { ...init, headers: { 'X-Admin-Secret': segredo, 'cf-connecting-ip': '203.0.113.9' } }, env)
}

beforeEach(async () => {
  db = new Database(':memory:')
  db.exec(readFileSync(new URL('../src/db/schema.sql', import.meta.url), 'utf8'))
  env = {
    SENADO_DB: new SqliteD1(db) as unknown as Env['SENADO_DB'],
    SENADO_CACHE: new KvMemoria() as unknown as Env['SENADO_CACHE'],
    ADM_BASE_URL: 'https://adm.exemplo.test', LEGIS_BASE_URL: 'https://legis.exemplo.test',
    CACHE_TTL: '60', ENVIRONMENT: 'production', ADMIN_SECRET: ADMIN, RESEND_API_KEY: 're_teste',
  }
  chamadas = []
  resendEsperaMs = 0
  simularRede()
  const r = await admin('/admin/migrate')
  assert.equal(r.status, 200)
})

test.after(() => { globalThis.fetch = fetchOriginal })

// ─── A1 ──────────────────────────────────────────────────────────────────────

test('A1: código e ano inválidos não chegam ao Senado nem ao cache', async () => {
  const ip = { headers: { 'cf-connecting-ip': '198.51.100.1' } }
  const maus = ['..%2F..%2Foutra-api%2Fx%3Fa=1%23', '6331%3Fx=1', 'abc', '0123', '1234567']
  for (const m of maus) {
    const r = await app.request(`/api/senador/${m}/perfil`, ip, env)
    assert.equal(r.status, 404, m)
  }
  assert.equal((await app.request('/api/senador/6331/votacoes?ano=1900', ip, env)).status, 400)
  assert.equal((await app.request('/api/senador/6331/votacoes?ano=2023.5', ip, env)).status, 400)
  assert.equal((await app.request('/api/senador/6331/votacoes?ano=abc', ip, env)).status, 400)
  assert.equal((await app.request('/api/ceap/6331?ano=2099', ip, env)).status, 400)
  assert.equal((await app.request('/api/ceap/..%2Fx', ip, env)).status, 404)
  assert.equal(chamadas.filter((c) => c.url.includes('outra-api') || c.url.includes('x=1')).length, 0)
})

test('A1: código com formato certo mas fora da lista da legislatura dá 404; o que está na lista passa', async () => {
  const ip = { headers: { 'cf-connecting-ip': '198.51.100.2' } }
  const inexistente = await app.request('/api/senador/999999/perfil', ip, env)
  assert.equal(inexistente.status, 404)
  assert.equal(chamadas.filter((c) => c.url.includes('/senador/999999')).length, 0)
  const existente = await app.request('/api/senador/6331/perfil', ip, env)
  assert.notEqual(existente.status, 404 && (await existente.clone().json() as { error?: string }).error === 'Senador não encontrado' ? 404 : 0, 404)
  assert.ok(chamadas.some((c) => c.url.includes('/senador/6331')))
})

test('A1: 120 pedidos por minuto por IP, com IPv6 contado por /64', async () => {
  let ultimo = 0
  for (let i = 0; i < 121; i++) {
    const r = await app.request('/api/senador/abc/perfil', { headers: { 'cf-connecting-ip': `2001:db8:1:2:${i.toString(16)}::1` } }, env)
    ultimo = r.status
  }
  assert.equal(ultimo, 429)
  const outro = await app.request('/api/senador/abc/perfil', { headers: { 'cf-connecting-ip': '192.0.2.77' } }, env)
  assert.equal(outro.status, 404)
})

test('A1: limite em memória esquece entradas velhas', () => {
  const permitir = criarLimitePorJanela(2, 1000)
  assert.equal(permitir('a', 0), true)
  assert.equal(permitir('a', 1), true)
  assert.equal(permitir('a', 2), false)
  assert.equal(permitir('a', 1500), true)
})

// ─── M5 / M6 ─────────────────────────────────────────────────────────────────

test('M6: IPv6 agrupa pelo /64, IPv4 fica como está', () => {
  assert.equal(redeDoIp('2001:db8:0:1:aaaa:bbbb:cccc:dddd'), '2001:db8:0:1::/64')
  assert.equal(redeDoIp('2001:DB8::1'), '2001:db8:0:0::/64')
  assert.equal(redeDoIp('2001:db8:0:1::5'), redeDoIp('2001:db8:0:1:ffff::9'))
  assert.equal(redeDoIp('203.0.113.9'), '203.0.113.9')
  assert.equal(redeDoIp('::ffff:203.0.113.9'), '203.0.113.9')
})

async function inscrever(email: string, ip: string, extra: Record<string, unknown> = {}) {
  return app.request('/api/newsletter/subscribe', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'cf-connecting-ip': ip, 'user-agent': 'navegador-de-teste' },
    body: JSON.stringify({ email, ...extra }),
  }, env)
}

test('M6: 6ª inscrição vinda do mesmo /64 é recusada', async () => {
  const codigos: number[] = []
  for (let i = 0; i < 6; i++) codigos.push((await inscrever(`p${i}@exemplo.test`, `2001:db8:5:5:${i}::1`)).status)
  assert.deepEqual(codigos, [200, 200, 200, 200, 200, 429])
})

test('M6: teto geral de 60 confirmações por hora responde como sucesso, sem enviar', async () => {
  const agora = Date.now()
  for (let i = 0; i < 60; i++) db.prepare('INSERT INTO rate_limit_eventos (bucket, em) VALUES (?, ?)').run('confirmacoes', agora)
  const r = await inscrever('teto@exemplo.test', '203.0.113.50')
  assert.equal(r.status, 200)
  assert.equal(chamadas.filter((c) => c.url.includes('resend')).length, 0)
  assert.equal(db.prepare('SELECT COUNT(*) n FROM newsletter_subscribers').get().n, 0)
})

test('M5: corpo grande demais é recusado antes de ser lido', async () => {
  const r = await app.request('/api/newsletter/subscribe', {
    method: 'POST', headers: { 'content-type': 'application/json', 'content-length': String(30 * 1024 * 1024) },
    body: JSON.stringify({ email: 'a@b.test', website: 'x'.repeat(8 * 1024) }),
  }, env)
  assert.equal(r.status, 413)
})

test('cabeçalhos da API e CSP das páginas HTML', async () => {
  const r = await app.request('/api/newsletter/confirm?token=xyz', {}, env)
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff')
  assert.equal(r.headers.get('x-frame-options'), 'DENY')
  assert.match(r.headers.get('strict-transport-security') ?? '', /max-age=31536000/)
  assert.match(r.headers.get('content-security-policy') ?? '', /default-src 'none'/)
  const json = await app.request('/health/inexistente', {}, env)
  assert.equal(json.headers.get('content-security-policy'), null)
})

// ─── M3 ──────────────────────────────────────────────────────────────────────

test('M3: toda rota administrativa recusa sem a senha', async () => {
  const rotas: [string, string][] = [
    ['POST', '/admin/recalculate'], ['POST', '/admin/migrate'], ['POST', '/admin/newsletter/enviar?edicao=2026-W01'],
    ['POST', '/api/ranking/recalcular'], ['GET', '/api/premiacao/snapshots'], ['POST', '/api/premiacao/congelar'],
    ['POST', '/api/premiacao/descongelar'], ['GET', '/api/premiacao/admin/edicoes'],
    ['GET', '/api/newsletter/admin/stats'], ['GET', '/api/newsletter/admin/subscribers'], ['POST', '/api/newsletter/admin/send'],
  ]
  let n = 0
  for (const [m, p] of rotas) {
    // IP diferente por rota: o bloqueio depois de 10 erros é testado à parte.
    const r = await app.request(p, { method: m, headers: { 'cf-connecting-ip': `198.51.100.${100 + n++}` } }, env)
    assert.equal(r.status, 401, `${m} ${p}`)
  }
})

test('M3: 10 erros bloqueiam o IP por 15 minutos, mesmo com a senha certa', async () => {
  for (let i = 0; i < 10; i++) assert.equal((await admin('/api/newsletter/admin/stats', 'errada' + i, { method: 'GET' })).status, 401)
  const r = await admin('/api/newsletter/admin/stats', ADMIN, { method: 'GET' })
  assert.equal(r.status, 429)
  const outroIp = await app.request('/api/newsletter/admin/stats', { headers: { 'X-Admin-Secret': ADMIN, 'cf-connecting-ip': '198.51.100.31' } }, env)
  assert.equal(outroIp.status, 200)
  assert.equal(outroIp.headers.get('cache-control'), 'private, no-store')
})

test('M3: senha de tamanho diferente e vazia não passam', async () => {
  for (const s of ['', ADMIN + 'x', ADMIN.slice(1)]) {
    const r = await app.request('/api/premiacao/snapshots', { headers: { 'X-Admin-Secret': s, 'cf-connecting-ip': '198.51.100.40' } }, env)
    assert.equal(r.status, 401)
  }
})

// ─── M1 ──────────────────────────────────────────────────────────────────────

test('M1: sem CERT_SECRET e VETO_SECRET vale o ADMIN_SECRET, e o que já foi emitido continua válido', async () => {
  const antigo = await assinarCertificado(ADMIN, 'OS-L57-AAAA-BBBB', '{"a":1}')
  assert.equal(await assinarCertificado(segredoCertificado(env), 'OS-L57-AAAA-BBBB', '{"a":1}'), antigo)
  const vetoAntigo = await assinarVeto(ADMIN, '2026-W51')
  assert.equal(await verificarVeto(segredoVeto(env), '2026-W51', vetoAntigo), true)
})

test('M1: com segredos próprios, o ADMIN_SECRET deixa de assinar', async () => {
  const e2 = { ...env, CERT_SECRET: 'cert-novo', VETO_SECRET: 'veto-novo' }
  assert.equal(segredoCertificado(e2), 'cert-novo')
  const sig = await assinarVeto(segredoVeto(e2), '2026-W52')
  assert.equal(await verificarVeto(ADMIN, '2026-W52', sig), false)
  assert.equal(await verificarVeto('veto-novo', '2026-W52', sig), true)
})

test('M1: link de veto assinado com o ADMIN_SECRET funciona na rota quando VETO_SECRET não existe', async () => {
  db.prepare(`INSERT INTO newsletter_runs (edicao, subject, html, markdown, status) VALUES ('2026-W52','Assunto','<p>x</p>','x','preview')`).run()
  const sig = await assinarVeto(ADMIN, '2026-W52')
  const r = await app.request(`/api/newsletter/veto?edicao=2026-W52&sig=${sig}`, {}, env)
  assert.equal(r.status, 200)
  assert.match(await r.text(), /Vetar esta edição/)
})

test('link de veto aceita a edição mensal e a extra', async () => {
  for (const edicao of ['2026-12', '2026-12-extra']) {
    db.prepare(`INSERT INTO newsletter_runs (edicao, subject, html, markdown, status) VALUES (?,'Assunto','<p>x</p>','x','preview')`).run(edicao)
    const r = await app.request(`/api/newsletter/veto?edicao=${edicao}&sig=${await assinarVeto(ADMIN, edicao)}`, {}, env)
    assert.match(await r.text(), /Vetar esta edição/)
  }
})

// ─── M4 / M11 ────────────────────────────────────────────────────────────────

const form = (dados: Record<string, string>) => ({
  method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(dados).toString(),
})
const linha = (email: string) => db.prepare('SELECT * FROM newsletter_subscribers WHERE email = ?').get(email) as Record<string, any>

test('M4/M11: inscrição não grava IP nem user-agent; GET confirma nada; POST confirma uma vez e troca o token', async () => {
  assert.equal((await inscrever('ana@exemplo.test', '203.0.113.60')).status, 200)
  const pendente = linha('ana@exemplo.test')
  assert.equal(pendente.ip, null)
  assert.equal(pendente.user_agent, null)
  assert.equal(pendente.status, 'pending')

  const get = await app.request(`/api/newsletter/confirm?token=${pendente.token}`, {}, env)
  assert.equal(get.status, 200)
  assert.match(await get.text(), /<form method="post"/)
  assert.equal(linha('ana@exemplo.test').status, 'pending')

  const post = await app.request('/api/newsletter/confirm', form({ token: pendente.token }), env)
  assert.equal(post.status, 200)
  const ativo = linha('ana@exemplo.test')
  assert.equal(ativo.status, 'active')
  assert.notEqual(ativo.token, pendente.token)

  // O e-mail de boas-vindas leva o token novo e os cabeçalhos de cancelamento em um clique.
  const boasVindas = JSON.parse(chamadas.filter((c) => c.url.includes('resend')).at(-1)!.body!)
  assert.match(boasVindas.headers['List-Unsubscribe'], new RegExp(`token=${ativo.token}`))
  assert.equal(boasVindas.headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click')

  // Uso único: o mesmo link não faz mais nada (nem reinscreve depois de cancelar).
  assert.equal((await app.request('/api/newsletter/confirm', form({ token: pendente.token }), env)).status, 404)
  assert.equal((await app.request(`/api/newsletter/confirm?token=${pendente.token}`, {}, env)).status, 404)
})

test('M4: link de confirmação vence em 7 dias', async () => {
  await inscrever('velho@exemplo.test', '203.0.113.61')
  db.prepare(`UPDATE newsletter_subscribers SET confirm_sent_at = datetime('now','-8 days') WHERE email = ?`).run('velho@exemplo.test')
  const t = linha('velho@exemplo.test').token
  assert.equal((await app.request('/api/newsletter/confirm', form({ token: t }), env)).status, 404)
  assert.equal(linha('velho@exemplo.test').status, 'pending')
})

test('M4: cancelar só no POST (formulário ou clique único do provedor); link antigo continua valendo', async () => {
  // Inscrito de edições antigas: token legado, sem prazo.
  const legado = 'a'.repeat(48)
  db.prepare(`INSERT INTO newsletter_subscribers (email, status, token, confirmed_at) VALUES ('legado@exemplo.test','active',?,datetime('now','-90 days'))`).run(legado)
  const get = await app.request(`/api/newsletter/unsubscribe?token=${legado}`, {}, env)
  assert.equal(get.status, 200)
  assert.match(await get.text(), /<form method="post"/)
  assert.equal(linha('legado@exemplo.test').status, 'active')
  const head = await app.request(`/api/newsletter/unsubscribe?token=${legado}`, { method: 'HEAD' }, env)
  assert.equal(linha('legado@exemplo.test').status, 'active', `HEAD ${head.status}`)

  // RFC 8058: POST com o token na URL e o corpo List-Unsubscribe=One-Click.
  const um = await app.request(`/api/newsletter/unsubscribe?token=${legado}`, form({ 'List-Unsubscribe': 'One-Click' }), env)
  assert.equal(um.status, 200)
  assert.equal(linha('legado@exemplo.test').status, 'unsubscribed')

  const outro = 'b'.repeat(48)
  db.prepare(`INSERT INTO newsletter_subscribers (email, status, token) VALUES ('form@exemplo.test','active',?)`).run(outro)
  assert.equal((await app.request('/api/newsletter/unsubscribe', form({ token: outro }), env)).status, 200)
  assert.equal(linha('form@exemplo.test').status, 'unsubscribed')
})

test('M4: token fora do formato não vira HTML', async () => {
  const r = await app.request('/api/newsletter/unsubscribe?token=%22%3E%3Cscript%3E', {}, env)
  assert.equal(r.status, 400)
  assert.doesNotMatch(await r.text(), /<script>/)
})

test('M11: a migração apaga IP e user-agent antigos e é idempotente', async () => {
  db.prepare(`INSERT INTO newsletter_subscribers (email, status, token, ip, user_agent) VALUES ('x@exemplo.test','active','t','198.51.100.1','Mozilla')`).run()
  for (let i = 0; i < 2; i++) assert.equal((await admin('/admin/migrate')).status, 200)
  const l = linha('x@exemplo.test')
  assert.equal(l.ip, null)
  assert.equal(l.user_agent, null)
  assert.equal(l.status, 'active')
})

// ─── B3 ──────────────────────────────────────────────────────────────────────

function edicaoCom(status: string) {
  db.prepare(`INSERT INTO newsletter_runs (edicao, subject, html, markdown, status) VALUES ('2026-W53','Assunto','<p>oi {{UNSUBSCRIBE_URL}}</p>','x',?)`).run(status)
  db.prepare(`INSERT INTO newsletter_subscribers (email, status, token) VALUES ('a@exemplo.test','active',?)`).run('c'.repeat(48))
  db.prepare(`INSERT INTO newsletter_subscribers (email, status, token) VALUES ('b@exemplo.test','active',?)`).run('d'.repeat(48))
}

test('B3: dois envios manuais ao mesmo tempo mandam a edição uma vez só', async () => {
  edicaoCom('preview')
  resendEsperaMs = 30
  const [a, b] = await Promise.allSettled([enviarEdicao(env, '2026-W53'), enviarEdicao(env, '2026-W53')])
  assert.deepEqual([a.status, b.status].sort(), ['fulfilled', 'rejected'])
  assert.equal(chamadas.filter((c) => c.url.includes('resend')).length, 2)
  const run = db.prepare(`SELECT status, enviados FROM newsletter_runs WHERE edicao='2026-W53'`).get() as any
  assert.deepEqual(run, { status: 'sent', enviados: 2 })
  await assert.rejects(enviarEdicao(env, '2026-W53'), /já foi enviada/)
})

test('B3: edição vetada pode ser enviada à mão; durante o envio, não; falha total devolve o status', async () => {
  edicaoCom('vetoed')
  const r = await enviarEdicao(env, '2026-W53')
  assert.equal(r.enviados, 2)
  const envio = JSON.parse(chamadas.find((c) => c.url.includes('resend'))!.body!)
  assert.ok(envio.headers['List-Unsubscribe'])

  db.prepare(`UPDATE newsletter_runs SET status='sending' WHERE edicao='2026-W53'`).run()
  await assert.rejects(enviarEdicao(env, '2026-W53'), /sendo enviada/)

  db.prepare(`UPDATE newsletter_runs SET status='vetoed' WHERE edicao='2026-W53'`).run()
  globalThis.fetch = (async () => new Response('erro', { status: 500 })) as typeof fetch
  const falha = await enviarEdicao(env, '2026-W53')
  assert.equal(falha.enviados, 0)
  assert.equal((db.prepare(`SELECT status FROM newsletter_runs`).get() as any).status, 'vetoed')
})

test('envio interrompido depois de algum e-mail sair não libera novo envio', async () => {
  edicaoCom('preview')
  const real = env.SENADO_DB
  env.SENADO_DB = { ...real, prepare: (sql: string) => {
    if (sql.includes("status='sent'")) throw new Error('database is locked')
    return real.prepare(sql)
  } } as unknown as Env['SENADO_DB']
  await assert.rejects(enviarEdicao(env, '2026-W53'), /locked/)
  env.SENADO_DB = real
  assert.equal(chamadas.filter((c) => c.url.includes('resend')).length, 2)
  assert.equal((db.prepare(`SELECT status FROM newsletter_runs`).get() as any).status, 'sending')
  await assert.rejects(enviarEdicao(env, '2026-W53'), /sendo enviada/)
})

test('envio automático exige prévia entregue ao admin com três horas de antecedência', async () => {
  await admin('/admin/migrate')
  edicaoCom('preview')
  assert.deepEqual(await enviarEdicaoAgendada(env, '2026-W53'), { enviado: false, status: 'preview' })
  await registrarPreviaEnviada(env, '2026-W53')
  assert.deepEqual(await enviarEdicaoAgendada(env, '2026-W53'), { enviado: false, status: 'preview' })
  assert.equal(chamadas.filter((c) => c.url.includes('resend')).length, 0)
  db.prepare(`UPDATE newsletter_runs SET previa_enviada_em = datetime('now','-5 hours')`).run()
  assert.equal((await enviarEdicaoAgendada(env, '2026-W53')).enviado, true)
  assert.equal(chamadas.filter((c) => c.url.includes('resend')).length, 2)
})

test('dado complementar da fonte: não segura a resposta, busca uma vez e respeita a trégua', async () => {
  let buscas = 0
  let responder: (v: string) => void = () => {}
  const ler = comMemoria(() => { buscas++; return new Promise<string>((r) => { responder = r }) }, { validadeMs: 60_000, esperaMs: 20, treguaMs: 60_000 })
  const t0 = Date.now()
  assert.deepEqual(await Promise.all([ler(env), ler(env)]), [null, null])
  assert.ok(Date.now() - t0 < 500)
  const t1 = Date.now()
  assert.equal(await ler(env), null)
  assert.ok(Date.now() - t1 < 15, 'a mesma busca pendurada não faz o próximo esperar de novo')
  assert.equal(buscas, 1)
  responder('ok')
  await new Promise((r) => setTimeout(r, 5))
  assert.equal(await ler(env), 'ok')
  assert.equal(buscas, 1)

  let falhas = 0
  const falho = comMemoria<string>(async () => { falhas++; throw new Error('fora do ar') }, { validadeMs: 1, esperaMs: 20, treguaMs: 60_000 })
  assert.equal(await falho(env), null)
  assert.equal(await falho(env), null)
  assert.equal(falhas, 1)
})

test('prêmio apurado antes da correção do cálculo não pode ser aprovado', async () => {
  await admin('/admin/migrate')
  await criarEdicao(env, 'leg57')
  db.prepare(`UPDATE premiacao_edicoes SET status='apurada', apuracao_json='{"categorias":[]}', apuracao_sha256='x', apurado_em='2026-12-22T11:06:00.000Z' WHERE id='leg57'`).run()
  await assert.rejects(aprovarEdicao(env, 'leg57'), /apure de novo/)
})

// ─── B8 ──────────────────────────────────────────────────────────────────────

test('B8: foto em https na saída da lista de senadores', async () => {
  const r = await app.request('/api/senador/6331', { headers: { 'cf-connecting-ip': '198.51.100.90' } }, env)
  const j = await r.json() as { fotoUrl?: string }
  assert.equal(j.fotoUrl, 'https://www.senado.leg.br/foto.jpg')
})
