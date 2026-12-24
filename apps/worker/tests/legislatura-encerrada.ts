/**
 * Legislatura encerrada: correções da segunda revisão (W9). Cargos, exercício até o último dia,
 * campos do dia da coleta, ano de eleição, cota do último ano e listagens do perfil por legislatura.
 *   pnpm --filter worker test:legislatura-encerrada
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import Database from 'better-sqlite3'
import { SqliteD1 } from '../src/runtime/node/d1-sqlite'
import type { Env, IdsScore } from '../src/types'
import { aplicarMigracoes } from '../src/services/migracoes'
import { legislatura } from '../src/services/legislatura'
import { getEleitoEmDaFonte, getRawDimensions, getSenadorList } from '../src/services/legis'
import { getCeapLegislatura } from '../src/services/adm'
import type { AusenciaCeap } from '../src/services/adm'
import { computeRanking, persistRanking } from '../src/services/ranking'
import { listarApartes, listarDespesasDetalhadas, listarDiscursos, listarVotacoes } from '../src/services/detalhe'
import { hashDoRanking, jsonCanonico } from '../src/services/fechamento'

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

function ambiente(relogio: string) {
  const db = new Database(':memory:')
  db.exec(readFileSync(new URL('../src/db/schema.sql', import.meta.url), 'utf8'))
  const kv = memKV()
  const env = {
    SENADO_DB: new SqliteD1(db), SENADO_CACHE: kv, ENVIRONMENT: 'test', RELOGIO_SIMULADO: relogio, ADMIN_SECRET: 'x',
    ADM_BASE_URL: 'https://adm.test', LEGIS_BASE_URL: 'https://legis.test', CACHE_TTL: '21600',
  } as unknown as Env
  return { db, kv, env }
}

async function comFetch<T>(resposta: (url: string) => Response | Promise<Response>, fn: () => Promise<T>): Promise<T> {
  const original = globalThis.fetch
  globalThis.fetch = (async (url: string) => resposta(String(url))) as typeof fetch
  try { return await fn() } finally { globalThis.fetch = original }
}

// ---------------------------------------------------------------------------
// Achado 1: cargos e lideranças

const cargos = (itens: unknown[]) => ({ CargoParlamentar: { Parlamentar: { Cargos: { Cargo: itens } } } })
const liderancas = (itens: unknown[]) => ({ LiderancaParlamentar: { Parlamentar: { Liderancas: { Lideranca: itens } } } })

async function cargosDe(relogio: string, opcoes: { janelaCompleta?: boolean }) {
  const { env } = ambiente(relogio)
  const resposta = (u: string) => {
    if (u.endsWith('/cargos.json')) {
      return Response.json(cargos([
        { DescricaoCargo: 'Presidente', IdentificacaoComissao: { NomeComissao: 'Comissão da 58ª' }, DataInicio: '2027-02-10' },
        { DescricaoCargo: 'Vice-Presidente', IdentificacaoComissao: { NomeComissao: 'Comissão que acabou com a legislatura' }, DataInicio: '2025-03-01', DataFim: '2027-01-31' },
        { DescricaoCargo: 'Secretário', IdentificacaoComissao: { NomeComissao: 'Comissão que acabou antes' }, DataInicio: '2025-03-01', DataFim: '2026-06-30' },
      ]))
    }
    if (u.endsWith('/liderancas.json')) {
      return Response.json(liderancas([
        { DescricaoTipoLideranca: 'Líder', Partido: { SiglaPartido: 'XX' }, DataDesignacao: '2027-02-03' },
      ]))
    }
    return u.includes('/processo') ? Response.json([]) : Response.json({})
  }
  return comFetch(resposta, () => getRawDimensions(env, '1', legislatura(57), opcoes))
}

test('ranking final da 57ª: cargo e liderança que começam depois de 31/01/2027 não contam; quem foi até o último dia conta como ativo', async () => {
  const r = await cargosDe('2027-02-20T10:00:00-03:00', { janelaCompleta: true })
  assert.deepEqual(r.cargosTitulos, ['Vice-Presidente — Comissão que acabou com a legislatura', 'Secretário — Comissão que acabou antes (encerrado)'])
  assert.equal(r.cargosLideranca, 1.4)
})

test('o mesmo vale sem janela completa (nenhuma coleta conta o que é da legislatura seguinte)', async () => {
  const r = await cargosDe('2027-02-20T10:00:00-03:00', {})
  assert.equal(r.cargosLideranca, 1.4)
  assert.equal(r.cargosTitulos.some((t) => t.includes('58ª') || t.startsWith('Líder')), false)
})

test('ranking semanal de hoje não muda: cargo que termina em 31/01/2027 segue ativo e o já encerrado vale 0,4', async () => {
  const r = await cargosDe('2026-12-22T10:00:00-03:00', {})
  assert.equal(r.cargosLideranca, 1.4)
  assert.deepEqual(r.cargosTitulos, ['Vice-Presidente — Comissão que acabou com a legislatura', 'Secretário — Comissão que acabou antes (encerrado)'])
})

// ---------------------------------------------------------------------------
// Achado 3: exercício até o último dia

const parlamentar = (cod: string, nome: string, fim?: string) => ({
  IdentificacaoParlamentar: { CodigoParlamentar: cod, NomeParlamentar: nome, SiglaPartidoParlamentar: 'XX', UfParlamentar: 'SP' },
  Mandato: {
    DescricaoParticipacao: 'Titular',
    PrimeiraLegislaturaDoMandato: { NumeroLegislatura: '56' },
    SegundaLegislaturaDoMandato: { NumeroLegislatura: '57' },
    Exercicios: { Exercicio: [{ DataInicio: '2019-02-01', ...(fim ? { DataFim: fim } : {}) }] },
  },
})
const lista57 = (...p: unknown[]) => ({ ListaParlamentarLegislatura: { Parlamentares: { Parlamentar: p } } })

test('coorte da 57ª depois do fim: quem cumpriu o mandato até 31/01/2027 está em exercício; quem saiu antes não', async () => {
  const { env } = ambiente('2027-02-20T10:00:00-03:00')
  const lista = lista57(
    parlamentar('1', 'Até o último dia', '2027-01-31'),
    parlamentar('2', 'Sem data de fim'),
    parlamentar('3', 'Renunciou', '2026-05-10'),
    parlamentar('4', 'Saiu na véspera', '2027-01-30'),
  )
  const senadores = await comFetch((u) => (u.includes('lista/legislatura/57') ? Response.json(lista) : Response.json({})), () => getSenadorList(env, legislatura(57)))
  const por = Object.fromEntries(senadores.map((s) => [s.codigo, s]))
  assert.equal(por['1'].emExercicio, true)
  assert.equal(por['1'].dataFimExercicio, undefined)
  assert.equal(por['2'].emExercicio, true)
  assert.equal(por['3'].emExercicio, false)
  assert.equal(por['3'].dataFimExercicio, '2026-05-10')
  assert.equal(por['4'].emExercicio, false)
})

// ---------------------------------------------------------------------------
// Achado 2: auxílio-moradia, imóvel funcional e escritórios

function scoreGravado(cod: string, nome: string, extra: Partial<IdsScore>): IdsScore {
  return {
    metodologiaVersao: 'v5.2', senadorCod: cod, nome, partido: 'XX', uf: 'SP', bloco: 'XX', dataInicioExercicio: '2023-02-01', mesesAtivos: 48,
    idsTotal: 50, dimProdutividade: 50, dimEfetividade: 50, dimParticipacao: 50, dimFiscalizacao: 50, dimCeap: 50, dimTransparencia: 50,
    autoriasTotal: 0, autoriasAprovadas: 0, votacaoPresentes: 0, votacoesTotal: 0, relatoriasTotal: 0, discursosTotal: 0, apartesTotal: 0,
    ceapTotalAno: 0, status: 'titular_pleno', confianca: 'alta', emExercicio: true, elegivelPremio: true, ...extra,
  } as IdsScore
}

test('coleta da 57ª encerrada: auxílio-moradia, imóvel funcional e escritórios vêm do último ranking gravado, sem consultar a ADM', async () => {
  const { env, db } = ambiente('2027-02-20T10:00:00-03:00')
  await aplicarMigracoes(env)
  await persistRanking(env, [
    scoreGravado('1', 'Sen Um', { auxilioMoradia: true, escritoriosCount: 2 }),
    scoreGravado('2', 'Sen Dois', { imovelFuncional: true }),
    scoreGravado('3', 'Sen Três', { escritoriosCount: 3 }),
    scoreGravado('4', 'Sen Quatro', {}),
  ], { legislatura: 57, publicaNota: true })
  const lista = lista57(
    ...['1', '2', '3', '4'].map((c, i) => parlamentar(c, ['Sen Um', 'Sen Dois', 'Sen Três', 'Sen Quatro'][i], '2027-01-31')),
  )
  const pedidos: string[] = []
  const despesas = ['1', '2', '3', '4'].map((c, i) => ({ codSenador: c, valorReembolsado: 1000 + i * 900, mes: 5, tipoDespesa: i % 2 ? 'Divulgação' : 'Passagens' }))
  const resposta = (u: string) => {
    pedidos.push(u)
    if (u.includes('lista/legislatura/57')) return Response.json(lista)
    if (u.includes('adm.test') && u.includes('despesas_ceaps')) return Response.json(despesas)
    // Se a coleta perguntasse à ADM, todos viriam "sem imóvel e sem escritório" (ou o contrário): não pergunta.
    if (u.includes('adm.test')) return Response.json({ data: [] })
    return u.includes('/processo') ? Response.json([]) : Response.json({})
  }
  const scores = await comFetch(resposta, () => computeRanking(env, { legislatura: 57, janelaCompleta: true }))
  const por = Object.fromEntries(scores.map((s) => [s.senadorCod, s]))
  assert.deepEqual([por['1'].auxilioMoradia, por['1'].escritoriosCount], [true, 2])
  assert.deepEqual([por['2'].imovelFuncional, por['2'].auxilioMoradia], [true, false])
  assert.equal(por['3'].escritoriosCount, 3)
  assert.deepEqual([por['4'].auxilioMoradia, por['4'].imovelFuncional, por['4'].escritoriosCount], [false, false, 0])
  assert.equal(pedidos.some((u) => /auxilio|moradia|escritorio/i.test(u)), false, 'nenhum pedido às listas do dia')
  void db
})

// ---------------------------------------------------------------------------
// Achado 4: ano de eleição sem prazo de rota pública

test('ano de eleição lido da fonte espera a resposta lenta em vez de voltar vazio', async () => {
  const { env } = ambiente('2027-03-03T00:10:00-03:00')
  const lista = lista57(parlamentar('1', 'Sen Um', '2027-01-31'))
  const mapa = await comFetch(async () => {
    await new Promise((r) => setTimeout(r, 1800)) // mais que os 1,5 s da rota pública
    return Response.json(lista)
  }, () => getEleitoEmDaFonte(env, legislatura(57)))
  assert.equal(mapa.get('1'), 2018)
})

test('ano de eleição: falha da fonte é erro, não mapa vazio', async () => {
  const { env } = ambiente('2027-03-03T00:10:00-03:00')
  await assert.rejects(comFetch(() => new Response('', { status: 404 }), () => getEleitoEmDaFonte(env, legislatura(57))), /LEGIS fetch failed/)
})

// ---------------------------------------------------------------------------
// Item d: cota do último ano ainda não publicada (404)

const despesasAno = (ano: number) => [{ codSenador: '1', valorReembolsado: 100, mes: 3, ano, tipoDespesa: 'Passagens' }]
const admResponde = (ultimo: number) => (u: string) => {
  const m = /despesas_ceaps\/(\d{4})/.exec(u)
  const ano = Number(m?.[1])
  return ano === 2027 ? new Response('', { status: ultimo }) : Response.json(despesasAno(ano))
}

test('cota do último ano em 404: antes do prazo é falha com mensagem própria', async () => {
  const { env } = ambiente('2027-02-20T10:00:00-03:00')
  const ausencia: AusenciaCeap = { aceitar: false, ocorreu: false }
  await assert.rejects(
    comFetch(admResponde(404), () => getCeapLegislatura(env, legislatura(57), [2023, 2024, 2025, 2026, 2027], true, ausencia)),
    /cota parlamentar de janeiro de 2027 ainda não foi publicada pela fonte/,
  )
  assert.equal(ausencia.ocorreu, false)
})

test('cota do último ano em 404: do 30º dia em diante vale zero para todos e fica registrado', async () => {
  const { env } = ambiente('2027-03-02T10:00:00-03:00')
  const ausencia: AusenciaCeap = { aceitar: true, ocorreu: false }
  const totais = await comFetch(admResponde(404), () => getCeapLegislatura(env, legislatura(57), [2023, 2024, 2025, 2026, 2027], true, ausencia))
  assert.equal(ausencia.ocorreu, true)
  assert.equal(totais['1'], 400, '2023 a 2026 somam; 2027 vale zero')
})

test('cota: só o 404 do último ano no fechamento é aceito; outro erro da fonte segue sendo falha', async () => {
  const ausencia: AusenciaCeap = { aceitar: true, ocorreu: false }
  await assert.rejects(
    comFetch(admResponde(500), () => getCeapLegislatura(ambiente('2027-03-02T10:00:00-03:00').env, legislatura(57), [2023, 2024, 2025, 2026, 2027], true, ausencia)),
    /HTTP 500/,
  )
  assert.equal(ausencia.ocorreu, false)
  // 404 em ano que não é o último, ou sem o fechamento pedindo (sem `ausencia`), continua falha.
  await assert.rejects(
    comFetch((u) => (u.includes('/2025') ? new Response('', { status: 404 }) : admResponde(404)(u)), () => getCeapLegislatura(ambiente('2027-03-02T10:00:00-03:00').env, legislatura(57), [2025], true, ausencia)),
    /HTTP 404/,
  )
  await assert.rejects(
    comFetch(admResponde(404), () => getCeapLegislatura(ambiente('2027-03-02T10:00:00-03:00').env, legislatura(57), [2027], true)),
    /HTTP 404/,
  )
})

// ---------------------------------------------------------------------------
// Achado 10: listagens anuais recortadas pela legislatura

const ceapReg = (mes: number) => ({ id: mes, codSenador: 1, ano: 2027, mes, valorReembolsado: 100, tipoDespesa: 'Passagens', fornecedor: 'F', cpfCnpj: '1', data: `2027-${String(mes).padStart(2, '0')}-10` })

test('despesas do perfil: a 58ª em 2027 não lista janeiro; a 57ª em 2027 só janeiro; a 57ª em 2023 mantém janeiro', async () => {
  const { env } = ambiente('2027-03-02T10:00:00-03:00')
  const meses = (r: { data: Array<{ mes: number }> }) => r.data.map((d) => d.mes).sort((a, b) => a - b)
  const resposta = (u: string) => Response.json(u.endsWith('/2023') ? [1, 2, 12].map((mes) => ({ ...ceapReg(mes), ano: 2023 })) : [1, 2, 3, 12].map(ceapReg))
  await comFetch(resposta, async () => {
    assert.deepEqual(meses(await listarDespesasDetalhadas(env, '1', 2027, { legislatura: legislatura(58) })), [2, 3, 12])
    assert.deepEqual(meses(await listarDespesasDetalhadas(env, '1', 2027, { legislatura: legislatura(57) })), [1])
    assert.deepEqual(meses(await listarDespesasDetalhadas(env, '1', 2023, { legislatura: legislatura(57) })), [1, 2, 12])
    const r = await listarDespesasDetalhadas(env, '1', 2027, { legislatura: legislatura(58) })
    assert.equal(r.resumo.totalAno, 300, 'o total bate com o que a legislatura soma')
  })
})

test('votações, discursos e apartes do perfil: só as datas da legislatura pedida', async () => {
  const { env } = ambiente('2027-03-02T10:00:00-03:00')
  const votacao = (dataSessao: string, i: number) => ({ codigoSessao: i, codigoSessaoVotacao: i, dataSessao, votos: [{ siglaVotoParlamentar: 'Sim' }] })
  const pron = (d: string, i: number) => ({ CodigoPronunciamento: String(i), DataPronunciamento: d })
  const resposta = (u: string) => {
    if (u.includes('/votacao?')) return Response.json([votacao('2027-01-20', 1), votacao('2027-02-02', 2), votacao('2027-12-02', 3)])
    if (u.includes('aparte')) return Response.json({ ApartesParlamentar: { Parlamentar: { Apartes: { Aparte: [pron('2027-01-20', 1), pron('2027-02-02', 2)] } } } })
    return Response.json({ DiscursosParlamentar: { Parlamentar: { Pronunciamentos: { Pronunciamento: [pron('2027-01-20', 1), pron('2027-02-02', 2)] } } } })
  }
  await comFetch(resposta, async () => {
    const dias = (r: { data: Array<{ dataSessao?: string; data?: string }> }) => r.data.map((d) => d.dataSessao ?? d.data).sort()
    assert.deepEqual(dias(await listarVotacoes(env, '1', { ano: 2027, legislatura: legislatura(58) })), ['2027-02-02', '2027-12-02'])
    assert.deepEqual(dias(await listarVotacoes(env, '1', { ano: 2027, legislatura: legislatura(57) })), ['2027-01-20'])
    assert.deepEqual(dias(await listarDiscursos(env, '1', { ano: 2027, legislatura: legislatura(58) })), ['2027-02-02'])
    assert.deepEqual(dias(await listarDiscursos(env, '1', { ano: 2027, legislatura: legislatura(57) })), ['2027-01-20'])
    assert.deepEqual(dias(await listarApartes(env, '1', { ano: 2027, legislatura: legislatura(58) })), ['2027-02-02'])
    const daCorrente = await listarVotacoes(env, '1', { ano: 2027 })
    assert.equal(daCorrente.total, 2, 'sem legislatura pedida vale a corrente (a 58ª em 03/2027)')
  })
})

// ---------------------------------------------------------------------------
// Hash robusto

test('hash do ranking final não depende da ordem da lista, de listas de textos fora de ordem nem de ruído de ponto flutuante', () => {
  const a = [
    scoreGravado('2', 'B', { dimCeap: 0.1 + 0.2, cargosTitulos: ['x', 'y'] }),
    scoreGravado('1', 'A', { dimCeap: 12.3456789012 }),
  ]
  const b = [
    scoreGravado('1', 'A', { dimCeap: 12.3456789019 }),
    scoreGravado('2', 'B', { dimCeap: 0.3, cargosTitulos: ['y', 'x'] }),
  ]
  assert.equal(hashDoRanking(a), hashDoRanking(b))
  const c = [scoreGravado('1', 'A', { dimCeap: 12.3457 }), scoreGravado('2', 'B', { dimCeap: 0.3, cargosTitulos: ['y', 'x'] })]
  assert.notEqual(hashDoRanking(a), hashDoRanking(c), 'diferença de 4 casas conta')
  assert.equal(jsonCanonico({ b: 1.23456789, a: ['z', 'a'] }), '{"a":["z","a"],"b":1.23456789}', 'sem casas, nada é arredondado nem reordenado')
})
