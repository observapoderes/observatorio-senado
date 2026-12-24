/**
 * API por legislatura: `?legislatura=N`, envelope, arquivo permanente, corrente sem snapshot,
 * senador só de legislatura anterior e job da consulta pública com ranking vazio.
 *
 * Rodar: pnpm --filter worker test:api-legislatura   (tsx --test tests/api-legislatura.ts)
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import Database from 'better-sqlite3'
import { SqliteD1 } from '../src/runtime/node/d1-sqlite'
import { app } from '../src/index'
import { atualizarPainelConsulta } from '../src/services/consulta-publica'
import { colunasCsv, COLUNAS_CSV } from '../src/services/ranking-csv'
import type { Env } from '../src/types'

const ADMIN = 'segredo-de-teste-admin'
const H57 = '2027-01-24T03:00:00.000Z'
const H58 = '2027-03-07T03:00:00.000Z'

function ambiente(relogio: string) {
  const db = new Database(':memory:')
  db.exec(readFileSync(new URL('../src/db/schema.sql', import.meta.url), 'utf8'))
  const kv = new Map<string, string>()
  const env = {
    SENADO_DB: new SqliteD1(db),
    SENADO_CACHE: {
      get: async (k: string, tipo?: string) => (kv.has(k) ? (tipo === 'json' ? JSON.parse(kv.get(k)!) : kv.get(k)) : null),
      put: async (k: string, v: string) => void kv.set(k, v),
      delete: async (k: string) => void kv.delete(k),
      list: async () => ({ keys: [] }),
    },
    ENVIRONMENT: 'test', RELOGIO_SIMULADO: relogio, ADMIN_SECRET: ADMIN,
    ADM_BASE_URL: 'https://adm.test', LEGIS_BASE_URL: 'https://legis.test', CACHE_TTL: '21600',
  } as unknown as Env
  return { db, kv, env }
}

async function migrada(relogio: string) {
  const a = ambiente(relogio)
  assert.equal((await app.request('/admin/migrate', { method: 'POST', headers: { 'X-Admin-Secret': ADMIN } }, a.env)).status, 200)
  return a
}

function inserir(db: Database.Database, ts: string, leg: number, codigos: string[], publicaNota = 1) {
  const q = db.prepare(`INSERT INTO ranking_snapshots (computed_at, senador_cod, nome, partido, uf, ids_total, dim_produtividade, dim_efetividade, dim_participacao, dim_fiscalizacao, dim_ceap, dim_transparencia, meses_ativos, autorias_total, autorias_aprovadas, votacoes_presentes, votacoes_total, relatorias_total, discursos_total, ceap_total_ano, metodologia_versao, legislatura, publica_nota) VALUES (?, ?, ?, 'XX', 'SP', ?, 1, 1, 1, 1, 1, 1, 46, 0, 0, 0, 0, 0, 0, 0, 'v5.2', ?, ?)`)
  codigos.forEach((c, i) => q.run(ts, c, `Senador ${c}`, 80 - i, leg, publicaNota))
}

/** A fonte do Senado fora do ar: as listas viram 404 e nada espera por retry. */
async function semFonte<T>(fn: () => Promise<T>): Promise<T> {
  const original = globalThis.fetch
  globalThis.fetch = (async () => new Response('x', { status: 404 })) as typeof fetch
  try { return await fn() } finally { globalThis.fetch = original }
}

const get = async (env: Env, caminho: string) => {
  const r = await app.request(caminho, { headers: { 'cf-connecting-ip': '192.0.2.7' } }, env)
  const corpo = r.headers.get('content-type')?.includes('json') ? await r.json() as any : await r.text()
  return { status: r.status, corpo, cache: r.headers.get('cache-control') }
}

