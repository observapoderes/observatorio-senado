/**
 * Entrada no painel por passkey: cadastro, entrada, sessão, desafio, origem, CORS
 * e convivência com a senha. Sem rede, banco em memória e um aparelho simulado
 * que assina de verdade (P-256).
 *
 * Rodar: pnpm --filter worker test:acesso   (tsx --test tests/acesso.ts)
 */
import assert from 'node:assert/strict'
import { createHash, generateKeyPairSync, randomBytes, sign, type KeyObject } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { beforeEach, test } from 'node:test'
import Database from 'better-sqlite3'
import { isoBase64URL, isoCBOR } from '@simplewebauthn/server/helpers'
import { app } from '../src/index'
import { SqliteD1 } from '../src/runtime/node/d1-sqlite'
import { apelidoPadrao, configPasskey, DESAFIO_MS, NOME_CONTA, RECENTE_MS, SESSAO_MS } from '../src/services/acesso'
import type { Env } from '../src/types'

const ADMIN = 'senha-ficticia-de-teste'
const SITE = 'https://observasenado.org'
let db: Database.Database
let env: Env
let emails: string[]

const fetchOriginal = globalThis.fetch
const agoraOriginal = Date.now
test.after(() => { globalThis.fetch = fetchOriginal; Date.now = agoraOriginal })

beforeEach(async () => {
  Date.now = agoraOriginal
  emails = []
  globalThis.fetch = (async (url: unknown, init?: RequestInit) => {
    if (String(url) !== 'https://api.resend.com/emails') return Response.json({})
    emails.push(String(init?.body))
    return Response.json({ id: 'x' })
  }) as typeof fetch
  db = new Database(':memory:')
  db.exec(readFileSync(new URL('../src/db/schema.sql', import.meta.url), 'utf8'))
  env = {
    SENADO_DB: new SqliteD1(db) as unknown as Env['SENADO_DB'],
    SENADO_CACHE: { get: async () => null, put: async () => {}, delete: async () => {} } as unknown as Env['SENADO_CACHE'],
    ADM_BASE_URL: 'https://adm.exemplo.test', LEGIS_BASE_URL: 'https://legis.exemplo.test',
    CACHE_TTL: '60', ENVIRONMENT: 'production', ADMIN_SECRET: ADMIN,
  }
  for (let i = 0; i < 2; i++) { // idempotente
    const r = await app.request('/admin/migrate', { method: 'POST', headers: { 'X-Admin-Secret': ADMIN } }, env)
    const { results } = await r.json() as { results: { ok: boolean; sql: string }[] }
    assert.deepEqual(results.filter((x) => !x.ok), [])
  }
})

// ─── Navegador e aparelho simulados ──────────────────────────────────────────

let proximoIp = 1
class Navegador {
  cookies = new Map<string, string>()
  ultimosCookies: string[] = []
  ip = `198.51.100.${proximoIp++}`
  constructor(public origem: string | null = SITE) {}
  async pedir(metodo: string, caminho: string, corpo?: unknown, cabecalhos: Record<string, string> = {}): Promise<Response> {
    const h: Record<string, string> = { 'cf-connecting-ip': this.ip, ...cabecalhos }
    if (this.origem) h.Origin = this.origem
    if (this.cookies.size) h.Cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ')
    if (corpo !== undefined) h['Content-Type'] = 'application/json'
    const r = await app.request(caminho, { method: metodo, headers: h, body: corpo === undefined ? undefined : JSON.stringify(corpo) }, env)
    this.ultimosCookies = r.headers.getSetCookie()
    for (const c of this.ultimosCookies) {
      const [, nome, valor] = /^([^=]+)=([^;]*)/.exec(c)!
      if (/max-age=0/i.test(c)) this.cookies.delete(nome); else this.cookies.set(nome, valor)
    }
    return r
  }
}

const sha = (d: string | Uint8Array) => createHash('sha256').update(d).digest()
const b64 = (d: Uint8Array) => Buffer.from(d).toString('base64url')

