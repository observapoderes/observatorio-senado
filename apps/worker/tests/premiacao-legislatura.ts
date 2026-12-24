/**
 * Prêmio para qualquer legislatura: edições genéricas, leitura sempre pela
 * legislatura da edição (nunca pelo relógio), apuração final, e-mail guardado
 * e rotas públicas, com o relógio em 2027-02-20 (a 57ª acabou, a 58ª começou).
 *   pnpm --filter worker test:premiacao-legislatura
 */
import './chrome-falso'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test, before, after } from 'node:test'
import Database from 'better-sqlite3'
import { SqliteD1 } from '../src/runtime/node/d1-sqlite'
import { app } from '../src/index'
import type { Env } from '../src/types'
import { aplicarMigracoes } from '../src/services/migracoes'
import { listSnapshots } from '../src/services/ranking'
import { apurarPremiacao, REGIOES } from '../src/services/premiacao'
import type { Premiacao } from '../src/services/premiacao'
import {
  EdicaoInvalida, apurarEdicaoFinal, aprovarEdicao, criarEdicao, definirEdicao, edicoesPossiveis,
  definirDivulgacao, iniciarApuracao, listarCertificados, obterEdicao, obterScores,
} from '../src/services/premiacao-edicoes'
import { COLUNAS } from '../src/services/ranking-csv'
import { certificadosDeMinuta, enviarMinutaTeste, prontidaoDaEdicao } from '../src/services/premiacao-minuta'

const ADMIN = 'segredo-de-teste'
const HOJE = '2027-02-20T09:00:00-03:00'
const IP = { 'cf-connecting-ip': '203.0.113.31' }
const UFS = Object.values(REGIOES).flatMap((r) => r.ufs)

let db: Database.Database
let env: Env
let cadastro: 'vazio' | 'fora' = 'vazio'
let corpoResend: { to?: string[] } | null = null
const fetchOriginal = globalThis.fetch

class KvMemoria {
  m = new Map<string, unknown>()
  async get(k: string) { return this.m.has(k) ? this.m.get(k) : null }
  async put(k: string, v: string) { this.m.set(k, JSON.parse(v)) }
  async delete(k: string) { this.m.delete(k) }
}

function inserir(legislatura: number, computedAt: string, opcoes: { meses?: number; trocar?: boolean } = {}) {
  const stmt = db.prepare(`
    INSERT INTO ranking_snapshots (
      legislatura, publica_nota, computed_at, senador_cod, nome, partido, uf, bloco, foto_url,
      data_inicio_exercicio, meses_ativos, ids_total,
      dim_produtividade, dim_efetividade, dim_participacao, dim_fiscalizacao, dim_ceap, dim_transparencia,
      ids_total_bruto, elegivel_premio
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,50,50,50,50,50,50,?,1)`)
  let n = 0
  for (const [i, uf] of UFS.entries()) {
    for (let k = 0; k < 4; k++) {
      // `trocar` inverte os dois primeiros do ranking, o que muda o Grande Prêmio.
      let ids = 90 - i * 2 - k * 0.5
      if (opcoes.trocar && n < 2) ids = n === 0 ? 40 : 95
      n++
      stmt.run(legislatura, 1, computedAt, `${uf}${k}`, `Sen ${uf} ${k}`, 'PART', uf, 'BLOCO', '',
        '2023-02-01', opcoes.meses ?? 43, ids, ids)
    }
  }
}

async function pedir(path: string, init: RequestInit = {}, comSenha = false) {
  const headers = { ...IP, ...(comSenha ? { 'X-Admin-Secret': ADMIN } : {}) }
  return app.request(path, { ...init, headers }, env)
}

