/**
 * Abertura e fechamento automáticos de legislatura (W7), com fonte e e-mail simulados
 * e relógio em RELOGIO_SIMULADO.
 *   pnpm --filter worker test:fechamento
 */
import './chrome-falso'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import Database from 'better-sqlite3'
import { SqliteD1 } from '../src/runtime/node/d1-sqlite'
import { app } from '../src/index'
import type { Env, IdsScore } from '../src/types'
import { aplicarMigracoes } from '../src/services/migracoes'
import { lerArquivo } from '../src/services/legislatura-api'
import { getCeapLegislatura } from '../src/services/adm'
import { anosDaColeta, hojeBrasilia, legislatura, legislaturaCorrente, mesesDaColeta, reguaVigente } from '../src/services/legislatura'
import { apurarEdicaoFinal, obterEdicao } from '../src/services/premiacao-edicoes'
import { REGIOES } from '../src/services/premiacao'
import { persistRanking } from '../src/services/ranking'
import type { Dependencias } from '../src/services/fechamento'
import { coletarLegislatura, executarJob, hashDoRanking, jsonCanonico } from '../src/services/fechamento'

const UFS = Object.values(REGIOES).flatMap((r) => r.ufs)
const dia = (d: string) => `2027-02-${d}T00:20:00-03:00`
const sha = (t: string) => createHash('sha256').update(t, 'utf8').digest('hex')

class KvContador {
  m = new Map<string, unknown>()
  leituras = 0
  gravacoes = 0
  async get(k: string) { this.leituras++; return this.m.has(k) ? this.m.get(k) : null }
  async put(k: string, v: string) { this.gravacoes++; this.m.set(k, JSON.parse(v)) }
  async delete(k: string) { this.m.delete(k) }
  async list() { return { keys: [] } }
}

/** 108 senadores (27 UFs, 4 por UF); `variante` muda a nota do primeiro e, com ela, o hash. */
function scoresFalsos(variante = 0): IdsScore[] {
  return UFS.flatMap((uf, i) => [0, 1, 2, 3].map((k) => {
    const ids = 90 - i * 2 - k * 0.5 + (i === 0 && k === 0 ? variante * 0.3 : 0)
    return {
      metodologiaVersao: 'v4',
      senadorCod: `${uf}${k}`, nome: `Sen ${uf} ${k}`, partido: 'PART', uf, bloco: 'BLOCO',
      dataInicioExercicio: '2023-02-01', mesesAtivos: 48,
      idsTotal: ids, dimProdutividade: ids, dimEfetividade: 50, dimParticipacao: 50, dimFiscalizacao: 50, dimCeap: 50, dimTransparencia: 50,
      autoriasTotal: 3, autoriasAprovadas: 1, votacaoPresentes: 40, votacoesTotal: 50, relatoriasTotal: 1, discursosTotal: 2, apartesTotal: 1,
      ceapTotalAno: 1000, status: 'titular_pleno', confianca: 'alta', idsTotalBruto: ids, emExercicio: true, elegivelPremio: true,
    } as IdsScore
  }))
}

function montar(relogio: string) {
  const db = new Database(':memory:')
  db.exec(readFileSync(new URL('../src/db/schema.sql', import.meta.url), 'utf8'))
  const kv = new KvContador()
  const env = {
    SENADO_DB: new SqliteD1(db), SENADO_CACHE: kv, ENVIRONMENT: 'test', RELOGIO_SIMULADO: relogio,
    ADM_BASE_URL: 'https://adm.test', LEGIS_BASE_URL: 'https://legis.test', CACHE_TTL: '60',
    ADMIN_SECRET: 'segredo', CERT_SECRET: 'cert', RESEND_API_KEY: 're_teste', ADMIN_PREVIEW_EMAIL: 'admin@exemplo.test',
  } as unknown as Env
  const estado = {
    variante: 0,
    falha: null as string | null,
    coletas: 0,
    aberturas: 0,
    emails: [] as Array<{ para: string; assunto: string; texto: string; html: string }>,
    painel: 0,
  }
  const deps: Dependencias = {
    abertura: async () => {
      estado.aberturas++
      const publica = reguaVigente(legislaturaCorrente(env), hojeBrasilia(env)).publicaNota
      return scoresFalsos().slice(0, 10).map((s) => (publica ? s : { ...s, idsTotal: null }))
    },
    coletar: async () => {
      estado.coletas++
      if (estado.falha) throw new Error(estado.falha)
      return scoresFalsos(estado.variante)
    },
    painel: async () => { estado.painel++; return { atualizadoEm: env.RELOGIO_SIMULADO, projetos: [], cobertura: { projetosNaConta: 0 } } as never },
    eleitoEm: async () => new Map(UFS.map((uf) => [`${uf}0`, 2022])),
    apurar: apurarEdicaoFinal,
    enviarEmail: async (_e, para, assunto, html, texto) => { estado.emails.push({ para, assunto, texto, html }); return { ok: true } },
  }
  const rodar = (relogioNovo: string, opcoes = {}) => {
    env.RELOGIO_SIMULADO = relogioNovo
    return executarJob(env, opcoes, deps)
  }
  const um = <T>(sql: string, ...p: unknown[]) => db.prepare(sql).get(...p) as T
  const tabelas = () => sha(JSON.stringify([
    'legislaturas', 'legislatura_arquivo', 'ranking_snapshots', 'premiacao_edicoes', 'premiacao_config',
  ].map((t) => db.prepare(`SELECT * FROM ${t} ORDER BY 1, 2, 3`).all())))
  return { db, kv, env, estado, deps, rodar, um, tabelas }
}