test('depois da virada: a corrente sem snapshot responde vazia, a anterior responde do snapshot', async () => {
  const { db, env } = await migrada('2027-02-08T09:00:00-03:00')
  inserir(db, H57, 57, ['1', '2', '3'])
  const nova = await get(env, '/api/ranking')
  assert.equal(nova.status, 200)
  assert.deepEqual([nova.corpo.data, nova.corpo.empty, nova.corpo.legislatura, nova.corpo.fase, nova.corpo.publicaNota, nova.corpo.arquivo], [[], true, 58, 'registros', false, null])
  const meta = await get(env, '/api/ranking/meta')
  assert.deepEqual([meta.corpo.computedAt, meta.corpo.legislatura, meta.corpo.premio.legislatura], [null, 58, 58])

  const velha = await get(env, '/api/ranking?legislatura=57')
  assert.equal(velha.corpo.total, 3)
  assert.equal(velha.corpo.computedAt, H57)
  assert.deepEqual([velha.corpo.legislatura, velha.corpo.fase, velha.corpo.publicaNota, velha.corpo.arquivo], [57, 'plena', true, { status: 'fechando', fechadaEm: null, rankingSha256: null, csvSha256: null }])
  assert.equal(velha.corpo.data[0].idsTotal, 80)
  assert.equal((await get(env, '/api/ranking/meta?legislatura=57')).corpo.premio.legislatura, 57)
})

test('legislatura inválida, futura ou sem dado: 404 com mensagem', async () => {
  const { db, env } = await migrada('2027-02-08T09:00:00-03:00')
  inserir(db, H57, 57, ['1'])
  for (const q of ['59', 'abc', '56', '-1', '57.5']) {
    for (const rota of ['/api/ranking', '/api/ranking/meta', '/api/ranking.csv', '/api/consulta-publica', '/api/senador/1']) {
      const r = await semFonte(() => get(env, `${rota}?legislatura=${q}`))
      assert.equal(r.status, 404, `${rota}?legislatura=${q}`)
      assert.match(r.corpo.error, /Legislatura|legislatura/)
    }
  }
})

test('sem parâmetro e com ?legislatura=<corrente> a resposta é a mesma (na 57ª de hoje)', async () => {
  const { db, env } = await migrada('2026-12-22T09:00:00-03:00')
  inserir(db, H57, 57, ['1', '2', '3'])
  for (const rota of ['/api/ranking', '/api/ranking/meta', '/api/ranking.csv']) {
    const a = await semFonte(() => get(env, rota))
    const b = await semFonte(() => get(env, `${rota}?legislatura=57`))
    assert.equal(a.status, 200)
    assert.deepEqual(b.corpo, a.corpo, rota)
  }
  const a = await semFonte(() => get(env, '/api/ranking'))
  assert.deepEqual([a.corpo.legislatura, a.corpo.fase, a.corpo.publicaNota, a.corpo.arquivo], [57, 'plena', true, null])
})

test('/api/legislatura lista as anteriores com status e fechamento previsto', async () => {
  const { db, env } = await migrada('2027-02-08T09:00:00-03:00')
  assert.deepEqual((await get(env, '/api/legislatura')).corpo.arquivadas, [])
  inserir(db, H57, 57, ['1'])
  const fechando = (await get(env, '/api/legislatura')).corpo.arquivadas
  assert.deepEqual(fechando, [{ numero: 57, inicio: '2023-02-01', fim: '2027-01-31', status: 'fechando', fechadaEm: null, snapshotFinal: null, rankingSha256: null, csvSha256: null, fechamentoPrevisto: '2027-02-15' }])
  db.prepare(`INSERT INTO legislaturas (numero, inicio, fim, status, snapshot_final, ranking_sha256, csv_sha256, fechado_em) VALUES (57, '2023-02-01', '2027-01-31', 'encerrada', ?, 'abc', 'csv1', '2027-02-17T01:30:00.000Z')`).run(H57)
  const enc = (await get(env, '/api/legislatura')).corpo.arquivadas
  assert.deepEqual([enc[0].status, enc[0].fechadaEm, enc[0].snapshotFinal, enc[0].rankingSha256, enc[0].csvSha256], ['encerrada', '2027-02-16', H57, 'abc', 'csv1'])
})

