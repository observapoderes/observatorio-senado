/**
 * Dados da API: posição única, campos públicos do ranking e do senador, CSV,
 * resumo de votos, inscrição sem e-mail, poda dos rankings, /health e cache.
 * Rede simulada e banco SQLite em memória.
 *
 * Rodar: pnpm --filter worker test:ranking-dados   (tsx --test tests/ranking-dados.ts)
 */
import assert from 'node:assert/strict'
import { test, beforeEach, afterEach } from 'node:test'
import { readFileSync } from 'node:fs'
import Database from 'better-sqlite3'
import { SqliteD1 } from '../src/runtime/node/d1-sqlite'
import { app } from '../src/index'
import type { Env, IdsScore } from '../src/types'
import { anotarScores, compararPorIds, posicoesDoPremio } from '../src/services/posicao'
import { COLUNAS_CSV, montarCsv, protegerFormula } from '../src/services/ranking-csv'
import { eleitoEmDaLista } from '../src/services/legis'
import { legislatura } from '../src/services/legislatura'
import { podarRankings } from '../src/services/ranking'
import { resumirVotos } from '../src/services/detalhe'

const ADMIN = 'segredo-de-teste-admin'
let db: Database.Database
let env: Env
let leg57Falha = false
let resendOk = false
let chamadasResend = 0

class KvMemoria {
  m = new Map<string, unknown>()
  async get(k: string) { return this.m.has(k) ? this.m.get(k) : null }
  async put(k: string, v: string) { this.m.set(k, JSON.parse(v)) }
  async delete(k: string) { this.m.delete(k) }
}

const mandato = (primeira: string, segunda: string) => ({
  PrimeiraLegislaturaDoMandato: { NumeroLegislatura: primeira }, SegundaLegislaturaDoMandato: { NumeroLegislatura: segunda },
  DescricaoParticipacao: 'Titular',
})
const parl = (cod: string, m: unknown) => ({ IdentificacaoParlamentar: { CodigoParlamentar: cod }, Mandatos: { Mandato: [m] } })
const LISTA_LEG57 = { ListaParlamentarLegislatura: { Parlamentares: { Parlamentar: [
  parl('1', mandato('56', '57')),            // eleito em 2018
  parl('2', mandato('57', '58')),            // eleito em 2022
  parl('3', mandato('56', '57')),            // suplente: herda o da cadeira
  parl('9', mandato('55', '56')),            // mandato que não toca a Leg 57: fica ausente
] } } }

const VOTOS = Array.from({ length: 7 }, (_, i) => ({
  codigoSessaoVotacao: i + 1, dataSessao: `2026-03-0${i + 1}`,
  votos: [{ siglaVotoParlamentar: ['Sim', 'Sim', 'Não', 'Abstenção', 'Não votou', 'Sim', 'Presidente (art. 51 RISF)'][i] }],
}))

const fetchOriginal = globalThis.fetch
afterEach(() => { globalThis.fetch = fetchOriginal })

beforeEach(async () => {
  db = new Database(':memory:')
  db.exec(readFileSync(new URL('../src/db/schema.sql', import.meta.url), 'utf8'))
  env = {
    SENADO_DB: new SqliteD1(db) as unknown as Env['SENADO_DB'],
    SENADO_CACHE: new KvMemoria() as unknown as Env['SENADO_CACHE'],
    ADM_BASE_URL: 'https://adm.exemplo.test', LEGIS_BASE_URL: 'https://legis.exemplo.test',
    CACHE_TTL: '60', ENVIRONMENT: 'production', ADMIN_SECRET: ADMIN, RESEND_API_KEY: 're_teste',
  }
  leg57Falha = false
  resendOk = false
  chamadasResend = 0
  globalThis.fetch = (async (entrada: unknown) => {
    const url = String(entrada)
    if (url.startsWith('https://api.resend.com')) {
      chamadasResend++
      return resendOk ? new Response('{"id":"x"}', { status: 200 }) : new Response('{"message":"x"}', { status: 403 })
    }
    if (url.includes('/senador/lista/legislatura/57')) {
      return leg57Falha ? new Response('erro', { status: 500 }) : Response.json(LISTA_LEG57)
    }
    if (url.includes('/senador/lista/atual.json')) return Response.json({ ListaParlamentarEmExercicio: { Parlamentares: { Parlamentar: [] } } })
    if (url.includes('/votacao?')) return Response.json(VOTOS)
    return Response.json({})
  }) as typeof fetch
  const r = await app.request('/admin/migrate', { method: 'POST', headers: { 'X-Admin-Secret': ADMIN, 'cf-connecting-ip': '203.0.113.9' } }, env)
  assert.equal(r.status, 200)
})

