/**
 * Régua por fase da legislatura (W4), migração na subida e retorno das chaves de cache da 57ª.
 *
 * Rodar: pnpm --filter worker test:regua-fases   (tsx --test tests/regua-fases.ts)
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import Database from 'better-sqlite3'
import { SqliteD1 } from '../src/runtime/node/d1-sqlite'
import { app } from '../src/index'
import type { Env, RawDimensions } from '../src/types'
import { computeRanking, getRankingSnapshot, persistRanking } from '../src/services/ranking'
import { anotarScores, mesesMinPosicaoDe } from '../src/services/posicao'
import { aplicarMigracoes, migrarNaSubida } from '../src/services/migracoes'
import { chaveAntiga, chavesDoCache, lerCacheComRetorno } from '../src/services/cache-legislatura'
import { chaveRaw } from '../src/services/proposicoes'
import { computeStatus } from '../src/services/legis'
import { MESES_MIN_PREMIO } from '../src/services/legis'
import { MESES_MIN_VITORIA, MIN_LINHAS_SNAPSHOT, pisoLinhasSnapshot } from '../src/services/premiacao'
import { MESES_PREMIO, MESES_REGUA_NOTA, legislatura, validarRelogio } from '../src/services/legislatura'

const ADMIN = 'segredo-de-teste-admin'

function memKV() {
  const m = new Map<string, unknown>()
  return {
    m,
    get: async (k: string) => (m.has(k) ? m.get(k) : null),
    put: async (k: string, v: string) => void m.set(k, JSON.parse(v)),
    delete: async (k: string) => void m.delete(k),
    list: async () => ({ keys: [] }),
  }
}

function ambiente(relogio?: string) {
  const db = new Database(':memory:')
  db.exec(readFileSync(new URL('../src/db/schema.sql', import.meta.url), 'utf8'))
  const kv = memKV()
  const env = {
    SENADO_DB: new SqliteD1(db), SENADO_CACHE: kv, ENVIRONMENT: 'test', RELOGIO_SIMULADO: relogio, ADMIN_SECRET: ADMIN,
    ADM_BASE_URL: 'https://adm.test', LEGIS_BASE_URL: 'https://legis.test', CACHE_TTL: '21600',
  } as unknown as Env
  return { db, kv, env }
}

const ident = (cod: string, nome: string) => ({ CodigoParlamentar: cod, NomeParlamentar: nome, SiglaPartidoParlamentar: 'XX', UfParlamentar: 'SP' })
const mandato58 = (inicio: string) => ({
  DescricaoParticipacao: 'Titular',
  PrimeiraLegislaturaDoMandato: { NumeroLegislatura: '58' },
  Exercicios: { Exercicio: [{ DataInicio: inicio }] },
})
/** Senadores 1..n; os de `tardios` tomam posse em `inicioTardio`, os demais no começo da 58ª. */
function listaDaCorrente(n: number, tardios: number[] = [], inicioTardio = '2027-12-01') {
  const parlamentares = Array.from({ length: n }, (_, i) => ({
    IdentificacaoParlamentar: ident(String(i + 1), `Senador ${String(i + 1).padStart(2, '0')}`),
    Mandato: mandato58(tardios.includes(i + 1) ? inicioTardio : '2027-02-01'),
  }))
  return { ListaParlamentarEmExercicio: { Parlamentares: { Parlamentar: parlamentares } } }
}

/** Dimensões brutas variadas, para nenhuma distribuição ficar degenerada. */
function raw(i: number): RawDimensions {
  return {
    tramitacao: {
      normativas: (i % 3) + 1,
      porEtapa: { sem_avanco: 1, instrucao: 0, aprovado_senado: 0, camara: 0, sancao: 0, norma: 0 },
      pontosPonderados: i, pesoTotal: 10, pesoQuadradoTotal: 20,
      proporcao: ((i * 7) % 10) / 10, amostraEfetiva: 5, evidenciasSemData: 0, dataCorte: '2027-01-01',
    },
    autoriasTotal: i, autoriasAprovadas: i % 2,
    produtividadePonderada: i * 2 + 1, efetividadePonderada: i, efetividadeBase: 10,
    votacoesPresentes: 50 + i * 3, votacoesTotal: 100,
    votacoesComissaoPresentes: 10 + i, votacoesComissaoTotal: 40,
    relatoriasTotal: i % 4, discursosTotal: i * 5, apartesTotal: i,
    cargosLideranca: 0, cargosTitulos: [], ceapTotalAno: 0,
  }
}