test('/api/legislatura: erro de banco que não é tabela ausente vira 500 sem cache', async () => {
  const { db, env } = await migrada('2027-02-08T09:00:00-03:00')
  db.exec('ALTER TABLE legislaturas RENAME COLUMN status TO situacao')
  const r = await get(env, '/api/legislatura')
  assert.equal(r.status, 500)
  assert.ok(!/public/.test(r.cache ?? ''))
})

test('legislatura encerrada lê do arquivo permanente, com o snapshot como reserva', async () => {
  const { db, env } = await migrada('2027-03-01T09:00:00-03:00')
  inserir(db, H57, 57, ['1', '2'])
  db.prepare(`INSERT INTO legislaturas (numero, inicio, fim, status, snapshot_final, ranking_sha256, csv_sha256, fechado_em) VALUES (57, '2023-02-01', '2027-01-31', 'encerrada', ?, 'h', 'c', '2027-02-16T15:00:00.000Z')`).run(H57)
  // Sem a chave no arquivo: cai no snapshot final do banco.
  const reserva = await get(env, '/api/ranking?legislatura=57')
  assert.equal(reserva.corpo.total, 2)
  assert.deepEqual(reserva.corpo.arquivo, { status: 'encerrada', fechadaEm: '2027-02-16', rankingSha256: 'h', csvSha256: 'c' })
  // Com a chave: o arquivo manda, mesmo que o banco diga outra coisa.
  const doc = { legislatura: 57, computedAt: '2027-02-16T03:00:00.000Z', metodologiaVersao: 'v5.2', scores: [{ senadorCod: '9', nome: 'Do Arquivo', partido: 'ZZ', uf: 'AC', bloco: '', idsTotal: 91, mesesAtivos: 48, dimProdutividade: 1, dimEfetividade: 1, dimParticipacao: 1, dimFiscalizacao: 1, dimCeap: 1, dimTransparencia: 1, emExercicio: false }] }
  const json = JSON.stringify(doc)
  const csv = '\uFEFFposicao;nome\r\n1;Do Arquivo\r\n'
  const painel = JSON.stringify({ atualizadoEm: 'x', periodo: { inicio: '2023-02-01', fim: '2027-01-31' }, projetos: [], senadores: [] })
  const grava = db.prepare(`INSERT INTO legislatura_arquivo (legislatura, chave, json, sha256, gravado_em) VALUES (57, ?, ?, ?, '2027-02-16')`)
  for (const [k, v] of [['ranking', json], ['csv', csv], ['consulta-publica', painel]]) grava.run(k, v, createHash('sha256').update(v).digest('hex'))
  const r = await get(env, '/api/ranking?legislatura=57')
  assert.deepEqual([r.corpo.total, r.corpo.data[0].nome, r.corpo.computedAt], [1, 'Do Arquivo', '2027-02-16T03:00:00.000Z'])
  const bruto = await app.request('/api/ranking.csv?legislatura=57', {}, env)
  assert.equal(Buffer.from(await bruto.arrayBuffer()).toString('utf8'), csv)
  assert.match(bruto.headers.get('content-disposition') ?? '', /ranking-ids-leg57\.csv/)
  const c = await get(env, '/api/consulta-publica?legislatura=57')
  assert.deepEqual([c.status, c.corpo.legislatura, c.corpo.arquivo.status], [200, 57, 'encerrada'])
  assert.equal((await get(env, '/api/senador/9?legislatura=57')).corpo.nome, 'Do Arquivo')
})

test('senador só de legislatura anterior: 404 com a dica sem parâmetro, 200 com ?legislatura=', async () => {
  const { db, env } = await migrada('2027-02-08T09:00:00-03:00')
  inserir(db, H57, 57, ['1', '2'])
  inserir(db, H58, 58, ['2'], 0)
  await semFonte(async () => {
    const sem = await get(env, '/api/senador/1')
    assert.equal(sem.status, 404)
    assert.deepEqual(sem.corpo.legislaturas, [57])
    assert.equal((await get(env, '/api/senador/999')).corpo.legislaturas, undefined)
    const com = await get(env, '/api/senador/1?legislatura=57')
    assert.equal(com.status, 200)
    assert.deepEqual([com.corpo.legislatura, com.corpo.fase, com.corpo.arquivo.status, com.corpo.idsTotal], [57, 'plena', 'fechando', 80])
    assert.equal((await get(env, '/api/senador/999?legislatura=57')).status, 404)
    // Quem está nas duas aparece na corrente, sem nota.
    const nova = await get(env, '/api/senador/2')
    assert.deepEqual([nova.status, nova.corpo.legislatura, nova.corpo.fase, nova.corpo.idsTotal, nova.corpo.posicao], [200, 58, 'registros', null, null])
  })
})