function inserir(computedAt: string, linhas: { cod: string; nome: string; ids: number; meses?: number; bruto?: number; elegivel?: boolean; emExercicio?: boolean; fim?: string }[]) {
  const st = db.prepare(`INSERT INTO ranking_snapshots (
      computed_at, senador_cod, nome, partido, uf, bloco, foto_url, data_inicio_exercicio, meses_ativos, ids_total,
      dim_produtividade, dim_efetividade, dim_participacao, dim_fiscalizacao, dim_ceap, dim_transparencia,
      autorias_total, autorias_aprovadas, votacoes_presentes, votacoes_total, relatorias_total, discursos_total, apartes_total,
      ids_total_bruto, elegivel_premio, em_exercicio, data_fim_exercicio, metodologia_versao, ceap_total_ano, pct_divulgacao)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
  for (const l of linhas) {
    st.run(computedAt, l.cod, l.nome, 'AA', 'DF', 'B', 'http://www.senado.leg.br/foto.jpg', '2023-02-01', l.meses ?? 40, l.ids,
      50, 51, 52, 53, 54, 55, 10, 5, 80, 100, 4, 20, 10, l.bruto ?? l.ids, l.elegivel === false ? 0 : 1,
      l.emExercicio === false ? 0 : 1, l.fim ?? null, 'v5', 12345.6, 12.5)
  }
}

const get = (caminho: string) => app.request(caminho, { headers: { 'cf-connecting-ip': '198.51.100.7' } }, env)

const sc = (cod: string, nome: string, ids: number, extra: Partial<IdsScore> = {}): IdsScore => ({
  senadorCod: cod, nome, partido: 'AA', uf: 'DF', bloco: 'B', idsTotal: ids, idsTotalBruto: ids, mesesAtivos: 40,
  dimProdutividade: 0, dimEfetividade: 0, dimParticipacao: 0, dimFiscalizacao: 0, dimCeap: 0, dimTransparencia: 0,
  autoriasTotal: 0, autoriasAprovadas: 0, votacaoPresentes: 0, votacoesTotal: 0, relatoriasTotal: 0, discursosTotal: 0,
  apartesTotal: 0, ceapTotalAno: 0, ...extra,
})

// ─── Posição ────────────────────────────────────────────────────────────────

test('posição: ordem por IDS, empate pelo bruto, meses, nome e código; null para quem não concorre', () => {
  const lista = [
    sc('5', 'Zeca', 70),
    sc('4', 'Ana', 80, { idsTotalBruto: 79 }),
    sc('3', 'Bia', 80, { idsTotalBruto: 81 }),         // empata no IDS, vence no bruto
    sc('2', 'Caio', 60, { mesesAtivos: 50 }),
    sc('1', 'Dora', 60, { mesesAtivos: 30 }),          // empata com Caio, perde nos meses
    sc('8', 'Eva', 90, { mesesAtivos: 23 }),           // não completa 24 meses
    sc('7', 'Fred', 95, { elegivelPremio: false }),    // fora da coorte
    sc('6', 'Gil', 70),                                // empata com Zeca: nome decide
  ]
  const ordem = (l: IdsScore[]) => [...posicoesDoPremio(l)].sort((a, b) => a[1] - b[1]).map(([c]) => c)
  assert.deepEqual(ordem(lista), ['3', '4', '6', '5', '2', '1'])
  assert.deepEqual(ordem([...lista].reverse()), ['3', '4', '6', '5', '2', '1'], 'não depende da ordem de entrada')
  const a = anotarScores(lista)
  assert.equal(a.find((s) => s.senadorCod === '8')!.posicao, null)
  assert.equal(a.find((s) => s.senadorCod === '7')!.concorrePremio, false)
  assert.deepEqual(a.map((s) => s.posicao).filter((p) => p !== null).sort(), [1, 2, 3, 4, 5, 6])
  // mesmo nome e mesmos números: o código desempata
  assert.ok(compararPorIds(sc('10', 'Igual', 50), sc('20', 'Igual', 50)) < 0)
})

test('posição é a mesma em /api/ranking (com filtro e ordem) e em /api/senador/:codigo', async () => {
  inserir('2026-12-20T03:00:00.000Z', [
    { cod: '1', nome: 'Ana', ids: 80 }, { cod: '2', nome: 'Bia', ids: 70 }, { cod: '3', nome: 'Caio', ids: 60 },
    { cod: '4', nome: 'Dora', ids: 90, meses: 10 }, { cod: '5', nome: 'Eva', ids: 85, emExercicio: false, fim: '2026-10-03' },
  ])
  const geral = await (await get('/api/ranking')).json() as any
  assert.equal(geral.total, 5)
  assert.equal(geral.concorrentes, 4)
  assert.equal(geral.computedAt, '2026-12-20T03:00:00.000Z')
  assert.equal(geral.metodologiaVersao, 'v5')
  const porCod = Object.fromEntries(geral.data.map((s: any) => [s.senadorCod, s]))
  assert.equal(porCod['5'].posicao, 1)
  assert.equal(porCod['1'].posicao, 2)
  assert.equal(porCod['4'].posicao, null)
  assert.equal(porCod['4'].concorrePremio, false)
  assert.equal(porCod['5'].emExercicio, false)
  assert.equal(porCod['5'].dataFimExercicio, '2026-10-03')
  assert.equal(porCod['1'].eleitoEm, 2018)
  assert.equal(porCod['2'].eleitoEm, 2022)
  assert.equal(porCod['3'].eleitoEm, 2018)
  assert.equal('eleitoEm' in porCod['4'], false)
  assert.ok(porCod['1'].fotoUrl.startsWith('https://'))

  for (const q of ['?ordenar=nome', '?ordenar=meses', '?filter=premio', '?filter=encerrados', '?filter=ativos&ordenar=uf']) {
    const r = await (await get('/api/ranking' + q)).json() as any
    for (const s of r.data) assert.equal(s.posicao, porCod[s.senadorCod].posicao, `${q} ${s.senadorCod}`)
    assert.equal(r.concorrentes, 4)
  }
  assert.deepEqual((await (await get('/api/ranking?ordenar=nome')).json() as any).data.map((s: any) => s.nome), ['Ana', 'Bia', 'Caio', 'Dora', 'Eva'])

  for (const cod of ['1', '4', '5']) {
    const s = await (await get(`/api/senador/${cod}`)).json() as any
    assert.equal(s.posicao, porCod[cod].posicao)
    assert.equal(s.concorrentes, 4)
    assert.equal(s.computedAt, geral.computedAt)
    assert.equal(s.emExercicio, porCod[cod].emExercicio)
    assert.equal(s.eleitoEm, porCod[cod].eleitoEm)
    assert.equal(s.concorrePremio, porCod[cod].concorrePremio)
  }
  assert.equal((await get('/api/senador/777')).status, 404)
})

test('filtros devolvem o que o nome diz', async () => {
  inserir('2026-12-20T03:00:00.000Z', [
    { cod: '1', nome: 'Ana', ids: 80 }, { cod: '2', nome: 'Bia', ids: 70, meses: 3 },
    { cod: '3', nome: 'Caio', ids: 60, emExercicio: false, fim: '2026-01-01', meses: 2 }, { cod: '4', nome: 'Dora', ids: 50, meses: 30 },
  ])
  db.prepare(`UPDATE ranking_snapshots SET status = ? WHERE senador_cod = ?`).run('titular_pleno', '3')
  db.prepare(`UPDATE ranking_snapshots SET status = ? WHERE senador_cod = ?`).run('suplente_efetivo', '2')
  db.prepare(`UPDATE ranking_snapshots SET status = ? WHERE senador_cod = ?`).run('titular_pleno', '1')
  const cods = async (f: string) => ((await (await get(`/api/ranking?filter=${f}`)).json() as any).data as any[]).map((s) => s.senadorCod).sort()
  assert.deepEqual(await cods('geral'), ['1', '2', '3', '4'])
  assert.deepEqual(await cods('ativos'), ['1', '2', '4'])
  assert.deepEqual(await cods('encerrados'), ['3'])
  assert.deepEqual(await cods('premio'), ['1', '4'])
  assert.deepEqual(await cods('titulares'), ['1'], 'titular que já saiu não entra')
  assert.deepEqual(await cods('suplentes'), ['2'])
  assert.deepEqual(await cods('recentes'), ['2'], 'recente que já saiu não entra')
})

test('eleitoEm: lê a primeira legislatura do mandato; fonte fora do ar deixa o campo ausente sem erro', async () => {
  const m = eleitoEmDaLista(LISTA_LEG57, legislatura(57))
  assert.deepEqual([...m], [['1', 2018], ['2', 2022], ['3', 2018]])
  assert.equal(eleitoEmDaLista({}, legislatura(57)).size, 0)
  inserir('2026-12-20T03:00:00.000Z', [{ cod: '1', nome: 'Ana', ids: 80 }])
  leg57Falha = true
  const r = await get('/api/ranking')
  assert.equal(r.status, 200)
  const d = await r.json() as any
  assert.equal('eleitoEm' in d.data[0], false)
  assert.equal(d.data[0].posicao, 1)
})

// ─── CSV ────────────────────────────────────────────────────────────────────

test('CSV: BOM, ponto e vírgula, vírgula decimal, uma linha por senador e dicionário completo', async () => {
  inserir('2026-12-20T03:00:00.000Z', [
    { cod: '1', nome: 'Ana', ids: 80.5 }, { cod: '2', nome: '=HYPERLINK("x")', ids: 70 }, { cod: '4', nome: 'Dora; "Dd"', ids: 90, meses: 10 },
  ])
  const r = await get('/api/ranking.csv')
  assert.equal(r.status, 200)
  assert.match(r.headers.get('content-type') ?? '', /text\/csv; charset=utf-8/)
  assert.match(r.headers.get('cache-control') ?? '', /stale-while-revalidate/)
  const bytes = new Uint8Array(await r.clone().arrayBuffer())
  assert.deepEqual([...bytes.slice(0, 3)], [0xef, 0xbb, 0xbf], 'BOM UTF-8')
  const t = new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes)
  const linhas = t.slice(1).trim().split('\r\n')
  assert.equal(linhas.length, 4)
  assert.deepEqual(linhas[0].split(';'), COLUNAS_CSV.map((c) => c.chave))
  assert.ok(linhas[0].startsWith('posicao;nome;partido;uf;'))
  assert.ok(COLUNAS_CSV.every((c) => c.descricao.length > 5 && !/[^\x00-\x7f]/.test(c.chave)))
  assert.ok(linhas[1].startsWith('1;Ana;AA;DF;1;80,5;'), linhas[1])
  assert.ok(linhas[2].includes("'=HYPERLINK"), linhas[2])
  assert.ok(linhas[3].includes('"Dora; ""Dd"""'))
  assert.ok(linhas[3].startsWith(';'), 'quem não concorre fica sem posição')
  assert.ok(linhas[1].includes('12345,6') && linhas[1].includes('2026-12-20T03:00:00.000Z'))
})

test('CSV: texto que a planilha tomaria por fórmula ganha apóstrofo', () => {
  for (const t of ['=1+1', '+1', '-1', '@soma', '\tx']) assert.equal(protegerFormula(t), `'${t}`)
  assert.equal(protegerFormula('Ana'), 'Ana')
  const csv = montarCsv(anotarScores([sc('1', '-Nome', 50)]), { computedAt: null, metodologiaVersao: null })
  assert.ok(csv.includes("'-Nome"))
})