/** Despesas de cota variadas para os senadores 1 a 8 (a guarda do ADM recusa ano sem nenhuma). */
const despesas = Array.from({ length: 8 }, (_, i) => ({
  codSenador: String(i + 1), valorReembolsado: 1000 + i * 700, mes: 5, tipoDespesa: i % 2 ? 'Divulgação' : 'Passagens',
}))

async function comFonte<T>(lista: unknown, fn: () => Promise<T>, adm: unknown[] = despesas): Promise<T> {
  const original = globalThis.fetch
  globalThis.fetch = (async (url: string) => {
    const u = String(url)
    if (u.includes('lista/legislatura/')) return Response.json({ ListaParlamentarLegislatura: { Parlamentares: { Parlamentar: [] } } })
    if (u.includes('lista/atual')) return Response.json(lista)
    if (u.includes('adm.test')) return Response.json(adm)
    return Response.json({})
  }) as typeof fetch
  try {
    return await fn()
  } finally {
    globalThis.fetch = original
  }
}

async function preparar(relogio: string, n: number, tardios: number[] = [], inicioTardio?: string) {
  const a = ambiente(relogio)
  await aplicarMigracoes(a.env)
  for (let i = 1; i <= n; i++) a.kv.m.set(chaveRaw(String(i), legislatura(58)), raw(i))
  const lista = listaDaCorrente(n, tardios, inicioTardio)
  return { ...a, lista }
}

test('fase de registros (01/03/2027): só contagens, sem nota nem dimensão nem posição, gravado com publica_nota = 0', async () => {
  const { db, env, lista } = await preparar('2027-03-01T10:00:00-03:00', 8)
  const scores = await comFonte(lista, () => computeRanking(env))
  assert.equal(scores.length, 8)
  for (const s of scores) {
    assert.equal(s.idsTotal, null)
    assert.equal(s.dimProdutividade, null)
    assert.equal(s.dimTransparencia, null)
    assert.equal(s.elegivelPremio, false)
    assert.equal(s.idsTotalBruto, undefined)
  }
  assert.ok(scores.some((s) => s.autoriasTotal > 0), 'as contagens continuam')
  await persistRanking(env, scores)
  const linhas = db.prepare('SELECT DISTINCT legislatura, publica_nota, ids_total, dim_ceap FROM ranking_snapshots').all()
  assert.deepEqual(linhas, [{ legislatura: 58, publica_nota: 0, ids_total: 0, dim_ceap: 0 }])
  const lido = await getRankingSnapshot(env)
  assert.equal(lido?.scores.length, 8)
  assert.ok(lido!.scores.every((s) => s.idsTotal === null && s.dimCeap === null && s.idsTotalBruto === undefined))
  assert.equal(mesesMinPosicaoDe(env), null)
  assert.ok(anotarScores(lido!.scores, new Map(), mesesMinPosicaoDe(env)).every((s) => s.posicao === null && !s.concorrePremio))
  // A rota devolve a mesma coisa.
  const r = await app.request('/api/ranking', {}, env)
  const j = await r.json() as { data: Array<Record<string, unknown>>; concorrentes: number }
  assert.equal(r.status, 200)
  assert.equal(j.data.length, 8)
  assert.equal(j.concorrentes, 0)
  assert.deepEqual(
    [j.data[0].idsTotal, j.data[0].dimCeap, j.data[0].posicao, j.data[0].concorrePremio],
    [null, null, null, false],
  )
})