test('job da consulta pública com ranking vazio na corrente grava painel vazio e não aborta', async () => {
  const { db, kv, env } = await migrada('2027-02-08T09:00:00-03:00')
  inserir(db, H57, 57, ['1'])
  const painel = await atualizarPainelConsulta(env, 0)
  assert.deepEqual([painel.projetos.length, painel.senadores.length, painel.cobertura.votacoesNominais], [0, 0, 0])
  assert.ok(kv.has('consulta-publica:v1:L58'))
  const r = await get(env, '/api/consulta-publica')
  assert.deepEqual([r.status, r.corpo.legislatura, r.corpo.fase, r.corpo.arquivo], [200, 58, 'registros', null])
})

test('job da consulta pública com a legislatura nova coletada e nenhum texto votado grava painel vazio', async () => {
  const { db, kv, env } = await migrada('2027-02-08T09:00:00-03:00')
  inserir(db, H57, 57, ['1'])
  inserir(db, H58, 58, ['2'], 0)
  const original = globalThis.fetch
  globalThis.fetch = (async () => new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } })) as typeof fetch
  try {
    const painel = await atualizarPainelConsulta(env, 0)
    assert.equal(painel.projetos.length, 0)
    assert.ok(kv.has('consulta-publica:v1:L58'))
    assert.equal((await get(env, '/api/consulta-publica')).status, 200)
    // Painel com projetos e fonte que passa a devolver lista vazia: falha, mantém o anterior.
    const cheio = { ...painel, projetos: [{ codigo: 1 }] }
    kv.set('consulta-publica:v1:L58', JSON.stringify(cheio))
    await assert.rejects(() => atualizarPainelConsulta(env, 0), /painel anterior mantido/)
  } finally { globalThis.fetch = original }
})

test('/health: sem snapshot da legislatura nova só é atraso depois de 48 horas', async () => {
  const dentro = await migrada('2027-02-02T20:00:00-03:00')
  inserir(dentro.db, H57, 57, ['1'])
  assert.equal((await get(dentro.env, '/health')).corpo.atrasado, false)
  const fora = await migrada('2027-02-03T01:00:00-03:00')
  inserir(fora.db, H57, 57, ['1'])
  assert.equal((await get(fora.env, '/health')).corpo.atrasado, true)
})

test('descrições do CSV derivam da legislatura e da régua', () => {
  const texto = (d: Parameters<typeof colunasCsv>[0], chave: string) => colunasCsv(d).find((c) => c.chave === chave)!.descricao
  // A 57ª de hoje não muda o texto.
  assert.deepEqual(colunasCsv({ legislatura: 57, fase: 'plena', mesesMinPosicao: 24 }), COLUNAS_CSV)
  assert.equal(texto({ legislatura: 58, fase: 'registros', mesesMinPosicao: null }, 'meses_exercicio'), 'Meses de exercício na 58ª Legislatura.')
  assert.equal(texto({ legislatura: 58, fase: 'registros', mesesMinPosicao: null }, 'posicao'), 'Posição entre os senadores; vazia nos primeiros 6 meses da 58ª Legislatura, enquanto não há nota.')
  assert.equal(texto({ legislatura: 58, fase: 'registros', mesesMinPosicao: null }, 'ids'), 'Nota do IDS, de 0 a 100; vazia nos primeiros 6 meses da 58ª Legislatura.')
  assert.equal(texto({ legislatura: 58, fase: 'parcial', mesesMinPosicao: 6 }, 'posicao'), 'Posição entre os senadores com ao menos 6 meses de exercício na 58ª Legislatura; vazio para os demais.')
})