// ─── Votações ───────────────────────────────────────────────────────────────

test('votações: resumo do ano inteiro, independente da página', async () => {
  inserir('2026-12-20T03:00:00.000Z', [{ cod: '1', nome: 'Ana', ids: 80 }])
  const r = await (await get('/api/senador/1/votacoes?pagina=2&porPagina=3')).json() as any
  assert.equal(r.data.length, 3)
  assert.equal(r.total, 7)
  assert.deepEqual(r.resumo, { sim: 3, nao: 1, abstencao: 1, secreto: 0, presente: 1, outros: 1 })
  assert.equal(Object.values(r.resumo as Record<string, number>).reduce((a, b) => a + b, 0), r.total)
  assert.deepEqual(resumirVotos(['sim', 'NÃO', 'Abstenção', '', 'Ausente']), { sim: 1, nao: 1, abstencao: 1, secreto: 0, presente: 0, outros: 2 })
  // Voto secreto não é "não votou"; quem preside ou está presente não é ausente.
  assert.deepEqual(resumirVotos(['Votou', 'Votou', 'Presidente (art. 51 RISF)', 'P-NRV', 'P-OD', 'LS', 'AP', 'MIS', 'NCom']),
    { sim: 0, nao: 0, abstencao: 0, secreto: 2, presente: 3, outros: 4 })
})