class Aparelho {
  id = randomBytes(16)
  contador = 0
  chave: KeyObject
  publica: KeyObject
  constructor() {
    const par = generateKeyPairSync('ec', { namedCurve: 'P-256' })
    this.chave = par.privateKey
    this.publica = par.publicKey
  }
  private dados(rp: string, bandeiras: number) {
    const n = Buffer.alloc(4)
    n.writeUInt32BE(this.contador)
    return Buffer.concat([sha(rp), Buffer.from([bandeiras]), n])
  }
  private cliente(type: string, challenge: string, origin: string) {
    return Buffer.from(JSON.stringify({ type, challenge, origin, crossOrigin: false }))
  }
  criar(o: { challenge: string }, { origem = SITE, rp = 'observasenado.org', uv = true } = {}) {
    const jwk = this.publica.export({ format: 'jwk' })
    const cose = isoCBOR.encode(new Map<number, number | Uint8Array>([
      [1, 2], [3, -7], [-1, 1], [-2, new Uint8Array(Buffer.from(jwk.x!, 'base64url'))], [-3, new Uint8Array(Buffer.from(jwk.y!, 'base64url'))],
    ]))
    const authData = Buffer.concat([this.dados(rp, uv ? 0x45 : 0x41), Buffer.alloc(16), Buffer.from([0, this.id.length]), this.id, Buffer.from(cose)])
    const attestationObject = isoCBOR.encode(new Map<string, unknown>([['fmt', 'none'], ['attStmt', new Map()], ['authData', new Uint8Array(authData)]]) as never)
    return {
      id: b64(this.id), rawId: b64(this.id), type: 'public-key', clientExtensionResults: {},
      response: { clientDataJSON: b64(this.cliente('webauthn.create', o.challenge, origem)), attestationObject: b64(attestationObject), transports: ['internal'] },
    }
  }
  assinar(o: { challenge: string }, { origem = SITE, rp = 'observasenado.org', uv = true, avancar = true } = {}) {
    if (avancar) this.contador += 1
    const authData = this.dados(rp, uv ? 0x05 : 0x01)
    const cliente = this.cliente('webauthn.get', o.challenge, origem)
    return {
      id: b64(this.id), rawId: b64(this.id), type: 'public-key', clientExtensionResults: {},
      response: { clientDataJSON: b64(cliente), authenticatorData: b64(authData), signature: b64(sign('sha256', Buffer.concat([authData, sha(cliente)]), this.chave)) },
    }
  }
}

const SENHA = { 'X-Admin-Secret': ADMIN }
type Opcoes = { challenge: string } & Record<string, unknown>