before(async () => {
  db = new Database(':memory:')
  db.exec(readFileSync(new URL('../src/db/schema.sql', import.meta.url), 'utf8'))
  env = {
    SENADO_DB: new SqliteD1(db), SENADO_CACHE: new KvMemoria(),
    ADM_BASE_URL: 'https://adm.exemplo.test', LEGIS_BASE_URL: 'https://legis.exemplo.test',
    CACHE_TTL: '60', ENVIRONMENT: 'test', RELOGIO_SIMULADO: HOJE,
    ADMIN_SECRET: ADMIN, CERT_SECRET: 'cert-de-teste', RESEND_API_KEY: 're_teste', ADMIN_PREVIEW_EMAIL: 'admin@exemplo.test',
  } as unknown as Env
  await aplicarMigracoes(env)
  globalThis.fetch = (async (entrada: unknown, init?: RequestInit) => {
    const url = String(entrada)
    if (url.startsWith('https://api.resend.com')) {
      corpoResend = JSON.parse(String(init?.body))
      return new Response('{"id":"x"}', { status: 200 })
    }
    if (cadastro === 'fora') throw new Error('fonte fora do ar')
    return Response.json({})
  }) as typeof fetch
  inserir(57, '2027-02-15T03:00:00.000Z')
  inserir(57, '2027-02-16T03:00:00.000Z', { trocar: true })
})
after(() => { globalThis.fetch = fetchOriginal })

test('definirEdicao dá o id, o prefixo e o título da legislatura pedida', () => {
  const d = definirEdicao('legislatura', 58)
  assert.equal(d.id, 'leg58')
  assert.equal(d.prefixo, 'L58')
  assert.equal(d.titulo, '58ª Legislatura (2027–2031)')
  assert.deepEqual(d.periodo, { inicio: '2027-02-01', fim: '2030-11-30' })
  assert.match(d.subtitulo, /registros de 1º de fevereiro de 2027 a 30 de novembro de 2030/)
  assert.equal(d.recorte, 'da 58ª Legislatura')
  // A 57ª continua igual.
  assert.equal(definirEdicao('legislatura', 57).titulo, '57ª Legislatura (2023–2027)')
  assert.throws(() => definirEdicao('legislatura', 56), EdicaoInvalida)
})

test('edição anual da 58ª: 2027 de fevereiro a novembro, quatro anos, sem 2031', () => {
  const d = definirEdicao('ano', 58, 2027)
  assert.equal(d.id, 'leg58-2027')
  assert.deepEqual(d.periodo, { inicio: '2027-02-01', fim: '2027-11-30' })
  assert.equal(d.subtitulo, '1ª Sessão Legislativa da 58ª Legislatura')
  assert.deepEqual(definirEdicao('ano', 58, 2028).periodo, { inicio: '2028-01-01', fim: '2028-11-30' })
  assert.equal(definirEdicao('ano', 58, 2030).prefixo, 'A30')
  assert.throws(() => definirEdicao('ano', 58, 2031), EdicaoInvalida)
  assert.throws(() => definirEdicao('ano', 58, 2026), EdicaoInvalida)
  assert.throws(() => definirEdicao('ano', 57, 2027), EdicaoInvalida)
})

test('edições possíveis: as da corrente e as da anterior ainda não divulgadas', async () => {
  const ids = (await edicoesPossiveis(env)).map((d) => d.id)
  assert.deepEqual(ids, [
    'leg57', 'leg57-2023', 'leg57-2024', 'leg57-2025', 'leg57-2026',
    'leg58', 'leg58-2027', 'leg58-2028', 'leg58-2029', 'leg58-2030',
  ])
  const antes = await edicoesPossiveis({ ...env, RELOGIO_SIMULADO: '2026-12-22T09:00:00-03:00' } as Env)
  assert.deepEqual(antes.map((d) => d.id), ['leg57', 'leg57-2023', 'leg57-2024', 'leg57-2025', 'leg57-2026'])
  await assert.rejects(criarEdicao({ ...env, RELOGIO_SIMULADO: '2026-12-22T09:00:00-03:00' } as Env, 'leg58'), /ainda não começou/)
})

test('com o relógio depois da virada, o prêmio da 57ª apura sobre snapshot da 57ª', async () => {
  assert.equal((await listSnapshots(env)).length, 0, 'sem legislatura, a lista é da corrente (58), que ainda não tem ranking')
  assert.equal((await listSnapshots(env, 57)).length, 2)
  const p = await apurarPremiacao(env, 57)
  assert.equal(p.edicao, 'leg57')
  assert.equal(p.legislatura, 57)
  assert.equal(p.snapshot, '2027-02-16T03:00:00.000Z')
  assert.equal(p.categorias.length, 39)
})