async function pronto(relogio = dia('14')) {
  const a = montar(relogio)
  await aplicarMigracoes(a.env)
  return a
}

test('antes do 15º dia depois do fim a 57ª só ganha a linha em fechamento e não coleta', async () => {
  const a = await pronto()
  const r = await a.rodar(dia('14'))
  assert.equal(a.estado.coletas, 0)
  assert.equal(r.fechamentos[0].acao, 'aguardando')
  assert.equal(a.um<{ status: string }>(`SELECT status FROM legislaturas WHERE numero = 57`).status, 'fechando')
  assert.equal(a.estado.emails.length, 0)
  assert.equal(r.comErro, false)
})

test('dia 15 coleta e não congela; dia 16 com hash igual congela e grava tudo; e-mail do item 15 uma vez', async () => {
  const a = await pronto()
  const r15 = await a.rodar(dia('15'))
  assert.equal(r15.fechamentos[0].acao, 'coletado')
  assert.equal(a.estado.coletas, 1)
  assert.equal(a.um<{ status: string }>(`SELECT status FROM legislaturas WHERE numero = 57`).status, 'fechando')
  assert.equal(a.estado.emails.length, 0)

  const r16 = await a.rodar(dia('16'))
  assert.equal(r16.fechamentos[0].acao, 'congelada')
  assert.equal(a.estado.coletas, 2)

  const l = a.um<Record<string, string | null>>(`SELECT * FROM legislaturas WHERE numero = 57`)
  assert.equal(l.status, 'encerrada')
  assert.ok(l.snapshot_final && l.ranking_sha256 && l.csv_sha256 && l.fechado_em && l.metodologia_versao === 'v4')
  assert.equal(l.erro, null)
  assert.equal((JSON.parse(l.coletas!) as unknown[]).length, 2)

  const chaves = a.db.prepare(`SELECT chave, json, sha256 FROM legislatura_arquivo WHERE legislatura = 57 ORDER BY chave`).all() as Array<{ chave: string; json: string; sha256: string }>
  assert.deepEqual(chaves.map((c) => c.chave), ['consulta-publica', 'csv', 'manifesto', 'ranking'])
  for (const c of chaves) assert.equal(c.sha256, sha(c.json), `sha256 de ${c.chave} é o do texto guardado`)
  const porChave = Object.fromEntries(chaves.map((c) => [c.chave, c]))
  assert.equal(l.ranking_sha256, porChave.ranking.sha256)
  assert.equal(l.csv_sha256, porChave.csv.sha256)
  const ranking = JSON.parse(porChave.ranking.json) as { legislatura: number; computedAt: string; scores: IdsScore[] }
  assert.equal(ranking.legislatura, 57)
  assert.equal(ranking.computedAt, l.snapshot_final)
  assert.equal(ranking.scores.length, 108)
  assert.ok(porChave.csv.json.startsWith('\uFEFF') && porChave.csv.json.includes('\r\n'), 'CSV com BOM e CRLF')
  const manifesto = JSON.parse(porChave.manifesto.json) as { motivo: string; janela: { inicio: string; fim: string }; arquivos: Record<string, { sha256: string }>; coletas: unknown[] }
  assert.equal(manifesto.motivo, 'duas-coletas-iguais')
  assert.deepEqual([manifesto.janela.inicio, manifesto.janela.fim], ['2023-02-01', '2027-01-31'])
  assert.equal(manifesto.arquivos.ranking.sha256, porChave.ranking.sha256)
  assert.equal(manifesto.coletas.length, 2)

  // Ranking final no banco, fixado para o prêmio e com a edição apurada (D4).
  assert.equal(a.um<{ n: number }>(`SELECT COUNT(*) n FROM ranking_snapshots WHERE legislatura = 57 AND computed_at = ?`, l.snapshot_final).n, 108)
  assert.equal(a.um<{ valor: string }>(`SELECT valor FROM premiacao_config WHERE chave = 'snapshot_leg57'`).valor, l.snapshot_final)
  const ed = (await obterEdicao(a.env, 'leg57'))!.edicao
  assert.equal(ed.status, 'apurada')
  assert.equal(ed.fonte, `snapshot:${l.snapshot_final}`)

  // A API passa a servir do arquivo.
  const resp = await app.request('/api/ranking?legislatura=57', { headers: { 'cf-connecting-ip': '203.0.113.9' } }, a.env)
  const j = await resp.json() as { legislatura: number; arquivo: { status: string }; data: unknown[] }
  assert.equal(resp.status, 200)
  assert.deepEqual([j.legislatura, j.arquivo.status, j.data.length], [57, 'encerrada', 108])
  assert.equal((await lerArquivo(a.env, 57, 'ranking'))!.sha256, l.ranking_sha256)

  // E-mail do item 15, uma vez, ao administrador.
  assert.equal(a.estado.emails.length, 1)
  const [m] = a.estado.emails
  assert.equal(m.para, 'admin@exemplo.test')
  assert.equal(m.assunto, 'Ranking final da 57ª Legislatura congelado; prêmio ainda não aprovado')
  assert.match(m.texto, /^O fechamento automático da 57ª Legislatura terminou em 16 de fevereiro de 2027\./)
  assert.match(m.texto, /com os registros até 31 de janeiro de 2027, está congelado\./)
  assert.match(m.texto, /O prêmio da 57ª Legislatura conta os registros até 30 de novembro de 2026, data oficial do prêmio, e ainda não foi aprovado\. A apuração gravada agora usa o ranking final e serve só de conferência: no painel, apure de novo, para o sistema recalcular com o corte na data oficial, e então aprove:\nhttps:\/\/observasenado\.org\/admin\/premiacao\//)
  assert.match(m.texto, /A aprovação trava o resultado e emite um certificado por vencedor\.\n\nObservatório do Senado$/)
  assert.ok(!/[—–]/.test(m.texto), 'sem travessões')
})

test('idempotente: repetir no mesmo dia e rodar depois de encerrada não muda nada nem manda outro e-mail', async () => {
  const a = await pronto()
  await a.rodar(dia('15'))
  await a.rodar(dia('16'))
  const coletas = a.estado.coletas
  const depois = a.tabelas()
  const mesmoDia = await a.rodar('2027-02-16T03:00:00-03:00')
  assert.equal(mesmoDia.fechamentos.length, 0, 'encerrada não volta à fila')
  assert.equal(a.tabelas(), depois)
  await a.rodar(dia('17'))
  await a.rodar('2027-03-12T00:20:00-03:00')
  assert.equal(a.estado.coletas, coletas)
  assert.equal(a.estado.emails.length, 1)
  // A abertura da 58ª só mexe no que é dela: o resto das tabelas do arquivo fica igual.
  assert.equal(a.um<{ status: string }>(`SELECT status FROM legislaturas WHERE numero = 57`).status, 'encerrada')
})

test('repetir no mesmo dia, antes de congelar, não faz segunda coleta', async () => {
  const a = await pronto()
  await a.rodar(dia('15'))
  const antes = a.tabelas()
  const r = await a.rodar('2027-02-15T03:00:00-03:00')
  assert.equal(r.fechamentos[0].acao, 'ja-coletado-hoje')
  assert.equal(a.estado.coletas, 1)
  assert.equal(a.tabelas(), antes)
})

test('dia 16 com hash diferente do dia 15 não congela', async () => {
  const a = await pronto()
  await a.rodar(dia('15'))
  a.estado.variante = 1
  const r = await a.rodar(dia('16'))
  assert.equal(r.fechamentos[0].acao, 'coletado')
  const l = a.um<{ status: string; coletas: string }>(`SELECT status, coletas FROM legislaturas WHERE numero = 57`)
  assert.equal(l.status, 'fechando')
  const hashes = (JSON.parse(l.coletas) as Array<{ hash: string }>).map((c) => c.hash)
  assert.equal(hashes.length, 2)
  assert.notEqual(hashes[0], hashes[1])
  assert.equal(a.um<{ n: number }>(`SELECT COUNT(*) n FROM legislatura_arquivo`).n, 0)
  // Dia 17 igual ao 16: congela.
  assert.equal((await a.rodar(dia('17'))).fechamentos[0].acao, 'congelada')
})

test('hash igual em dias não seguidos não congela', async () => {
  const a = await pronto()
  await a.rodar(dia('15'))
  const r = await a.rodar(dia('17'))
  assert.equal(r.fechamentos[0].acao, 'coletado')
  assert.equal(a.um<{ status: string }>(`SELECT status FROM legislaturas WHERE numero = 57`).status, 'fechando')
})

test('dia 30 congela com a coleta do dia mesmo diferente, com aviso próprio', async () => {
  const a = await pronto()
  await a.rodar(dia('15'))
  a.estado.variante = 2
  const r = await a.rodar('2027-03-02T00:20:00-03:00')
  assert.equal(r.fechamentos[0].acao, 'congelada')
  assert.equal(a.um<{ status: string }>(`SELECT status FROM legislaturas WHERE numero = 57`).status, 'encerrada')
  const m = JSON.parse(a.um<{ json: string }>(`SELECT json FROM legislatura_arquivo WHERE legislatura = 57 AND chave = 'manifesto'`).json) as { motivo: string }
  assert.equal(m.motivo, 'limite-de-dias')
  assert.equal(a.estado.emails.length, 1)
  assert.equal(a.estado.emails[0].assunto, 'Ranking final da 57ª Legislatura congelado sem duas coletas iguais; prêmio ainda não aprovado')
  assert.match(a.estado.emails[0].texto, /prazo limite de 30 dias/)
})

test('falta de dado de um senador não congela e grava o erro; no dia seguinte tenta de novo', async () => {
  const a = await pronto()
  await a.rodar(dia('15'))
  a.estado.falha = 'dados indisponíveis para 1 senador(es): AC0'
  const r = await a.rodar(dia('16'))
  assert.equal(r.fechamentos[0].acao, 'erro')
  assert.equal(r.comErro, true)
  const l = a.um<{ status: string; erro: string }>(`SELECT status, erro FROM legislaturas WHERE numero = 57`)
  assert.equal(l.status, 'fechando')
  assert.match(l.erro, /dados indisponíveis para 1 senador/)
  assert.equal(a.um<{ n: number }>(`SELECT COUNT(*) n FROM legislatura_arquivo`).n, 0)
  assert.equal(a.estado.emails.length, 0, 'antes do 30º dia o erro não manda e-mail')
  // O dia seguinte, com dado, coleta de novo.
  a.estado.falha = null
  const r17 = await a.rodar(dia('17'))
  assert.equal(r17.fechamentos[0].acao, 'coletado', 'o dia 16 falhou: 15 e 17 não são seguidos')
  assert.equal(a.um<{ erro: string | null }>(`SELECT erro FROM legislaturas WHERE numero = 57`).erro, null)
})

test('coleta falhando no 30º dia ou depois: um aviso só', async () => {
  const a = await pronto()
  a.estado.falha = 'fonte fora do ar'
  await a.rodar('2027-03-02T00:20:00-03:00')
  await a.rodar('2027-03-03T00:20:00-03:00')
  await a.rodar('2027-03-04T00:20:00-03:00')
  assert.equal(a.estado.emails.length, 1)
  assert.equal(a.estado.emails[0].assunto, 'Fechamento da 57ª Legislatura falhando; ranking final ainda não foi congelado')
  assert.match(a.estado.emails[0].texto, /Motivo: fonte fora do ar/)
  assert.ok(a.um<{ aviso_em: string | null }>(`SELECT aviso_em FROM legislaturas WHERE numero = 57`).aviso_em)
  assert.equal(a.um<{ status: string }>(`SELECT status FROM legislaturas WHERE numero = 57`).status, 'fechando')
})

test('sem chave de e-mail ou destinatário o fechamento conclui e só registra no log', async () => {
  const a = await pronto()
  a.env.ADMIN_PREVIEW_EMAIL = undefined
  await a.rodar(dia('15'))
  const r = await a.rodar(dia('16'))
  assert.equal(r.fechamentos[0].acao, 'congelada')
  assert.equal(a.estado.emails.length, 0)
})

test('passo que falha depois da coleta não deixa a legislatura encerrada pela metade', async () => {
  const a = await pronto()
  await a.rodar(dia('15'))
  const original = a.deps.painel
  a.deps.painel = async () => { throw new Error('votações fora do ar') }
  const r = await a.rodar(dia('16'))
  assert.equal(r.fechamentos[0].acao, 'erro')
  const l = a.um<{ status: string; erro: string; ranking_sha256: string | null; fechado_em: string | null }>(`SELECT * FROM legislaturas WHERE numero = 57`)
  assert.equal(l.status, 'fechando')
  assert.match(l.erro, /votações fora do ar/)
  assert.equal(l.ranking_sha256, null)
  assert.equal(a.um<{ n: number }>(`SELECT COUNT(*) n FROM legislatura_arquivo`).n, 0)
  assert.equal(a.um<{ n: number }>(`SELECT COUNT(*) n FROM premiacao_config WHERE chave = 'snapshot_leg57'`).n, 0)
  assert.equal(a.estado.emails.length, 0)
  // Passado o problema, o mesmo dia fecha: o erro libera a nova coleta.
  a.deps.painel = original
  const ok = await a.rodar('2027-02-16T22:00:00-03:00')
  assert.equal(ok.fechamentos[0].acao, 'congelada')
  assert.equal(a.um<{ status: string }>(`SELECT status FROM legislaturas WHERE numero = 57`).status, 'encerrada')
})

test('edição já aprovada só compara: não reapura e avisa as mudanças', async () => {
  const a = await pronto('2027-02-10T10:00:00-03:00')
  // Prêmio apurado e aprovado sobre um ranking antigo, com outro vencedor.
  const antigo = scoresFalsos().map((s, i) => (i === 0 ? { ...s, idsTotal: 10, dimProdutividade: 10, idsTotalBruto: 10 } : s))
  await persistRanking(a.env, antigo, { legislatura: 57 })
  const snap = a.um<{ ts: string }>(`SELECT MAX(computed_at) ts FROM ranking_snapshots WHERE legislatura = 57`).ts
  await apurarEdicaoFinal(a.env, 57, snap)
  a.db.prepare(`UPDATE premiacao_edicoes SET status = 'aprovada' WHERE id = 'leg57'`).run()
  const antes = a.um<{ apuracao_sha256: string }>(`SELECT apuracao_sha256 FROM premiacao_edicoes WHERE id = 'leg57'`).apuracao_sha256

  await a.rodar(dia('15'))
  const r = await a.rodar(dia('16'))
  assert.equal(r.fechamentos[0].acao, 'congelada')
  const ed = a.um<{ status: string; apuracao_sha256: string; fonte: string }>(`SELECT status, apuracao_sha256, fonte FROM premiacao_edicoes WHERE id = 'leg57'`)
  assert.equal(ed.status, 'aprovada')
  assert.equal(ed.apuracao_sha256, antes, 'a apuração aprovada não muda')
  assert.equal(a.estado.emails.length, 1)
  assert.match(a.estado.emails[0].assunto, /prêmio já aprovado difere do ranking final$/)
  assert.match(a.estado.emails[0].texto, /já estava aprovada, e o ranking final dá resultado diferente em \d+ categoria\(s\):\n- /)
  assert.match(a.estado.emails[0].texto, /O prêmio conta os registros até 30 de novembro de 2026, data oficial do prêmio, e o ranking final inclui o que veio depois: a diferença é esperada e não muda o resultado aprovado\./)
  assert.equal(a.um<{ status: string }>(`SELECT status FROM legislaturas WHERE numero = 57`).status, 'encerrada')
})

test('abertura: corrente sem snapshot coleta; primeiros 14 dias repetem; depois não coleta; snapshot de menos de 6 h pula', async () => {
  const a = await pronto('2027-02-01T09:00:00-03:00')
  const r1 = await a.rodar('2027-02-01T09:00:00-03:00')
  assert.equal(r1.abertura.acao, 'primeira-coleta')
  assert.equal(a.estado.aberturas, 1)
  assert.equal(a.um<{ status: string }>(`SELECT status FROM legislaturas WHERE numero = 58`).status, 'aberta')
  assert.equal(a.um<{ n: number }>(`SELECT COUNT(*) n FROM ranking_snapshots WHERE legislatura = 58 AND publica_nota = 0`).n, 10)

  const recente = await a.rodar('2027-02-01T12:00:00-03:00')
  assert.equal(recente.abertura.acao, 'recente')
  assert.equal(a.estado.aberturas, 1)

  const dia10 = await a.rodar('2027-02-10T00:20:00-03:00')
  assert.equal(dia10.abertura.acao, 'coleta-de-abertura')
  assert.equal(a.estado.aberturas, 2)

  const dia14 = await a.rodar('2027-02-14T00:20:00-03:00')
  assert.equal(dia14.abertura.acao, 'coleta-de-abertura', 'o 14º dia ainda conta')
  assert.equal(a.estado.aberturas, 3)
  const dia15 = await a.rodar('2027-02-15T00:20:00-03:00')
  assert.equal(dia15.abertura.acao, 'nada', 'a partir do 15º dia o semanal cuida')
  assert.equal(a.estado.aberturas, 3)
  const dia20 = await a.rodar('2027-02-20T00:20:00-03:00')
  assert.equal(dia20.abertura.acao, 'nada')
  assert.equal(a.estado.aberturas, 3)
})

test('nada a fazer: corrente com snapshot e anterior encerrada ou ausente não faz coleta nenhuma', async () => {
  const a = await pronto('2026-12-22T09:00:00-03:00')
  await persistRanking(a.env, scoresFalsos(), { legislatura: 57 })
  const antes = a.tabelas()
  const r = await a.rodar('2026-12-23T00:20:00-03:00')
  assert.equal(r.abertura.acao, 'nada')
  assert.deepEqual(r.fechamentos, [])
  assert.equal(r.comErro, false)
  assert.equal(a.estado.aberturas + a.estado.coletas, 0)
  assert.equal(a.tabelas(), antes)
})

test('hash do ranking: ordem de senadores e de chaves não conta; um número que muda, conta', () => {
  const s = scoresFalsos()
  const embaralhado = [...s].reverse().map((x) => Object.fromEntries(Object.entries(x).reverse()) as unknown as IdsScore)
  assert.equal(hashDoRanking(s), hashDoRanking(embaralhado))
  assert.notEqual(hashDoRanking(s), hashDoRanking(scoresFalsos(1)))
  assert.equal(jsonCanonico({ b: 1, a: { d: undefined, c: [2, { z: 1, y: 2 }] } }), '{"a":{"c":[2,{"y":2,"z":1}]},"b":1}')
})

/** ADM simulado: despesas de janeiro de 2023, fevereiro de 2023 e janeiro de 2027 do senador 1. */
function admSimulado(pedidos: string[]) {
  const original = globalThis.fetch
  globalThis.fetch = (async (url: string) => {
    const u = String(url)
    pedidos.push(u)
    if (u.includes('lista/legislatura/')) return Response.json({ ListaParlamentarLegislatura: { Parlamentares: { Parlamentar: [] } } })
    if (u.includes('escritorios-apoio')) return Response.json([{ codSenador: '1', nomeEscritorio: 'X' }])
    const ano = Number(u.match(/despesas_ceaps\/(\d{4})/)?.[1])
    if (!ano) return Response.json({})
    const reg = (mes: number, valor: number) => ({ codSenador: '1', mes, valorReembolsado: valor, tipoDespesa: 'Passagens' })
    if (ano === 2023) return Response.json([reg(1, 100), reg(2, 10), reg(12, 1)])
    if (ano === 2027) return Response.json([reg(1, 1000), reg(2, 5000)])
    return Response.json([reg(6, 7)])
  }) as typeof fetch
  return () => { globalThis.fetch = original }
}

test('coleta do fechamento não lê nem grava cache e mede a janela exata; com --com-cache o cache volta', async () => {
  const a = await pronto('2027-02-20T00:20:00-03:00')
  const pedidos: string[] = []
  const restaurar = admSimulado(pedidos)
  try {
    // Sem nenhum senador a referência fica vazia e o cálculo para, mas só depois de ler a cota de cada ano.
    await assert.rejects(() => coletarLegislatura(a.env, legislatura(57), false), /nenhum senador com \d+ meses/)
    assert.equal(a.kv.leituras + a.kv.gravacoes, 0, 'nenhum acesso ao KV da API')
    const anos = [...new Set(pedidos.map((u) => u.match(/despesas_ceaps\/(\d{4})/)?.[1]).filter(Boolean))]
    assert.deepEqual(anos.sort(), ['2023', '2024', '2025', '2026', '2027'], 'janela completa: o janeiro de 2027 entra')

    pedidos.length = 0
    await assert.rejects(() => coletarLegislatura(a.env, legislatura(57), true), /nenhum senador com \d+ meses/)
    assert.ok(a.kv.leituras > 0 && a.kv.gravacoes > 0, '--com-cache usa o KV')
  } finally {
    restaurar()
  }
})

test('--com-cache é ignorado em produção, com aviso', async () => {
  const a = await pronto(dia('15'))
  const avisos: string[] = []
  const warn = console.warn
  console.warn = (...x: unknown[]) => { avisos.push(x.join(' ')) }
  try {
    // Em produção o relógio simulado não vale e o dia real (2026) não tem legislatura pendente.
    const prod = { ...a.env, ENVIRONMENT: 'production' } as Env
    const r = await executarJob(prod, { comCache: true }, a.deps)
    assert.equal(r.fechamentos.length, 0)
    assert.ok(avisos.some((m) => /--com-cache ignorado em produção/.test(m)))
    avisos.length = 0
    await executarJob(a.env, { comCache: true }, a.deps)
    assert.ok(!avisos.some((m) => /--com-cache ignorado/.test(m)), 'fora de produção o ensaio vale')
  } finally {
    console.warn = warn
  }
})

test('o ranking semanal da 57ª não muda com a janela exata do fechamento', async () => {
  const leg = legislatura(57)
  // Semanal: janeiro de 2023 dentro e o último ano fora, como sempre.
  assert.deepEqual(mesesDaColeta(leg, 2023), [1, 12])
  assert.deepEqual(anosDaColeta(leg, '2026-12-22'), [2023, 2024, 2025, 2026])
  // Fechamento: janeiro de 2023 sai e o ano de 2027 (só janeiro) entra.
  assert.deepEqual(mesesDaColeta(leg, 2023, true), [2, 12])
  assert.deepEqual(mesesDaColeta(leg, 2027, true), [1, 1])
  assert.deepEqual(anosDaColeta(leg, '2027-02-20', { janelaCompleta: true }), [2023, 2024, 2025, 2026, 2027])

  const a = await pronto('2026-12-22T09:00:00-03:00')
  const restaurar = admSimulado([])
  try {
    const semanal = await getCeapLegislatura(a.env, leg)
    assert.equal(semanal['1'], 100 + 10 + 1 + 7 + 7 + 7, 'soma de sempre: janeiro de 2023 incluído, 2027 de fora')
    const final = await getCeapLegislatura({ ...a.env, RELOGIO_SIMULADO: dia('20') } as Env, leg, anosDaColeta(leg, '2027-02-20', { janelaCompleta: true }), true)
    assert.equal(final['1'], 10 + 1 + 7 + 7 + 7 + 1000, 'janela exata: sem janeiro de 2023, com janeiro de 2027 e sem fevereiro de 2027')
  } finally {
    restaurar()
  }
})

// ---------------------------------------------------------------------------
// Segunda revisão (W9)

const snapshots57 = (a: Awaited<ReturnType<typeof pronto>>) =>
  a.um<{ n: number }>(`SELECT COUNT(*) n FROM ranking_snapshots WHERE legislatura = 57`).n
const statusEdicao = (a: Awaited<ReturnType<typeof pronto>>) =>
  a.um<{ status: string } | undefined>(`SELECT status FROM premiacao_edicoes WHERE id = 'leg57'`)?.status ?? null

test('falha no ano de eleição ou no painel acontece antes de gravar: nenhum snapshot órfão e nenhuma edição apurada', async () => {
  for (const passo of ['eleitoEm', 'painel'] as const) {
    const a = await pronto()
    await a.rodar(dia('15'))
    const original = a.deps[passo]
    a.deps[passo] = async () => { throw new Error('fonte fora do ar') }
    const r = await a.rodar(dia('16'))
    assert.equal(r.fechamentos[0].acao, 'erro', passo)
    assert.equal(snapshots57(a), 0, `${passo}: nenhum snapshot da 57ª ficou`)
    assert.notEqual(statusEdicao(a), 'apurada', passo)
    a.deps[passo] = original as never
    const ok = await a.rodar('2027-02-16T22:00:00-03:00')
    assert.equal(ok.fechamentos[0].acao, 'congelada', passo)
    assert.equal(snapshots57(a), 108, `${passo}: só o snapshot final`)
  }
})

test('falha na apuração do prêmio ou na transação final desfaz o snapshot e deixa a edição como estava', async () => {
  // A apuração roda de verdade e falha depois; a transação final falha com a edição já apurada.
  for (const passo of ['apuracao', 'transacao'] as const) {
    const a = await pronto()
    await a.rodar(dia('15'))
    const apurarOriginal = a.deps.apurar
    const batchOriginal = a.env.SENADO_DB.batch.bind(a.env.SENADO_DB)
    if (passo === 'apuracao') a.deps.apurar = async () => { throw new Error('apuração caiu') }
    else a.env.SENADO_DB.batch = (async (stmts: unknown[]) => {
      if (stmts.length < 50) throw new Error('banco recusou a transação final')
      return batchOriginal(stmts as never)
    }) as never
    const r = await a.rodar(dia('16'))
    assert.equal(r.fechamentos[0].acao, 'erro', passo)
    assert.equal(snapshots57(a), 0, `${passo}: sem snapshot órfão`)
    assert.notEqual(statusEdicao(a), 'apurada', `${passo}: edição não fica apurada sobre snapshot que não é o final`)
    assert.equal(a.um<{ n: number }>(`SELECT COUNT(*) n FROM legislatura_arquivo`).n, 0)
    assert.equal(a.um<{ status: string }>(`SELECT status FROM legislaturas WHERE numero = 57`).status, 'fechando')
    a.deps.apurar = apurarOriginal
    a.env.SENADO_DB.batch = batchOriginal as never
    const ok = await a.rodar('2027-02-16T22:00:00-03:00')
    assert.equal(ok.fechamentos[0].acao, 'congelada', passo)
    assert.equal(statusEdicao(a), 'apurada')
    assert.equal(snapshots57(a), 108)
    const l = a.um<{ snapshot_final: string }>(`SELECT snapshot_final FROM legislaturas WHERE numero = 57`)
    assert.equal(a.um<{ fonte: string }>(`SELECT fonte FROM premiacao_edicoes WHERE id = 'leg57'`).fonte, `snapshot:${l.snapshot_final}`)
  }
})

test('aviso de conclusão que falhou no dia do congelamento sai no dia seguinte, uma vez só', async () => {
  const a = await pronto()
  await a.rodar(dia('15'))
  const original = a.deps.enviarEmail
  a.deps.enviarEmail = async () => ({ ok: false, error: 'Resend fora do ar' })
  const r16 = await a.rodar(dia('16'))
  assert.equal(r16.fechamentos[0].acao, 'congelada')
  const linha = () => a.um<{ status: string; conclusao_aviso: string | null; conclusao_avisada_em: string | null }>(`SELECT status, conclusao_aviso, conclusao_avisada_em FROM legislaturas WHERE numero = 57`)
  assert.equal(linha().status, 'encerrada')
  assert.ok(linha().conclusao_aviso)
  assert.equal(linha().conclusao_avisada_em, null)
  assert.equal(r16.comErro, false, 'o dado está certo; só o e-mail ficou por mandar')

  const coletasAntes = a.estado.coletas
  const r17 = await a.rodar(dia('17'))
  assert.equal(r17.fechamentos[0].acao, 'aviso-pendente', 'falha de novo: segue pendente')
  a.deps.enviarEmail = original
  const r18 = await a.rodar(dia('18'))
  assert.equal(r18.fechamentos[0].acao, 'aviso-reenviado')
  assert.equal(a.estado.emails.length, 1)
  assert.equal(a.estado.emails[0].assunto, 'Ranking final da 57ª Legislatura congelado; prêmio ainda não aprovado')
  assert.ok(linha().conclusao_avisada_em)
  await a.rodar(dia('19'))
  assert.equal(a.estado.emails.length, 1, 'enviado, não repete')
  assert.equal(a.estado.coletas, coletasAntes, 'reenviar o aviso não coleta nada')
})

test('janela da cota: manifesto e e-mail de conclusão dizem de que mês a que mês a cota foi somada', async () => {
  const a = await pronto()
  await a.rodar(dia('15'))
  await a.rodar(dia('16'))
  const frase = 'A cota parlamentar foi somada de fevereiro de 2023 a janeiro de 2027.'
  assert.ok(a.estado.emails[0].texto.includes(frase))
  const m = JSON.parse(a.um<{ json: string }>(`SELECT json FROM legislatura_arquivo WHERE legislatura = 57 AND chave = 'manifesto'`).json) as { cotaParlamentar: { descricao: string; ultimoMesNaoPublicado: boolean } }
  assert.deepEqual(m.cotaParlamentar, { descricao: frase, ultimoMesNaoPublicado: false })
})

test('cota de janeiro do último ano ainda não publicada (404): falha do dia 15 ao 29; do dia 30 congela e registra no manifesto e no e-mail', async () => {
  const a = await pronto()
  // A coleta simulada faz o que a real faz: 404 antes do prazo é falha; depois dele, vale zero e marca `ocorreu`.
  a.deps.coletar = async (_e, _l, _c, ausencia) => {
    a.estado.coletas++
    if (!ausencia?.aceitar) throw new Error('a cota parlamentar de janeiro de 2027 ainda não foi publicada pela fonte (HTTP 404); o fechamento tenta de novo amanhã')
    ausencia.ocorreu = true
    return scoresFalsos()
  }
  const r15 = await a.rodar(dia('15'))
  assert.equal(r15.fechamentos[0].acao, 'erro')
  assert.match(a.um<{ erro: string }>(`SELECT erro FROM legislaturas WHERE numero = 57`).erro, /cota parlamentar de janeiro de 2027 ainda não foi publicada/)
  const r28 = await a.rodar('2027-02-28T00:20:00-03:00') // 28º dia
  assert.equal(r28.fechamentos[0].acao, 'erro')
  assert.equal(a.estado.emails.length, 0, 'antes do 30º dia não manda aviso de falha')
  assert.equal(a.um<{ status: string }>(`SELECT status FROM legislaturas WHERE numero = 57`).status, 'fechando')

  const r30 = await a.rodar('2027-03-02T00:20:00-03:00') // 30º dia
  assert.equal(r30.fechamentos[0].acao, 'congelada')
  const m = JSON.parse(a.um<{ json: string }>(`SELECT json FROM legislatura_arquivo WHERE legislatura = 57 AND chave = 'manifesto'`).json) as { cotaParlamentar: { ultimoMesNaoPublicado: boolean; observacao: string } }
  assert.equal(m.cotaParlamentar.ultimoMesNaoPublicado, true)
  assert.match(m.cotaParlamentar.observacao, /cota de janeiro de 2027 não tinha sido publicada pela fonte até o congelamento/)
  assert.equal(a.estado.emails.length, 1)
  assert.match(a.estado.emails[0].texto, /A cota de janeiro de 2027 não tinha sido publicada pela fonte até o congelamento e foi tratada como zero para todos os senadores\./)
  assert.match(a.estado.emails[0].texto, /A cota parlamentar foi somada de fevereiro de 2023 a janeiro de 2027\./)
})

test('congelar no mesmo instante em que outra legislatura gravou o ranking não mistura as linhas das duas', async () => {
  const a = await pronto()
  await a.rodar(dia('15'))
  a.env.RELOGIO_SIMULADO = dia('16')
  // A 58ª grava o ranking no mesmo instante (relógio parado, como no ensaio com RELOGIO_SIMULADO).
  await persistRanking(a.env, scoresFalsos().slice(0, 27), { legislatura: 58, publicaNota: false })
  const r = await a.rodar(dia('16'))
  assert.equal(r.fechamentos[0].acao, 'congelada')
  assert.equal(a.um<{ n: number }>(`SELECT COUNT(*) n FROM ranking_snapshots WHERE legislatura = 57`).n, 108)
  const ranking = JSON.parse(a.um<{ json: string }>(`SELECT json FROM legislatura_arquivo WHERE legislatura = 57 AND chave = 'ranking'`).json) as { scores: unknown[] }
  assert.equal(ranking.scores.length, 108)
})

async function envelopeDe(a: Awaited<ReturnType<typeof pronto>>, relogio: string) {
  a.env.RELOGIO_SIMULADO = relogio
  const r = await app.request('/api/ranking', { headers: { 'cf-connecting-ip': '203.0.113.9' } }, a.env)
  const j = await r.json() as { fase: string; publicaNota: boolean }
  return { fase: j.fase, publicaNota: j.publicaNota }
}

test('troca de fase: o envelope segue o snapshot servido e o job coleta no dia em que a régua muda', async () => {
  const a = await pronto('2027-07-25T09:00:00-03:00')
  assert.equal((await a.rodar('2027-07-25T09:00:00-03:00')).abertura.acao, 'primeira-coleta')
  assert.equal(a.estado.aberturas, 1)
  const noDia = '2027-07-31T23:50:00-03:00'
  assert.equal((await a.rodar(noDia)).abertura.acao, 'nada', '31/07 23:50: a régua é a mesma do snapshot')
  assert.equal(a.estado.aberturas, 1)

  const virada = '2027-08-01T00:10:00-03:00'
  assert.deepEqual(await envelopeDe(a, virada), { fase: 'registros', publicaNota: false }, 'antes do job o envelope descreve o snapshot')
  const r = await a.rodar(virada)
  assert.equal(r.abertura.acao, 'coleta-de-abertura')
  assert.equal(a.estado.aberturas, 2)
  assert.deepEqual(await envelopeDe(a, virada), { fase: 'parcial', publicaNota: true })
  assert.equal((await a.rodar('2027-08-01T08:00:00-03:00')).abertura.acao, 'nada', 'segunda execução no dia não coleta')
  assert.equal((await a.rodar('2027-08-02T08:00:00-03:00')).abertura.acao, 'nada')
  assert.equal(a.estado.aberturas, 2)
})

test('troca de fase: 01/02/2028 (parcial para plena) e 01/02/2029 (régua da posição) coletam uma vez', async () => {
  const a = await pronto('2028-01-20T09:00:00-03:00')
  await a.rodar('2028-01-20T09:00:00-03:00')
  assert.equal(a.estado.aberturas, 1)
  assert.equal((await a.rodar('2028-01-31T23:50:00-03:00')).abertura.acao, 'nada')
  assert.equal((await a.rodar('2028-02-01T00:10:00-03:00')).abertura.acao, 'coleta-de-abertura')
  assert.equal((await a.rodar('2028-02-01T09:00:00-03:00')).abertura.acao, 'nada')
  assert.equal((await a.rodar('2028-02-02T09:00:00-03:00')).abertura.acao, 'nada')
  assert.equal(a.estado.aberturas, 2)
  assert.deepEqual(await envelopeDe(a, '2028-02-02T09:00:00-03:00'), { fase: 'plena', publicaNota: true })

  const b = await pronto('2029-01-20T09:00:00-03:00')
  await b.rodar('2029-01-20T09:00:00-03:00')
  assert.equal((await b.rodar('2029-01-31T23:50:00-03:00')).abertura.acao, 'nada')
  assert.equal((await b.rodar('2029-02-01T00:10:00-03:00')).abertura.acao, 'coleta-de-abertura', 'a régua da posição passa de 12 para 24 meses')
  assert.equal((await b.rodar('2029-02-02T09:00:00-03:00')).abertura.acao, 'nada')
  assert.equal(b.estado.aberturas, 2)
})