test('fase de registros sem nenhuma despesa de cota publicada ainda: calcula as contagens, sem tratar como falha da fonte', async () => {
  const { env, lista } = await preparar('2027-02-08T09:00:00-03:00', 5)
  const scores = await comFonte(lista, () => computeRanking(env), [])
  assert.equal(scores.length, 5)
  assert.ok(scores.every((s) => s.idsTotal === null && s.ceapTotalAno === 0))
  // Com nota em jogo a mesma falta continua sendo erro.
  const parcial = await preparar('2027-09-01T10:00:00-03:00', 5)
  await assert.rejects(() => comFonte(parcial.lista, () => computeRanking(parcial.env), []), /nenhuma despesa/)
})

test('fase parcial (01/09/2027): nota com referência de 6 meses e posição entre quem a cumpre', async () => {
  const { env, lista } = await preparar('2027-09-01T10:00:00-03:00', 8, [8], '2027-08-01')
  assert.equal(mesesMinPosicaoDe(env), 6)
  const scores = await comFonte(lista, () => computeRanking(env))
  assert.ok(scores.every((s) => s.idsTotal !== null))
  const anotados = anotarScores(scores, new Map(), mesesMinPosicaoDe(env))
  const tardio = anotados.find((s) => s.senadorCod === '8')!
  assert.equal(tardio.elegivelPremio, false, 'um mês de exercício fica fora da referência de 6')
  assert.equal(tardio.posicao, null)
  assert.ok(tardio.idsTotal !== null, 'mas recebe nota')
  assert.deepEqual(anotados.filter((s) => s.posicao !== null).map((s) => s.posicao).sort(), [1, 2, 3, 4, 5, 6, 7])
  assert.ok(anotados.every((s) => !s.concorrePremio), 'prêmio continua exigindo 24 meses')
})

test('fase plena em 01/03/2028: posição pela régua de 12 meses', async () => {
  const { env, lista } = await preparar('2028-03-01T10:00:00-03:00', 8, [8], '2027-12-01')
  assert.equal(mesesMinPosicaoDe(env), MESES_REGUA_NOTA)
  const anotados = anotarScores(await comFonte(lista, () => computeRanking(env)), new Map(), mesesMinPosicaoDe(env))
  assert.equal(anotados.filter((s) => s.posicao !== null).length, 7)
  assert.equal(anotados.find((s) => s.senadorCod === '8')!.posicao, null)
  assert.ok(anotados.every((s) => !s.concorrePremio))
})

test('01/03/2029: posição pelos 24 meses do prêmio, e quem tem 12 a 23 meses fica sem posição', async () => {
  const { env, lista } = await preparar('2029-03-01T10:00:00-03:00', 8, [8], '2027-12-01')
  assert.equal(mesesMinPosicaoDe(env), MESES_PREMIO)
  const anotados = anotarScores(await comFonte(lista, () => computeRanking(env)), new Map(), mesesMinPosicaoDe(env))
  const tardio = anotados.find((s) => s.senadorCod === '8')!
  assert.ok(tardio.idsTotal !== null && tardio.posicao === null && !tardio.concorrePremio, '15 meses: nota, sem posição')
  assert.deepEqual(anotados.filter((s) => s.posicao !== null).map((s) => s.posicao).sort(), [1, 2, 3, 4, 5, 6, 7])
  assert.ok(anotados.filter((s) => s.posicao !== null).every((s) => s.concorrePremio))
})

test('referência vazia nunca vira nota zero publicada: o cálculo falha com erro claro', async () => {
  // Setembro de 2027 publica nota, mas todos tomaram posse em agosto: ninguém tem 6 meses.
  const { env, lista } = await preparar('2027-09-01T10:00:00-03:00', 6, [1, 2, 3, 4, 5, 6], '2027-08-15')
  await assert.rejects(() => comFonte(lista, () => computeRanking(env)), /nenhum senador com 6 meses de exercício/)
})

test('persistRanking recusa legislatura trocada e nota publicada sem nota', async () => {
  const { env, lista } = await preparar('2027-03-01T10:00:00-03:00', 4)
  const scores = await comFonte(lista, () => computeRanking(env))
  await assert.rejects(() => persistRanking(env, scores, { legislatura: 57 }), /58ª legislatura não pode ser gravado como da 57ª/)
  await assert.rejects(() => persistRanking(env, scores, { publicaNota: true }), /sem nota não pode ser gravado como publicado/)
})