// ─── Inscrição ──────────────────────────────────────────────────────────────

async function inscrever(email: string) {
  return app.request('/api/newsletter/subscribe', {
    method: 'POST', headers: { 'content-type': 'application/json', 'cf-connecting-ip': '198.51.100.40' },
    body: JSON.stringify({ email }),
  }, env)
}

test('inscrição: 503 legível quando o e-mail não sai, e nova tentativa funciona sem gastar limite', async () => {
  // Sete falhas seguidas passam do limite de 5 por hora e das 3 confirmações por dia: nenhuma pode contar.
  for (let i = 0; i < 7; i++) {
    const r = await inscrever('pessoa@exemplo.test')
    assert.equal(r.status, 503)
    const corpo = await r.json() as any
    assert.match(corpo.error, /Não conseguimos enviar/)
    assert.equal(corpo.ok, undefined)
  }
  assert.equal((db.prepare('SELECT COUNT(*) n FROM rate_limit_eventos').get() as any).n, 0)
  assert.equal((db.prepare('SELECT COUNT(*) n FROM newsletter_subscribers').get() as any).n, 0)
  resendOk = true
  const ok = await inscrever('pessoa@exemplo.test')
  assert.equal(ok.status, 200)
  assert.equal(((await ok.json()) as any).ok, true)
  assert.equal((db.prepare(`SELECT status FROM newsletter_subscribers`).get() as any).status, 'pending')
})

