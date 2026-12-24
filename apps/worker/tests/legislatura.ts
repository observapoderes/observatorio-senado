/**
 * Legislaturas: datas, fases, relógio de Brasília e relógio simulado.
 *
 * Rodar: pnpm --filter worker test:legislatura   (tsx --test tests/legislatura.ts)
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import Database from 'better-sqlite3'
import { SqliteD1 } from '../src/runtime/node/d1-sqlite'
import { app } from '../src/index'
import { getRankingSnapshot, listSnapshots, persistRanking, podarRankings } from '../src/services/ranking'
import type { Env, IdsScore } from '../src/types'
import { getSenadorList } from '../src/services/legis'
import { concorreAoPremio } from '../src/services/premiacao'
import { anotarScores } from '../src/services/posicao'
import {
  agora, anosDaColeta, dataOficialDoPremio, eleitoEm, hojeBrasilia, idEdicao, legislatura, legislaturaCorrente, legislaturaEm,
  mesesDaColeta, mesesDecorridos, mesesDoAno, notaAPartirDe, prefixoCertificado, reguaVigente,
} from '../src/services/legislatura'

const teste = (relogio?: string) => ({ ENVIRONMENT: 'test', RELOGIO_SIMULADO: relogio })

test('datas da 57ª, 58ª e 59ª', () => {
  assert.deepEqual([legislatura(57).inicio, legislatura(57).fim], ['2023-02-01', '2027-01-31'])
  assert.deepEqual([legislatura(58).inicio, legislatura(58).fim], ['2027-02-01', '2031-01-31'])
  assert.deepEqual([legislatura(59).inicio, legislatura(59).fim], ['2031-02-01', '2035-01-31'])
  assert.deepEqual(legislatura(58).anos, [2027, 2028, 2029, 2030, 2031])
  assert.equal(legislatura(58).rotulo, '58ª Legislatura')
})

test('virada de 31/01/2027 23:59 para 01/02/2027 00:00 em Brasília', () => {
  assert.equal(legislaturaCorrente(teste('2027-01-31T23:59:00-03:00')).numero, 57)
  assert.equal(legislaturaCorrente(teste('2027-02-01T00:00:00-03:00')).numero, 58)
  // 21h de Brasília em 31/01 já é 1º de fevereiro em UTC: não pode virar.
  assert.equal(hojeBrasilia(teste('2027-01-31T21:30:00-03:00')), '2027-01-31')
  assert.equal(legislaturaCorrente(teste('2027-02-01T02:59:00Z')).numero, 57)
  assert.equal(legislaturaCorrente(teste('2027-02-01T03:00:00Z')).numero, 58)
})

test('virada de 2031 e legislaturas vizinhas', () => {
  assert.equal(legislaturaEm('2031-01-31'), 58)
  assert.equal(legislaturaEm('2031-02-01'), 59)
  assert.equal(legislaturaEm('2023-01-31'), 56)
  assert.equal(legislaturaEm('2023-02-01'), 57)
  assert.equal(legislaturaEm('2026-12-22'), 57)
})

test('fases da legislatura nova', () => {
  const l = legislatura(58)
  const r = (d: string) => reguaVigente(l, d)
  assert.equal(mesesDecorridos(l, '2027-02-01'), 0)
  assert.deepEqual(r('2027-02-01'), { fase: 'registros', publicaNota: false, mesesMinReferencia: null, mesesMinPosicao: null })
  assert.equal(r('2027-07-31').fase, 'registros')
  assert.deepEqual(r('2027-08-01'), { fase: 'parcial', publicaNota: true, mesesMinReferencia: 6, mesesMinPosicao: 6 })
  assert.equal(r('2028-01-31').fase, 'parcial')
  assert.deepEqual(r('2028-02-01'), { fase: 'plena', publicaNota: true, mesesMinReferencia: 12, mesesMinPosicao: 12 })
  assert.equal(r('2029-01-31').mesesMinPosicao, 12)
  assert.deepEqual(r('2029-02-01'), { fase: 'plena', publicaNota: true, mesesMinReferencia: 12, mesesMinPosicao: 24 })
  assert.equal(notaAPartirDe(l), '2027-08-01')
})

test('a 57ª hoje está no mês 46: regra atual', () => {
  const l = legislatura(57)
  assert.equal(mesesDecorridos(l, '2026-12-22'), 46)
  assert.deepEqual(reguaVigente(l, '2026-12-22'), { fase: 'plena', publicaNota: true, mesesMinReferencia: 12, mesesMinPosicao: 24 })
  assert.equal(reguaVigente(l, '2027-03-01').mesesMinPosicao, 24) // encerrada
})

test('meses do primeiro e do quinto ano', () => {
  const l = legislatura(58)
  assert.deepEqual(mesesDoAno(l, 2027), [2, 12])
  assert.deepEqual(mesesDoAno(l, 2029), [1, 12])
  assert.deepEqual(mesesDoAno(l, 2031), [1, 1])
  assert.equal(mesesDoAno(l, 2032), null)
  assert.equal(mesesDoAno(l, 2026), null)
})

test('ids, prefixo do certificado e ano da eleição', () => {
  assert.equal(idEdicao(legislatura(58)), 'leg58')
  assert.equal(idEdicao(legislatura(58), 2027), 'leg58-2027')
  assert.equal(prefixoCertificado(legislatura(57)), 'L57')
  assert.equal(eleitoEm(56), 2018)
  assert.equal(eleitoEm(57), 2022)
  assert.equal(eleitoEm(58), 2026)
})

test('relógio simulado vale fora de produção e é ignorado em produção', () => {
  assert.equal(hojeBrasilia(teste('2027-03-01T12:00:00-03:00')), '2027-03-01')
  const prod = { ENVIRONMENT: 'production', RELOGIO_SIMULADO: '2027-03-01T12:00:00-03:00' }
  const antes = Date.now()
  assert.ok(agora(prod).getTime() >= antes)
  assert.notEqual(hojeBrasilia(prod), '2027-03-01')
  // valor inválido cai no relógio real
  assert.ok(Math.abs(agora(teste('lixo')).getTime() - Date.now()) < 5000)
})

const ADMIN = 'segredo-de-teste-admin'
async function ambiente(relogio?: string) {
  const db = new Database(':memory:')
  db.exec(readFileSync(new URL('../src/db/schema.sql', import.meta.url), 'utf8'))
  const env = { SENADO_DB: new SqliteD1(db), SENADO_CACHE: { get: async () => null, put: async () => {}, delete: async () => {} }, ENVIRONMENT: 'test', RELOGIO_SIMULADO: relogio, ADMIN_SECRET: ADMIN } as unknown as Env
  const migrar = () => app.request('/admin/migrate', { method: 'POST', headers: { 'X-Admin-Secret': ADMIN } }, env)
  return { db, env, migrar }
}
const score = (cod: string) => ({ senadorCod: cod, nome: `S${cod}`, partido: 'X', uf: 'SP', bloco: '', idsTotal: 50, dimProdutividade: 0, dimEfetividade: 0, dimParticipacao: 0, dimFiscalizacao: 0, dimCeap: 0, dimTransparencia: 0, autoriasTotal: 0, autoriasAprovadas: 0, votacaoPresentes: 0, votacoesTotal: 0, relatoriasTotal: 0, discursosTotal: 0, apartesTotal: 0, ceapTotalAno: 0 } as unknown as IdsScore)
const inserir = (db: Database.Database, ts: string, leg: number) =>
  db.prepare(`INSERT INTO ranking_snapshots (computed_at, senador_cod, nome, ids_total, dim_produtividade, dim_efetividade, dim_participacao, dim_fiscalizacao, dim_ceap, dim_transparencia, legislatura) VALUES (?, '1', 'A', 1, 0, 0, 0, 0, 0, 0, ?)`).run(ts, leg)

test('migração roda duas vezes e as linhas antigas ficam na 57', async () => {
  const { db, env, migrar } = await ambiente()
  assert.equal((await migrar()).status, 200)
  await persistRanking(env, [score('1'), score('2')])
  const grupos = db.prepare('SELECT legislatura, publica_nota, count(*) n FROM ranking_snapshots GROUP BY 1, 2').all()
  assert.deepEqual(grupos, [{ legislatura: 57, publica_nota: 1, n: 2 }])
  assert.equal(db.prepare('SELECT count(*) n FROM legislaturas').get()!['n' as never], 0)
})

test('leituras filtram por legislatura e o padrão é a corrente', async () => {
  const { db, env, migrar } = await ambiente('2027-03-01T12:00:00-03:00')
  await migrar()
  inserir(db, '2027-01-24T03:00:00.000Z', 57)
  await persistRanking(env, [score('7')], { publicaNota: false })
  const corrente = await getRankingSnapshot(env)
  assert.deepEqual(corrente?.scores.map((x) => x.senadorCod), ['7'])
  assert.equal(db.prepare('SELECT legislatura, publica_nota FROM ranking_snapshots WHERE senador_cod = ?').get('7')!['legislatura' as never], 58)
  assert.equal((await getRankingSnapshot(env, undefined, 57))?.computedAt, '2027-01-24T03:00:00.000Z')
  assert.equal((await listSnapshots(env, 57)).length, 1)
  assert.equal((await listSnapshots(env)).length, 1)
})

test('poda nunca apaga o ranking final de legislatura encerrada nem o fixado de outra legislatura', async () => {
  const { db, env, migrar } = await ambiente()
  await migrar()
  const dia = (d: number) => new Date(Date.UTC(2027, 0, 4, 3 + d)).toISOString()
  for (let i = 0; i < 4; i++) inserir(db, dia(i), 57)
  inserir(db, '2027-03-01T03:00:00.000Z', 58)
  db.prepare(`INSERT INTO legislaturas (numero, inicio, fim, status, snapshot_final) VALUES (57, '2023-02-01', '2027-01-31', 'encerrada', ?)`).run(dia(0))
  db.prepare(`INSERT INTO premiacao_config (chave, valor) VALUES ('snapshot_leg58', ?)`).run(dia(1))
  await podarRankings(env, 0)
  const resto = (db.prepare('SELECT DISTINCT computed_at ts FROM ranking_snapshots ORDER BY ts').all() as { ts: string }[]).map((r) => r.ts)
  assert.ok(resto.includes(dia(0)), 'final da 57ª')
  assert.ok(resto.includes(dia(1)), 'fixado da 58ª')
  assert.ok(resto.includes(dia(3)) && resto.includes('2027-03-01T03:00:00.000Z'))
  assert.ok(!resto.includes(dia(2)))
})

test('GET /api/legislatura: contrato, fases e arquivadas', async () => {
  const { db, env, migrar } = await ambiente('2027-03-01T12:00:00-03:00')
  const ler = async () => (await app.request('/api/legislatura', {}, env)).json() as Promise<any>
  assert.deepEqual((await ler()).arquivadas, []) // tabela ainda ausente
  await migrar()
  const r = await ler()
  assert.deepEqual(r.corrente, {
    numero: 58, inicio: '2027-02-01', fim: '2031-01-31', anos: [2027, 2028, 2029, 2030, 2031], rotulo: '58ª Legislatura',
    fase: 'registros', publicaNota: false, mesesMinReferencia: null, mesesMinPosicao: null, mesesMinPremio: 24, notaAPartirDe: '2027-08-01',
  })
  db.prepare(`INSERT INTO legislaturas (numero, inicio, fim, status, snapshot_final, ranking_sha256, fechado_em) VALUES (57, '2023-02-01', '2027-01-31', 'encerrada', 't', 'h', '2027-02-16')`).run()
  assert.deepEqual((await ler()).arquivadas, [{ numero: 57, inicio: '2023-02-01', fim: '2027-01-31', status: 'encerrada', fechadaEm: '2027-02-16', snapshotFinal: 't', rankingSha256: 'h', csvSha256: null, fechamentoPrevisto: '2027-02-15' }])
})

test('anos e meses da coleta: a 57ª soma o que somava, a 58ª só de fevereiro, o último ano só com janela completa', () => {
  assert.deepEqual(anosDaColeta(legislatura(57), '2026-12-22'), [2023, 2024, 2025, 2026])
  assert.deepEqual(anosDaColeta(legislatura(57), '2027-01-15'), [2023, 2024, 2025, 2026])
  assert.deepEqual(anosDaColeta(legislatura(57), '2027-03-01', { janelaCompleta: true }), [2023, 2024, 2025, 2026, 2027])
  assert.deepEqual(anosDaColeta(legislatura(57), '2026-12-22', { janelaCompleta: true }), [2023, 2024, 2025, 2026])
  assert.deepEqual(anosDaColeta(legislatura(58), '2028-05-01'), [2027, 2028])
  assert.deepEqual(anosDaColeta(legislatura(57), '2026-12-22', { periodo: { inicio: '2024-01-01', fim: '2025-12-31' } }), [2024, 2025])
  assert.deepEqual(mesesDaColeta(legislatura(57), 2023), [1, 12], 'compatível com o ranking publicado')
  assert.deepEqual(mesesDaColeta(legislatura(58), 2027), [2, 12])
  assert.deepEqual(mesesDaColeta(legislatura(58), 2031), [1, 1])
})

test('data oficial do prêmio: último dia de novembro, do ano da edição anual ou do último ano inteiro da legislatura', () => {
  assert.equal(dataOficialDoPremio(legislatura(57)), '2026-11-30')
  assert.equal(dataOficialDoPremio(legislatura(58)), '2030-11-30')
  assert.equal(dataOficialDoPremio(legislatura(59)), '2034-11-30')
  assert.equal(dataOficialDoPremio(legislatura(57), 2025), '2025-11-30')
  assert.equal(dataOficialDoPremio(legislatura(58), 2027), '2027-11-30')
})

test('cota de um período: o teto é o mês em que ele termina, só no ano em que termina', () => {
  const p57 = { fim: dataOficialDoPremio(legislatura(57)) }
  assert.deepEqual(mesesDaColeta(legislatura(57), 2026, false, p57), [1, 11], 'dezembro do último ano fica fora')
  assert.deepEqual(mesesDaColeta(legislatura(57), 2025, false, p57), [1, 12], 'os anos anteriores seguem inteiros')
  assert.deepEqual(mesesDaColeta(legislatura(57), 2023, false, p57), [1, 12], 'o primeiro ano da 57ª segue como o ranking publicado')
  assert.deepEqual(mesesDaColeta(legislatura(57), 2025, false, { fim: '2025-11-30' }), [1, 11], 'edição anual')
  assert.deepEqual(mesesDaColeta(legislatura(58), 2027, false, { fim: '2027-11-30' }), [2, 11], 'primeiro ano da 58ª: fevereiro a novembro')
  assert.deepEqual(mesesDaColeta(legislatura(58), 2027, false, { fim: '2027-01-31' }), null, 'período que acaba antes do primeiro mês da legislatura no ano')
  assert.deepEqual(mesesDaColeta(legislatura(57), 2026, false, { fim: '2026-12-31' }), [1, 12], 'período até dezembro não muda nada')
  assert.deepEqual(mesesDaColeta(legislatura(57), 2026), [1, 12], 'sem período, o ranking semanal soma como sempre')
})

const ident = (cod: string, nome: string, partido: string) => ({ CodigoParlamentar: cod, NomeParlamentar: nome, SiglaPartidoParlamentar: partido })
const mandato = (leg: number, part: string, exercicios: unknown[] = []) => ({
  DescricaoParticipacao: part,
  PrimeiraLegislaturaDoMandato: { NumeroLegislatura: String(leg) },
  ...(exercicios.length ? { Exercicios: { Exercicio: exercicios } } : {}),
})
const lista57 = { ListaParlamentarLegislatura: { Parlamentares: { Parlamentar: [
  { IdentificacaoParlamentar: ident('2', 'Beto', 'NOVO'), Mandatos: { Mandato: [mandato(57, 'Titular', [{ DataInicio: '2023-02-01' }])] } },
  { IdentificacaoParlamentar: ident('3', 'Cris', 'AA'), Mandatos: { Mandato: [mandato(57, 'Suplente', [{ DataInicio: '2023-02-06', DataFim: '2024-05-01' }])] } },
  { IdentificacaoParlamentar: ident('9', 'Dora', 'BB'), Mandatos: { Mandato: [mandato(56, 'Titular', [{ DataInicio: '2019-02-01', DataFim: '2020-01-01' }])] } },
] } } }
const atual = { ListaParlamentarEmExercicio: { Parlamentares: { Parlamentar: [
  { IdentificacaoParlamentar: ident('1', 'Ana', 'CC'), Mandato: mandato(58, 'Titular', [{ DataInicio: '2027-02-01' }]) },
  { IdentificacaoParlamentar: ident('2', 'Beto', 'NOVO'), Mandato: mandato(56, 'Titular', [{ DataInicio: '2019-02-01' }]) },
] } } }

test('coorte: legislatura encerrada sai só da lista dela, com partido do último ranking; a corrente não leva quem saiu', async () => {
  const { db, env, migrar } = await ambiente('2027-03-01T12:00:00-03:00')
  await migrar()
  inserir(db, '2027-01-24T03:00:00.000Z', 57)
  db.prepare("UPDATE ranking_snapshots SET partido = 'PARTIDO-FINAL', senador_cod = '2'").run()
  const fetchOriginal = globalThis.fetch
  globalThis.fetch = (async (url: string) => {
    if (String(url).includes('lista/legislatura/57')) return Response.json(lista57)
    if (String(url).includes('lista/legislatura/58')) return Response.json({ ListaParlamentarLegislatura: { Parlamentares: { Parlamentar: [] } } })
    if (String(url).includes('lista/atual')) return Response.json(atual)
    return Response.json({})
  }) as typeof fetch
  try {
    const encerrada = await getSenadorList(env, legislatura(57))
    assert.deepEqual(encerrada.map((s) => [s.codigo, s.emExercicio]), [['2', true], ['3', false]])
    assert.equal(encerrada[0].partido, 'PARTIDO-FINAL')
    assert.equal(encerrada[1].partido, 'AA')
    assert.equal(encerrada[1].dataFimExercicio, '2024-05-01')
    const corrente = await getSenadorList(env)
    assert.deepEqual(corrente.map((s) => s.codigo), ['1'], 'quem sai com a 57ª não entra na 58ª')
  } finally {
    globalThis.fetch = fetchOriginal
  }
})

// ---------------------------------------------------------------------------
// Meses de exercício até a data oficial do prêmio

const atual57 = { ListaParlamentarEmExercicio: { Parlamentares: { Parlamentar: [
  { IdentificacaoParlamentar: ident('1', 'Desde o começo', 'AA'), Mandato: mandato(57, 'Titular', [{ DataInicio: '2023-02-01' }]) },
  { IdentificacaoParlamentar: ident('2', 'Assumiu em 29/12/2024', 'BB'), Mandato: mandato(57, 'Suplente', [{ DataInicio: '2024-12-29' }]) },
  { IdentificacaoParlamentar: ident('4', 'Assumiu depois da data oficial', 'DD'), Mandato: mandato(57, 'Suplente', [{ DataInicio: '2026-12-05' }]) },
] } } }
const encerrados57 = { ListaParlamentarLegislatura: { Parlamentares: { Parlamentar: [
  { IdentificacaoParlamentar: ident('3', 'Saiu em 2025', 'CC'), Mandatos: { Mandato: [mandato(57, 'Titular', [{ DataInicio: '2023-02-01', DataFim: '2025-03-10' }])] } },
] } } }

async function coorteEm(relogio: string) {
  const { env } = await ambiente(relogio)
  const fetchOriginal = globalThis.fetch
  globalThis.fetch = (async (url: string) => {
    if (String(url).includes('lista/legislatura/57')) return Response.json(encerrados57)
    if (String(url).includes('lista/atual')) return Response.json(atual57)
    return Response.json({})
  }) as typeof fetch
  try {
    const lista = await getSenadorList(env)
    return Object.fromEntries(lista.map((s) => [s.codigo, [s.mesesAtivos, s.mesesPremio]]))
  } finally {
    globalThis.fetch = fetchOriginal
  }
}

test('meses até a data oficial do prêmio: iguais aos do ranking antes dela, param nela depois', async () => {
  assert.deepEqual(await coorteEm('2026-11-15T12:00:00-03:00'), { 1: [45, 45], 2: [23, 23], 3: [25, 25] }, 'antes de 30/11/2026 os dois números são o mesmo')
  assert.deepEqual(await coorteEm('2026-11-30T12:00:00-03:00'), { 1: [45, 45], 2: [23, 23], 3: [25, 25] }, 'no próprio dia também')
  assert.deepEqual(
    await coorteEm('2026-12-22T12:00:00-03:00'),
    { 1: [46, 45], 2: [24, 23], 3: [25, 25], 4: [1, 0] },
    'depois, o ranking segue contando e o prêmio fica em 30/11: quem assumiu em 29/12/2024 tem 23 meses para o prêmio',
  )
  assert.deepEqual(
    await coorteEm('2027-01-20T12:00:00-03:00'),
    { 1: [47, 45], 2: [25, 23], 3: [25, 25], 4: [1, 0] },
    'em janeiro o número do prêmio não anda',
  )
})

test('concorre ao prêmio quem tem os meses na data oficial; ranking antigo, sem o campo, vale pelos meses do ranking', () => {
  assert.equal(concorreAoPremio({ elegivelPremio: true, mesesAtivos: 24, mesesPremio: 23 }), false)
  assert.equal(concorreAoPremio({ elegivelPremio: true, mesesAtivos: 46, mesesPremio: 45 }), true)
  assert.equal(concorreAoPremio({ elegivelPremio: true, mesesAtivos: 24 }), true)
  assert.equal(concorreAoPremio({ elegivelPremio: false, mesesAtivos: 46, mesesPremio: 45 }), false)
  // A régua da nota (6 ou 12 meses, no começo da legislatura) usa a mesma função: a data oficial ainda não passou e os números são iguais.
  assert.equal(concorreAoPremio({ elegivelPremio: true, mesesAtivos: 7, mesesPremio: 7 }, 6), true)
})

test('ranking gravado guarda os meses do prêmio, e a posição e o total de concorrentes seguem esse número', async () => {
  const { db, env, migrar } = await ambiente('2026-12-22T12:00:00-03:00')
  assert.equal((await migrar()).status, 200)
  assert.equal((await migrar()).status, 200)
  inserir(db, '2026-12-20T03:00:00.000Z', 57)
  await persistRanking(env, [
    { ...score('10'), idsTotal: 70, mesesAtivos: 46, mesesPremio: 45 },
    { ...score('20'), idsTotal: 64, mesesAtivos: 24, mesesPremio: 23 },
    { ...score('30'), idsTotal: 60, mesesAtivos: 46, mesesPremio: 45 },
  ] as IdsScore[])
  const novo = await getRankingSnapshot(env)
  assert.deepEqual(novo?.scores.map((s) => [s.senadorCod, s.mesesAtivos, s.mesesPremio]), [['10', 46, 45], ['20', 24, 23], ['30', 46, 45]])
  const antigo = await getRankingSnapshot(env, '2026-12-20T03:00:00.000Z', 57)
  assert.equal(antigo?.scores[0].mesesPremio, undefined, 'linha gravada antes da coluna')

  const anotados = anotarScores(novo!.scores)
  assert.deepEqual(anotados.map((s) => [s.senadorCod, s.posicao, s.concorrePremio]), [['10', 1, true], ['20', null, false], ['30', 2, true]])

  const fetchOriginal = globalThis.fetch
  globalThis.fetch = (async () => Response.json({})) as typeof fetch
  try {
    const r = await app.request('/api/ranking', {}, env)
    assert.equal(r.status, 200)
    const corpo = (await r.json()) as { concorrentes: number; data: { senadorCod: string; posicao: number | null; concorrePremio: boolean; mesesAtivos: number; mesesPremio?: number }[] }
    assert.equal(corpo.concorrentes, 2)
    const s20 = corpo.data.find((s) => s.senadorCod === '20')!
    assert.deepEqual([s20.posicao, s20.concorrePremio, s20.mesesAtivos, s20.mesesPremio], [null, false, 24, 23])

    // A planilha traz os dois números: os meses do ranking e os que decidem quem concorre.
    const csv = (await (await app.request('/api/ranking.csv', {}, env)).text()).replace(/^\uFEFF/, '').split('\r\n').map((l) => l.split(';'))
    const coluna = (nome: string) => csv[0].indexOf(nome)
    assert.ok(coluna('meses_ate_premio') === coluna('meses_exercicio') + 1, 'a coluna nova vem logo depois dos meses de exercício')
    const linha20 = csv.find((l) => l[coluna('codigo')] === '20')!
    assert.deepEqual([linha20[coluna('meses_exercicio')], linha20[coluna('meses_ate_premio')], linha20[coluna('concorre_premio')], linha20[coluna('posicao')]], ['24', '23', 'nao', ''])
  } finally {
    globalThis.fetch = fetchOriginal
  }
})