test('constantes: prêmio e régua da nota têm uma fonte só', () => {
  assert.equal(MESES_MIN_VITORIA, MESES_PREMIO)
  assert.equal(MESES_MIN_PREMIO, MESES_REGUA_NOTA)
})

test('titular pleno: 30 meses, ou todos menos um quando a legislatura é mais curta', () => {
  assert.equal(computeStatus('Titular', 30), 'titular_pleno', 'sem a idade da legislatura, vale 30')
  assert.equal(computeStatus('Titular', 29), 'titular_voltou')
  assert.equal(computeStatus('Titular', 30, 46), 'titular_pleno', 'a 57ª hoje, mês 46: como sempre')
  assert.equal(computeStatus('Titular', 29, 46), 'titular_voltou')
  assert.equal(computeStatus('Titular', 7, 8), 'titular_pleno', 'sétimo mês da 58ª: quem esteve desde o começo')
  assert.equal(computeStatus('Titular', 5, 8), 'recente')
  assert.equal(computeStatus('Suplente', 12, 20), 'suplente_efetivo')
})

test('piso de linhas por legislatura', () => {
  assert.equal(pisoLinhasSnapshot(57), MIN_LINHAS_SNAPSHOT, 'a 57ª: como hoje')
  assert.equal(pisoLinhasSnapshot(58), 81)
  assert.equal(pisoLinhasSnapshot(58, { linhasAnteriores: 95 }), 95, 'nunca menos que o snapshot anterior')
  assert.equal(pisoLinhasSnapshot(58, { publicaNota: false }), 1, 'registro de começo de legislatura vale com qualquer tamanho')
})

test('relógio simulado inválido derruba a subida fora de produção', () => {
  assert.throws(() => validarRelogio({ ENVIRONMENT: 'test', RELOGIO_SIMULADO: '2027-02-30' }), /RELOGIO_SIMULADO inválido/)
  assert.throws(() => validarRelogio({ ENVIRONMENT: 'test', RELOGIO_SIMULADO: '2027-02-08T09:00:00' }), /com fuso/)
  assert.doesNotThrow(() => validarRelogio({ ENVIRONMENT: 'test', RELOGIO_SIMULADO: '2027-02-08T09:00:00-03:00' }))
  assert.doesNotThrow(() => validarRelogio({ ENVIRONMENT: 'production', RELOGIO_SIMULADO: 'lixo' }), 'em produção é ignorado')
  assert.doesNotThrow(() => validarRelogio({ ENVIRONMENT: 'test' }))
})

test('/health mostra a legislatura e o relógio simulado (só fora de produção)', async () => {
  const { env } = ambiente('2027-03-01T10:00:00-03:00')
  await aplicarMigracoes(env)
  const j = await (await app.request('/health', {}, env)).json() as { legislatura: number; relogio_simulado: string | null }
  assert.equal(j.legislatura, 58)
  assert.equal(j.relogio_simulado, '2027-03-01T10:00:00-03:00')
  const prod = { ...env, ENVIRONMENT: 'production' } as Env
  const p = await (await app.request('/health', {}, prod)).json() as { relogio_simulado: string | null }
  assert.equal(p.relogio_simulado, null)
})

test('código novo, banco antigo: sem as colunas a rota falha, a migração da subida conserta e é idempotente', async () => {
  const { db, env } = ambiente()
  // Banco de antes da virada: sem legislatura nem publica_nota e sem as tabelas novas.
  db.exec('DROP INDEX IF EXISTS idx_ranking_leg_computed; ALTER TABLE ranking_snapshots DROP COLUMN legislatura; ALTER TABLE ranking_snapshots DROP COLUMN publica_nota')
  db.prepare(`INSERT INTO ranking_snapshots (computed_at, senador_cod, nome, ids_total, dim_produtividade, dim_efetividade, dim_participacao, dim_fiscalizacao, dim_ceap, dim_transparencia) VALUES ('2026-12-20T03:00:00.000Z', '1', 'A', 50, 0, 0, 0, 0, 0, 0)`).run()
  assert.equal((await app.request('/api/ranking/meta', {}, env)).status, 500, 'sem migrar, o código novo não atende')

  await migrarNaSubida(env)
  const meta = await app.request('/api/ranking/meta', {}, env)
  assert.equal(meta.status, 200)
  assert.equal(((await meta.json()) as { computedAt: string }).computedAt, '2026-12-20T03:00:00.000Z')
  assert.deepEqual(db.prepare('SELECT legislatura, publica_nota FROM ranking_snapshots').all(), [{ legislatura: 57, publica_nota: 1 }])

  const segunda = await aplicarMigracoes(env)
  assert.ok(segunda.every((r) => r.ok), 'rodar de novo não falha')
  await migrarNaSubida(env)
})