test('a apuração final para em apurada, usa o snapshot informado e usa a data de Brasília', async () => {
  await assert.rejects(apurarEdicaoFinal(env, 58, '2027-02-18T03:00:00.000Z'), /ainda não terminou/)
  await assert.rejects(apurarEdicaoFinal(env, 57, '2020-01-01T00:00:00.000Z'), /não existe na 57ª/)
  assert.equal((await obterEdicao(env, 'leg57'))?.edicao.status, 'rascunho', 'a falha não deixa a edição travada em apurando')
  const r = await apurarEdicaoFinal(env, 57, '2027-02-15T03:00:00.000Z')
  assert.equal(r.resultado, 'apurada')
  const e = (await obterEdicao(env, 'leg57'))!
  assert.equal(e.edicao.status, 'apurada')
  assert.equal(e.edicao.fonte, 'snapshot:2027-02-15T03:00:00.000Z')
  assert.equal(e.edicao.periodoEmCurso, false)
  assert.ok(e.edicao.apuradoEm!.startsWith('2027-02-20'))
})

test('rotas públicas: corrente sem nota dá 200 com estado claro; 57 responde com dados; inválidas dão 404', async () => {
  const corrente = await pedir('/api/premiacao')
  assert.equal(corrente.status, 200)
  const j = await corrente.json() as Record<string, unknown>
  assert.equal(j.legislatura, 58)
  assert.equal(j.divulgado, false)
  assert.equal(j.motivo, 'sem_nota')
  assert.equal(j.notaAPartirDe, '2027-08-01')
  assert.equal(j.concorrentesAPartirDe, '2029-02-01')

  const leg57 = await pedir('/api/premiacao?legislatura=57')
  assert.equal(leg57.status, 200)
  const p = await leg57.json() as Premiacao & { divulgado: boolean }
  assert.equal(p.legislatura, 57)
  assert.equal(p.divulgado, false)
  assert.equal(p.categorias.length, 39)
  assert.ok(!('vencedor' in p.categorias[0]), 'sem divulgação, nada de vencedor')

  for (const q of ['56', '59', 'abc', '57.5', '0']) {
    assert.equal((await pedir(`/api/premiacao?legislatura=${q}`)).status, 404, q)
    assert.equal((await pedir(`/api/premiacao/meta?legislatura=${q}`)).status, 404, q)
    assert.equal((await pedir(`/api/premiacao/edicoes?legislatura=${q}`)).status, 404, q)
  }
  const meta = await (await pedir('/api/premiacao/meta?legislatura=57')).json() as Record<string, unknown>
  assert.equal(meta.edicao, 'leg57')
  assert.equal(meta.minLinhasSnapshot, 100)
  assert.equal(((await (await pedir('/api/premiacao/meta')).json()) as Record<string, unknown>).minLinhasSnapshot, 81)
  assert.deepEqual(await (await pedir('/api/premiacao/edicoes?legislatura=57')).json(), { edicoes: [] })
})

test('rotas do admin leem a legislatura da edição, não o relógio', async () => {
  const s = await (await pedir('/api/premiacao/snapshots', {}, true)).json() as { legislatura: number; snapshots: { apto: boolean }[] }
  assert.equal(s.legislatura, 57, 'sem parâmetro, o prêmio em aberto (57)')
  assert.equal(s.snapshots.length, 2)
  const s58 = await (await pedir('/api/premiacao/snapshots?legislatura=58', {}, true)).json() as { snapshots: unknown[] }
  assert.equal(s58.snapshots.length, 0)
  const c = await pedir('/api/premiacao/congelar?computed_at=2027-02-15T03:00:00.000Z', { method: 'POST' }, true)
  assert.equal(c.status, 200)
  assert.equal(((await (await pedir('/api/premiacao/meta?legislatura=57')).json()) as { snapshot: string }).snapshot, '2027-02-15T03:00:00.000Z')
  assert.equal((await pedir('/api/premiacao/descongelar', { method: 'POST' }, true)).status, 200)
  const det = await pedir('/api/premiacao/admin/edicoes/leg57', {}, true)
  assert.equal(det.status, 200)
  assert.equal(((await det.json()) as { snapshots: unknown[] }).snapshots.length, 0, 'o painel não escolhe ranking guardado: a apuração recalcula até a data oficial')
})