async function cadastrar(n: Navegador, a: Aparelho, apelido?: string, cab: Record<string, string> = SENHA) {
  const o = await n.pedir('POST', '/api/acesso/cadastro/opcoes', undefined, cab)
  assert.equal(o.status, 200)
  return n.pedir('POST', '/api/acesso/cadastro', { resposta: a.criar(await o.json() as Opcoes), apelido }, cab)
}
async function entrar(n: Navegador, a: Aparelho, op?: Parameters<Aparelho['assinar']>[1]) {
  const o = await n.pedir('POST', '/api/acesso/entrada/opcoes')
  assert.equal(o.status, 200)
  return n.pedir('POST', '/api/acesso/entrada', a.assinar(await o.json() as Opcoes, op))
}
async function preparado() {
  const a = new Aparelho()
  assert.equal((await cadastrar(new Navegador(), a)).status, 201)
  const n = new Navegador()
  assert.equal((await entrar(n, a)).status, 200)
  return { n, a }
}
const avancar = (ms: number) => { const base = Date.now(); Date.now = () => base + ms }
const linhas = (t: string) => (db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n

// ─── Cadastro ────────────────────────────────────────────────────────────────

test('cadastro, lista, apelido e remoção exigem entrada', async () => {
  const n = new Navegador()
  for (const [m, p] of [['POST', '/cadastro/opcoes'], ['POST', '/cadastro'], ['GET', '/passkeys'], ['PATCH', '/passkeys/x'], ['DELETE', '/passkeys/x']]) {
    assert.equal((await n.pedir(m, `/api/acesso${p}`, m === 'GET' ? undefined : {})).status, 401, `${m} ${p}`)
    assert.equal((await n.pedir(m, `/api/acesso${p}`, m === 'GET' ? undefined : {}, { 'X-Admin-Secret': 'errada' })).status, 401)
  }
  assert.equal(linhas('admin_desafios'), 0)
})

test('opções de cadastro: domínio configurado, verificação da pessoa e nome sem dado pessoal', async () => {
  const n = new Navegador()
  const o = await (await n.pedir('POST', '/api/acesso/cadastro/opcoes', undefined, SENHA)).json() as Opcoes & {
    rp: { id: string }; user: { name: string; displayName: string }; authenticatorSelection: { residentKey: string; userVerification: string }; attestation: string
  }
  assert.equal(o.rp.id, 'observasenado.org')
  assert.equal(o.user.name, NOME_CONTA)
  assert.equal(o.user.displayName, NOME_CONTA)
  assert.equal(o.authenticatorSelection.residentKey, 'required')
  assert.equal(o.authenticatorSelection.userVerification, 'required')
  assert.equal(o.attestation, 'none')
  assert.match(apelidoPadrao(), /^Passkey de \d{2}\/\d{2}\/\d{4}$/)
})

test('caminho completo: cadastrar com a senha, entrar, usar o painel, dar apelido, sair e remover', async () => {
  const a = new Aparelho()
  const comSenha = new Navegador()
  const novo = await cadastrar(comSenha, a)
  assert.equal(novo.status, 201)
  const p = await novo.json() as { id: string; apelido: string }
  assert.equal(p.apelido, apelidoPadrao())

  const n = new Navegador()
  assert.deepEqual(await (await n.pedir('GET', '/api/acesso/estado')).json(), { autenticado: false, venceEm: null, temPasskey: true, origemAceita: true })
  const e = await entrar(n, a)
  assert.equal(e.status, 200)
  const cookie = n.ultimosCookies.find((c) => c.startsWith('__Host-sessao=') && !/max-age=0/i.test(c))!
  for (const parte of ['HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/', 'Max-Age=43200']) assert.ok(cookie.includes(parte), parte)
  assert.ok(!/domain=/i.test(cookie))
  // No banco só o hash do token
  const token = n.cookies.get('__Host-sessao')!
  assert.equal(Buffer.from(token, 'base64url').length, 32)
  assert.equal((db.prepare('SELECT token_hash FROM admin_sessoes').get() as { token_hash: string }).token_hash, sha(token).toString('hex'))

  assert.equal((await n.pedir('GET', '/api/newsletter/admin/stats')).status, 200)
  assert.equal((await n.pedir('GET', '/api/premiacao/admin/edicoes')).status, 200)
  assert.equal((await n.pedir('PATCH', `/api/acesso/passkeys/${p.id}`, { apelido: '  Celular\n novo ' })).status, 200)
  const lista = await (await n.pedir('GET', '/api/acesso/passkeys')).json() as { passkeys: { apelido: string; usadaEm: string | null }[] }
  assert.equal(lista.passkeys[0].apelido, 'Celular novo')
  assert.ok(lista.passkeys[0].usadaEm)
  assert.ok(!JSON.stringify(lista).includes('chave_publica'))

  // Sair apaga no servidor: guardar o cookie não adianta
  assert.equal((await n.pedir('POST', '/api/acesso/sair')).status, 200)
  assert.equal(linhas('admin_sessoes'), 0)
  n.cookies.set('__Host-sessao', token)
  assert.equal((await n.pedir('GET', '/api/newsletter/admin/stats')).status, 401)

  // Remover a última não tranca ninguém
  assert.equal((await comSenha.pedir('DELETE', `/api/acesso/passkeys/${p.id}`, undefined, SENHA)).status, 200)
  assert.equal((await n.pedir('POST', '/api/acesso/entrada/opcoes')).status, 404)
  assert.equal((await comSenha.pedir('GET', '/api/newsletter/admin/stats', undefined, SENHA)).status, 200)
})

test('a mesma passkey não entra duas vezes na lista, e a resposta sem verificação da pessoa é recusada', async () => {
  const a = new Aparelho()
  const n = new Navegador()
  assert.equal((await cadastrar(n, a)).status, 201)
  assert.equal((await cadastrar(n, a)).status, 409)
  const o = await (await n.pedir('POST', '/api/acesso/cadastro/opcoes', undefined, SENHA)).json() as Opcoes
  assert.equal((await n.pedir('POST', '/api/acesso/cadastro', { resposta: new Aparelho().criar(o, { uv: false }) }, SENHA)).status, 400)
  assert.equal(linhas('admin_passkeys'), 1)
})

// ─── Desafio ─────────────────────────────────────────────────────────────────

test('desafio vencido, repetido ou trocado é recusado', async () => {
  const { n, a } = await preparado()
  const opcoes = async (x: Navegador) => await (await x.pedir('POST', '/api/acesso/entrada/opcoes')).json() as Opcoes

  // repetido: a mesma resposta, com o mesmo cookie de desafio, não vale de novo
  const r1 = new Navegador()
  const resposta = a.assinar(await opcoes(r1))
  const cookie = r1.cookies.get('__Host-desafio')!
  assert.equal((await r1.pedir('POST', '/api/acesso/entrada', resposta)).status, 200)
  r1.cookies.clear()
  r1.cookies.set('__Host-desafio', cookie)
  assert.equal((await r1.pedir('POST', '/api/acesso/entrada', resposta)).status, 401)

  // trocado: resposta ao desafio de um navegador enviada por outro
  const [x, y] = [new Navegador(), new Navegador()]
  const ox = await opcoes(x)
  await opcoes(y)
  assert.equal((await y.pedir('POST', '/api/acesso/entrada', a.assinar(ox))).status, 401)

  // sem cookie de desafio
  const z = new Navegador()
  const oz = await opcoes(z)
  z.cookies.clear()
  assert.equal((await z.pedir('POST', '/api/acesso/entrada', a.assinar(oz))).status, 401)

  // desafio de entrada não serve para cadastro, e o de cadastro com senha não serve para a sessão
  const oe = await opcoes(n)
  assert.equal((await n.pedir('POST', '/api/acesso/cadastro', { resposta: new Aparelho().criar(oe) })).status, 400)
  const oc = await (await n.pedir('POST', '/api/acesso/cadastro/opcoes', undefined, SENHA)).json() as Opcoes
  assert.equal((await n.pedir('POST', '/api/acesso/cadastro', { resposta: new Aparelho().criar(oc) })).status, 400)

  // vencido
  const v = new Navegador()
  const ov = await opcoes(v)
  avancar(DESAFIO_MS + 1)
  assert.equal((await v.pedir('POST', '/api/acesso/entrada', a.assinar(ov))).status, 401)
  assert.equal(linhas('admin_passkeys'), 1)
})

test('origem, domínio, verificação da pessoa, assinatura e contador conferidos na entrada', async () => {
  const { a } = await preparado()
  const n = new Navegador()
  assert.equal((await entrar(n, a, { origem: 'https://www.observasenado.org' })).status, 401)
  assert.equal((await entrar(n, a, { origem: 'http://localhost:3000' })).status, 401)
  assert.equal((await entrar(n, a, { rp: 'outro.test' })).status, 401)
  assert.equal((await entrar(n, a, { uv: false })).status, 401)
  const falso = new Aparelho()
  falso.id = a.id
  falso.contador = 50
  assert.equal((await entrar(n, falso)).status, 401)
  a.contador = 0 // cópia antiga da passkey
  assert.equal((await entrar(n, a, { avancar: false })).status, 401)
  assert.equal(n.cookies.has('__Host-sessao'), false)
  // pedido vindo de outra origem, ou sem origem, nem começa
  for (const o of ['https://www.observasenado.org', 'https://exemplo.test', null]) {
    const m = new Navegador(o)
    for (const p of ['/entrada/opcoes', '/entrada', '/sair']) assert.equal((await m.pedir('POST', `/api/acesso${p}`, {})).status, 403, `${o} ${p}`)
  }
})

test('dez falhas, de passkey ou de senha, bloqueiam o IP', async () => {
  const { n, a } = await preparado()
  const m = new Navegador()
  for (let i = 0; i < 5; i++) assert.equal((await entrar(m, a, { uv: false })).status, 401)
  for (let i = 0; i < 5; i++) assert.equal((await m.pedir('GET', '/api/newsletter/admin/stats', undefined, { 'X-Admin-Secret': `errada${i}` })).status, 401)
  assert.equal((await m.pedir('POST', '/api/acesso/entrada/opcoes')).status, 429)
  assert.equal((await m.pedir('POST', '/api/acesso/entrada', {})).status, 429)
  assert.equal((await m.pedir('GET', '/api/newsletter/admin/stats', undefined, SENHA)).status, 429)
  assert.equal((await n.pedir('GET', '/api/newsletter/admin/stats')).status, 200)
})

test('sessão vencida não conta como tentativa: painel esquecido aberto não bloqueia o dono', async () => {
  const { n } = await preparado()
  avancar(SESSAO_MS + 1)
  for (let i = 0; i < 15; i++) assert.equal((await n.pedir('GET', '/api/premiacao/admin/edicoes')).status, 401)
  n.cookies.clear()
  for (let i = 0; i < 15; i++) assert.equal((await n.pedir('GET', '/api/premiacao/admin/edicoes')).status, 401)
  assert.equal((await n.pedir('GET', '/api/premiacao/admin/edicoes', undefined, SENHA)).status, 200)
})

// ─── Sessão ──────────────────────────────────────────────────────────────────

test('sessão vencida, encerrada ou inventada não entra, e as vencidas são apagadas', async () => {
  const { n, a } = await preparado()
  const inventada = new Navegador()
  inventada.cookies.set('__Host-sessao', randomBytes(32).toString('base64url'))
  assert.equal((await inventada.pedir('GET', '/api/newsletter/admin/stats')).status, 401)
  avancar(SESSAO_MS - 1000)
  assert.equal((await n.pedir('GET', '/api/newsletter/admin/stats')).status, 200)
  avancar(1001)
  assert.equal((await n.pedir('GET', '/api/newsletter/admin/stats')).status, 401)
  assert.equal((await (await n.pedir('GET', '/api/acesso/estado')).json() as { autenticado: boolean }).autenticado, false)
  assert.equal(linhas('admin_sessoes'), 1)
  assert.equal((await entrar(new Navegador(), a)).status, 200)
  assert.equal(linhas('admin_sessoes'), 1, 'a vencida saiu, ficou a nova')
})

test('entrar de novo troca o token; remover a passkey encerra as sessões dela em outros aparelhos', async () => {
  const { n, a } = await preparado()
  const antigo = n.cookies.get('__Host-sessao')!
  assert.equal((await entrar(n, a)).status, 200)
  assert.notEqual(n.cookies.get('__Host-sessao'), antigo)
  const outro = new Navegador()
  assert.equal((await entrar(outro, a)).status, 200)
  assert.equal(linhas('admin_sessoes'), 2)
  assert.equal((await n.pedir('DELETE', `/api/acesso/passkeys/${b64(a.id)}`)).status, 200)
  assert.equal((await outro.pedir('GET', '/api/newsletter/admin/stats')).status, 401)
  assert.equal((await n.pedir('GET', '/api/newsletter/admin/stats')).status, 200)
})

test('cadastrar e remover pedem entrada recente; dar apelido, não', async () => {
  const { n, a } = await preparado()
  const id = b64(a.id)
  avancar(RECENTE_MS + 1)
  const r = await n.pedir('POST', '/api/acesso/cadastro/opcoes')
  assert.equal(r.status, 403)
  assert.equal((await r.json() as { confirmar: boolean }).confirmar, true)
  assert.equal((await n.pedir('DELETE', `/api/acesso/passkeys/${id}`)).status, 403)
  assert.equal((await n.pedir('PATCH', `/api/acesso/passkeys/${id}`, { apelido: 'Outro' })).status, 200)
  assert.equal((await entrar(n, a)).status, 200) // confirma de novo
  assert.equal((await n.pedir('POST', '/api/acesso/cadastro/opcoes')).status, 200)
})

// ─── CSRF, CORS e senha ──────────────────────────────────────────────────────

test('com cookie, gravar exige o Origin do painel; com a senha no cabeçalho, não', async () => {
  const { n, a } = await preparado()
  const id = b64(a.id)
  for (const origem of [null, 'https://www.observasenado.org', 'https://observasenado.pages.dev', 'https://exemplo.test', 'null']) {
    n.origem = origem
    for (const [m, p] of [['POST', '/api/premiacao/descongelar'], ['POST', '/api/newsletter/admin/veto'], ['POST', '/admin/migrate'], ['PATCH', `/api/acesso/passkeys/${id}`], ['DELETE', `/api/acesso/passkeys/${id}`]]) {
      assert.equal((await n.pedir(m, p, {})).status, 403, `${origem} ${m} ${p}`)
    }
  }
  n.origem = SITE
  assert.equal((await n.pedir('POST', '/admin/migrate')).status, 200)
  // cron e scripts: cabeçalho, sem Origin e sem cookie
  const script = new Navegador(null)
  assert.equal((await script.pedir('POST', '/admin/migrate', undefined, SENHA)).status, 200)
  assert.equal((await script.pedir('GET', '/api/newsletter/admin/stats', undefined, SENHA)).status, 200)
  assert.equal((await script.pedir('GET', '/api/newsletter/admin/stats', undefined, { 'X-Admin-Secret': 'errada' })).status, 401)
})

test('CORS com credenciais só no painel e só para a origem dele', async () => {
  const cab = async (caminho: string, origem: string, metodo = 'GET') => {
    const r = await app.request(caminho, { method: metodo, headers: { Origin: origem, 'Access-Control-Request-Method': 'POST', 'cf-connecting-ip': '192.0.2.1' } }, env)
    return [r.headers.get('access-control-allow-origin'), r.headers.get('access-control-allow-credentials')]
  }
  const painel = ['/api/acesso/estado', '/api/newsletter/admin/stats', '/api/premiacao/admin/edicoes', '/api/premiacao/snapshots', '/api/ranking/recalcular', '/admin/migrate']
  for (const p of painel) {
    assert.deepEqual(await cab(p, SITE, 'OPTIONS'), [SITE, 'true'], p)
    assert.deepEqual(await cab(p, 'https://www.observasenado.org', 'OPTIONS'), ['https://www.observasenado.org', null], p)
    assert.deepEqual(await cab(p, 'https://exemplo.test', 'OPTIONS'), [null, null], p)
    assert.deepEqual(await cab(p, 'http://localhost:3000', 'OPTIONS'), [null, null], p)
  }
  for (const p of ['/health', '/api/ranking', '/api/premiacao', '/api/newsletter/subscribe', '/api/consulta-publica', '/api/senador/6331', '/api/premiacao/administrador']) {
    for (const m of ['GET', 'OPTIONS']) assert.deepEqual(await cab(p, SITE, m), [SITE, null], `${m} ${p}`)
  }
})

test('configuração: localhost só fora de produção; padrão é o endereço do site', () => {
  const local = { PASSKEY_RP_ID: 'localhost', PASSKEY_ORIGENS: 'http://localhost:3462, https://observasenado.org' }
  assert.deepEqual(configPasskey({ ENVIRONMENT: 'production' }), { rpID: 'observasenado.org', origens: [SITE] })
  assert.deepEqual(configPasskey({ ENVIRONMENT: 'production', ...local }), { rpID: 'observasenado.org', origens: [SITE] })
  assert.deepEqual(configPasskey({ ENVIRONMENT: '', ...local }), { rpID: 'observasenado.org', origens: [SITE] })
  assert.deepEqual(configPasskey({ ENVIRONMENT: 'development', ...local }), { rpID: 'localhost', origens: ['http://localhost:3462', SITE] })
  assert.deepEqual(configPasskey({ ENVIRONMENT: 'development', PASSKEY_ORIGENS: '*, http://exemplo.test, https://a.test/x' }).origens, [SITE])
})

test('banco sem a migração: a senha segue valendo e o estado diz que não há passkey', async () => {
  for (const t of ['admin_passkeys', 'admin_sessoes', 'admin_desafios']) db.exec(`DROP TABLE ${t}`)
  const n = new Navegador()
  n.cookies.set('__Host-sessao', randomBytes(32).toString('base64url'))
  assert.equal((await (await n.pedir('GET', '/api/acesso/estado')).json() as { temPasskey: boolean }).temPasskey, false)
  assert.equal((await n.pedir('GET', '/api/newsletter/admin/stats')).status, 401)
  assert.equal((await n.pedir('GET', '/api/newsletter/admin/stats', undefined, SENHA)).status, 200)
})

test('aviso por e-mail a quem administra quando uma passkey entra ou sai, sem bloquear a mudança', async () => {
  env = { ...env, RESEND_API_KEY: 're_teste', ADMIN_PREVIEW_EMAIL: 'admin@exemplo.test' }
  const a = new Aparelho()
  const n = new Navegador()
  assert.equal((await cadastrar(n, a, '<b>x</b>')).status, 201)
  assert.equal((await n.pedir('DELETE', `/api/acesso/passkeys/${b64(a.id)}`, undefined, SENHA)).status, 200)
  await new Promise((r) => setTimeout(r, 20))
  assert.equal(emails.length, 2)
  assert.ok(emails[0].includes('cadastrada') && emails[1].includes('removida'))
  assert.ok(!(JSON.parse(emails[0]) as { html: string }).html.includes('<b>x</b>'))
})