test('chaves da 57ª: a nova cai na antiga (só leitura); outras legislaturas não leem nada antigo', async () => {
  assert.equal(chaveAntiga('raw:v5.2:123:L57'), 'raw:v5.2:123')
  assert.equal(chaveAntiga('processos:v5:autor:123:L57'), 'processos:v5:autor:123')
  assert.equal(chaveAntiga('legis:senadores:lista:L57'), 'legis:senadores:lista:leg57')
  assert.equal(chaveAntiga('legis:123:votacoes:L57'), 'legis:123:votacoes:leg57')
  assert.equal(chaveAntiga('raw:v5.2:123:L58'), null)
  assert.deepEqual(chavesDoCache('legis:123:relatorias:L57'), ['legis:123:relatorias:L57', 'legis:123:relatorias:leg57'])

  const { env, kv } = ambiente()
  kv.m.set('raw:v5.2:123', { a: 1 })
  kv.m.set('raw:v5.2:124:L58', { b: 2 })
  assert.deepEqual(await lerCacheComRetorno(env, 'raw:v5.2:123:L57', 3600), { a: 1 })
  assert.equal(kv.m.has('raw:v5.2:123:L57'), false, 'a antiga só é lida: não se regrava na chave nova com o TTL cheio')
  assert.equal(await lerCacheComRetorno(env, 'raw:v5.2:999:L57', 3600), null)
  kv.m.set('raw:v5.2:124', { velho: true })
  assert.equal(await lerCacheComRetorno(env, 'raw:v5.2:124:L58', 3600), kv.m.get('raw:v5.2:124:L58'), 'a nova vale e a antiga é ignorada')
})

test('ranking da 57ª em cache antigo: lê a chave sem sufixo, sem recoletar nada', async () => {
  const { env, kv } = ambiente('2026-12-22T10:00:00-03:00')
  await aplicarMigracoes(env)
  const atual57 = { ListaParlamentarEmExercicio: { Parlamentares: { Parlamentar: Array.from({ length: 6 }, (_, i) => ({
    IdentificacaoParlamentar: ident(String(i + 1), `Senador ${i + 1}`),
    Mandato: { DescricaoParticipacao: 'Titular', PrimeiraLegislaturaDoMandato: { NumeroLegislatura: '57' }, Exercicios: { Exercicio: [{ DataInicio: '2023-02-01' }] } },
  })) } } }
  for (let i = 1; i <= 6; i++) kv.m.set(`raw:v5.2:${i}`, raw(i))
  const original = globalThis.fetch
  const pedidosProcessos: string[] = []
  globalThis.fetch = (async (url: string) => {
    const u = String(url)
    if (u.includes('/processo') || u.includes('votacao') || u.includes('relatoria')) pedidosProcessos.push(u)
    if (u.includes('lista/legislatura/')) return Response.json({ ListaParlamentarLegislatura: { Parlamentares: { Parlamentar: [] } } })
    if (u.includes('lista/atual')) return Response.json(atual57)
    if (u.includes('adm.test')) return Response.json(despesas)
    return Response.json({})
  }) as typeof fetch
  try {
    const scores = await computeRanking(env)
    assert.equal(scores.length, 6)
    assert.ok(scores.every((s) => s.idsTotal !== null), 'mês 47 da 57ª publica nota')
    assert.deepEqual(pedidosProcessos, [], 'nada foi recoletado da fonte')
    assert.equal(kv.m.has(chaveRaw('1', legislatura(57))), false, 'a chave nova não é gravada pelo retorno')
  } finally {
    globalThis.fetch = original
  }
})