test('as três rotas da minuta pedem a senha', async () => {
  for (const [metodo, rota] of [['GET', 'minuta'], ['GET', 'minuta/certificado'], ['POST', 'minuta/teste']]) {
    assert.equal((await pedir(`/api/premiacao/admin/edicoes/leg57/${rota}`, { method: metodo })).status, 401, rota)
    assert.equal((await pedir(`/api/premiacao/admin/edicoes/leg57/${rota}`, { method: metodo }, true)).status, 200, `${rota} com senha`)
  }
})

test('minuta recusada fora de apurada e e-mail de teste só para o admin', async () => {
  inserir(58, '2027-02-18T03:00:00.000Z', { meses: 30 })
  await criarEdicao(env, 'leg58')
  await assert.rejects(certificadosDeMinuta(env, 'leg58', undefined), /só existe para edição apurada/)
  await assert.rejects(enviarMinutaTeste(env, 'leg58'), /só existe para edição apurada/)

  await iniciarApuracao(env, 'leg58')
  for (let i = 0; i < 100 && (await obterEdicao(env, 'leg58'))?.edicao.status !== 'apurada'; i++) await new Promise((r) => setTimeout(r, 50))
  assert.equal((await obterEdicao(env, 'leg58'))?.edicao.status, 'apurada')

  corpoResend = null
  const r = await enviarMinutaTeste(env, 'leg58')
  assert.equal(r.ok, true)
  assert.deepEqual(corpoResend!.to, ['admin@exemplo.test'], 'destinatário único: o admin')
  const sem = { ...env, ADMIN_PREVIEW_EMAIL: undefined } as unknown as Env
  await assert.rejects(enviarMinutaTeste(sem, 'leg58'), /ADMIN_PREVIEW_EMAIL/)
})

test('cadastro fora do ar não derruba a tela da edição: e-mail não conferido', async () => {
  cadastro = 'fora'
  ;(env.SENADO_CACHE as unknown as KvMemoria).m.clear()
  try {
    const r = await pedir('/api/premiacao/admin/edicoes/leg58', {}, true)
    assert.equal(r.status, 200)
    const j = await r.json() as { prontidao: { cadastroConferido: boolean; vencedores: { emailConferido: boolean; origemEmail: string }[] } }
    assert.equal(j.prontidao.cadastroConferido, false)
    assert.ok(j.prontidao.vencedores.every((v) => !v.emailConferido && v.origemEmail === 'ausente'))
  } finally {
    cadastro = 'vazio'
    ;(env.SENADO_CACHE as unknown as KvMemoria).m.clear()
  }
})

test('a aprovação usa o e-mail guardado quando o cadastro não traz mais o senador', async () => {
  const e = (await obterEdicao(env, 'leg57'))!
  const guardados = Object.fromEntries(e.apuracao!.categorias.map((c) => [c.vencedor.senadorCod,
    { email: `${c.vencedor.senadorCod.toLowerCase()}@senado.exemplo.test`, tratamento: 'Senadora', lidoEm: '2027-02-10T12:00:00.000Z' }]))
  db.prepare(`UPDATE premiacao_edicoes SET emails_json = ? WHERE id = 'leg57'`).run(JSON.stringify(guardados))

  const antes = (await prontidaoDaEdicao(env, e.edicao, e.apuracao))!
  assert.ok(antes.vencedores.every((v) => v.origemEmail === 'guardado' && v.guardadoEm === '2027-02-10T12:00:00.000Z' && v.email))
  assert.equal(antes.semEmail.length, 0)

  // A apuração do fechamento veio do ranking final: depois da data oficial, não pode ser aprovada.
  await assert.rejects(aprovarEdicao(env, 'leg57'), /ranking guardado, sem o corte na data oficial \(2026-11-30\)/)
  assert.equal((await listarCertificados(env, 'leg57')).length, 0)
  // O admin apura de novo pelo painel (recálculo com o corte); aqui só a origem muda.
  db.prepare(`UPDATE premiacao_edicoes SET fonte = 'calculo:2027-02-20T12:00:00.000Z' WHERE id = 'leg57'`).run()
  await aprovarEdicao(env, 'leg57')
  const certs = await listarCertificados(env, 'leg57')
  assert.equal(certs.length, e.apuracao!.categorias.length)
  assert.ok(certs.every((c) => c.email && c.email === c.emailOficial))
  assert.ok(certs.every((c) => /^OS-L57-/.test(c.codigo)))
  assert.ok(certs.every((c) => c.emitidoEm === '2027-02-20' && c.dados.emitidoEm === '2027-02-20'))
  assert.ok(certs.every((c) => c.dados.senador.tratamento === 'Senadora'))
  const depois = (await prontidaoDaEdicao(env, (await obterEdicao(env, 'leg57'))!.edicao, e.apuracao))!
  assert.ok(depois.vencedores.every((v) => v.origemEmail === 'guardado'))
})