test('inscrição: sem chave de e-mail também responde 503', async () => {
  delete (env as any).RESEND_API_KEY
  assert.equal((await inscrever('pessoa@exemplo.test')).status, 503)
})

// ─── Guarda dos rankings ────────────────────────────────────────────────────

const instantes = () => (db.prepare('SELECT DISTINCT computed_at ts FROM ranking_snapshots ORDER BY ts').all() as any[]).map((r) => r.ts as string)

test('poda: 40 rankings em 40 semanas mais 5 no mesmo dia mantêm os semanais e o fixado', async () => {
  const dia = (d: number, h = 3) => new Date(Date.UTC(2026, 0, 5 + d, h)).toISOString() // 5/1/2026 é segunda
  const semanais: string[] = []
  for (let w = 0; w < 40; w++) { const ts = dia(w * 7); semanais.push(ts); inserir(ts, [{ cod: '1', nome: 'Ana', ids: 50 }]) }
  for (let h = 1; h <= 5; h++) inserir(dia(39 * 7, 3 + h), [{ cod: '1', nome: 'Ana', ids: 50 }]) // mesma semana do último
  db.prepare(`INSERT INTO premiacao_config (chave, valor) VALUES ('snapshot_leg57', ?)`).run(semanais[0])
  await podarRankings(env, 0) // sem a janela dos recentes, só valem as regras de proteção
  const resto = instantes()
  assert.equal(resto.length, 40, 'um por semana, e o fixado fica')
  assert.ok(resto.includes(semanais[0]), 'o fixado nunca sai')
  assert.ok(resto.includes(dia(39 * 7, 8)), 'na semana com seis, fica o mais recente')
  assert.ok(!resto.includes(semanais[39]), 'os cinco do mesmo dia perdem para o último')
})

test('poda: os 30 mais recentes continuam e o usado por edição do prêmio nunca sai', async () => {
  for (let i = 0; i < 45; i++) inserir(new Date(Date.UTC(2026, 10, 1, i)).toISOString(), [{ cod: '1', nome: 'Ana', ids: 50 }]) // todos na mesma semana
  const antigo = new Date(Date.UTC(2026, 10, 1, 0)).toISOString()
  db.prepare(`INSERT INTO premiacao_edicoes (id, tipo, legislatura, titulo, periodo_inicio, periodo_fim, fonte) VALUES ('leg57','leg57',57,'t','2023-02-01','2027-01-31',?)`).run(`snapshot:${antigo}`)
  await podarRankings(env)
  const resto = instantes()
  assert.equal(resto.length, 31)
  assert.ok(resto.includes(antigo))
  assert.ok(resto.includes(new Date(Date.UTC(2026, 10, 2, 20)).toISOString()), 'os 30 mais recentes')
})

// ─── /health e cache ────────────────────────────────────────────────────────

test('/health: ranking_em, consulta_publica_em e atrasado', async () => {
  const vazio = await (await get('/health')).json() as any
  assert.equal(vazio.ranking_em, null)
  assert.equal(vazio.consulta_publica_em, null)
  assert.equal(vazio.atrasado, true)
  inserir(new Date(Date.now() - 3 * 86_400_000).toISOString(), [{ cod: '1', nome: 'Ana', ids: 50 }])
  await (env.SENADO_CACHE as any).put('consulta-publica:v1:L57', JSON.stringify({ atualizadoEm: '2026-12-21T09:00:00.000Z' }))
  const novo = await get('/health')
  const h = await novo.json() as any
  assert.equal(h.atrasado, false)
  assert.ok(h.ranking_em)
  assert.equal(h.consulta_publica_em, '2026-12-21T09:00:00.000Z')
  assert.equal(novo.headers.get('cache-control'), 'no-store')
  db.prepare(`UPDATE ranking_snapshots SET computed_at = ?`).run(new Date(Date.now() - 9 * 86_400_000).toISOString())
  assert.equal(((await (await get('/health')).json()) as any).atrasado, true)
})

test('cache: leitura pública é curta com stale-while-revalidate; administração e escrita, sem cache', async () => {
  inserir('2026-12-20T03:00:00.000Z', [{ cod: '1', nome: 'Ana', ids: 50 }])
  for (const rota of ['/api/ranking', '/api/ranking/meta', '/api/ranking.csv', '/api/senador/1']) {
    const cc = (await get(rota)).headers.get('cache-control') ?? ''
    assert.match(cc, /^public, max-age=\d{1,3}, stale-while-revalidate=\d+$/, rota)
    assert.ok(Number(/max-age=(\d+)/.exec(cc)![1]) <= 300, rota)
  }
  const adm = await app.request('/admin/migrate', { method: 'POST', headers: { 'X-Admin-Secret': ADMIN, 'cf-connecting-ip': '203.0.113.9' } }, env)
  assert.equal(adm.headers.get('cache-control'), 'no-store')
  const semSegredo = await app.request('/admin/migrate', { method: 'POST', headers: { 'cf-connecting-ip': '203.0.113.9' } }, env)
  assert.equal(semSegredo.headers.get('cache-control'), 'no-store')
  assert.equal((await inscrever('pessoa@exemplo.test')).headers.get('cache-control'), 'no-store')
})