test('edição aprovada não é reapurada: a apuração final devolve a comparação', async () => {
  const antes = (await obterEdicao(env, 'leg57'))!.edicao
  const r = await apurarEdicaoFinal(env, 57, '2027-02-16T03:00:00.000Z')
  assert.equal(r.resultado, 'comparada')
  if (r.resultado !== 'comparada') return
  assert.ok(r.mudancas.some((m) => m.categoriaId === 'grande_premio' && m.atual?.senadorCod !== m.novo?.senadorCod))
  assert.ok(r.iguais > 0)
  const depois = (await obterEdicao(env, 'leg57'))!.edicao
  assert.equal(depois.status, 'aprovada')
  assert.equal(depois.apuracaoSha256, antes.apuracaoSha256)
})

test('a 58ª aprovada emite códigos OS-L58-', async () => {
  await aprovarEdicao(env, 'leg58')
  const certs = await listarCertificados(env, 'leg58')
  assert.ok(certs.length > 0 && certs.every((c) => /^OS-L58-[0-9A-Z]{4}-[0-9A-Z]{4}$/.test(c.codigo)))
})

test('código de minuta inexistente não verifica', async () => {
  for (const codigo of ['OS-L57-0000-0000', 'OS-L57-OOOO-OOOO']) {
    assert.equal((await pedir(`/api/premiacao/verificar/${codigo}`)).status, 404, codigo)
  }
})

test('planilha do resultado: só existe com a edição divulgada e traz o ranking do período, com as colunas do CSV do ranking', async () => {
  assert.equal((await obterEdicao(env, 'leg57'))!.edicao.status, 'aprovada')
  assert.equal((await pedir('/api/premiacao/edicoes/leg57/ranking.csv')).status, 404, 'aprovada e não divulgada: sem planilha')
  assert.equal((await pedir('/api/premiacao/edicoes/nao-existe/ranking.csv')).status, 404)

  await definirDivulgacao(env, 'leg57', true)
  const r = await pedir('/api/premiacao/edicoes/leg57/ranking.csv')
  assert.equal(r.status, 200)
  assert.match(r.headers.get('content-type') ?? '', /^text\/csv/)
  assert.match(r.headers.get('content-disposition') ?? '', /filename="premio-leg57\.csv"/)
  const bytes = new Uint8Array(await r.arrayBuffer())
  assert.deepEqual([...bytes.slice(0, 3)], [0xef, 0xbb, 0xbf], 'com BOM, como o CSV do ranking')
  const linhas = new TextDecoder('utf-8').decode(bytes).trimEnd().split('\r\n')
  assert.equal(linhas[0], COLUNAS.map((c) => c.chave).join(';'))
  const scores = (await obterScores(env, 'leg57'))!
  assert.equal(linhas.length - 1, scores.length, 'uma linha por senador do período')

  const e = (await obterEdicao(env, 'leg57'))!
  const grande = e.apuracao!.categorias.find((c) => c.id === 'grande_premio')!
  const iCodigo = COLUNAS.findIndex((c) => c.chave === 'codigo')
  const iData = COLUNAS.findIndex((c) => c.chave === 'data_ranking')
  const primeira = linhas[1].split(';')
  assert.equal(primeira[0], '1')
  assert.equal(primeira[iCodigo], grande.vencedor.senadorCod, 'a primeira linha é quem venceu o Grande Prêmio')
  assert.equal(primeira[iData], e.apuracao!.apuradoEm, 'a data é a da apuração, não a do ranking do site')

  // Tirar a divulgação tira a planilha.
  await definirDivulgacao(env, 'leg57', false)
  assert.equal((await pedir('/api/premiacao/edicoes/leg57/ranking.csv')).status, 404)
})
