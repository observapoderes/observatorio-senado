/**
 * Contagem de lideranças e cargos (Fiscalização): cargo sem data de fim cujo
 * colegiado o senador já deixou, e senador fora de exercício no corte.
 * Dados sintéticos, sem rede.
 *
 * Rodar: pnpm --filter worker test:cargos   (tsx --test tests/cargos.ts)
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { contarCargos, type ParametrosCargos } from '../src/services/cargos'
import { getRawDimensions } from '../src/services/legis'
import { legislatura } from '../src/services/legislatura'
import type { Env } from '../src/types'

const FECHADA: ParametrosCargos = {
  inicioJanela: '2023-02-01',
  corteCargos: '2026-11-30',
  hoje: '2026-11-30',
  janelaFechada: true,
  temPeriodo: true,
  encerraPeloRegistro: true,
}

const cargo = (extra: Record<string, unknown>) => ({
  DescricaoCargo: 'Presidente',
  IdentificacaoComissao: { CodigoComissao: '10', NomeComissao: 'Comissão Fictícia' },
  DataInicio: '2015-03-01',
  ...extra,
})
const cargos = (...itens: unknown[]) => ({ CargoParlamentar: { Parlamentar: { Cargos: { Cargo: itens } } } })
const comissoes = (...itens: unknown[]) => ({
  MembroComissaoParlamentar: { Parlamentar: { MembroComissoes: { Comissao: itens } } },
})
const part = (codigo: string, DataInicio: string, DataFim?: string) => ({
  IdentificacaoComissao: { CodigoComissao: codigo },
  DataInicio,
  ...(DataFim ? { DataFim } : {}),
})
const lid = (extra: Record<string, unknown>) => ({
  LiderancaParlamentar: { Parlamentar: { Liderancas: { Lideranca: [{
    DescricaoTipoLideranca: 'Líder', Partido: { SiglaPartido: 'XX' }, DataInicio: '2024-01-01', ...extra,
  }] } } },
})

test('sem participação registrada no colegiado: nada muda (1,0 e "sem data de fim")', () => {
  const r = contarCargos(null, cargos(cargo({})), comissoes(part('99', '2015-03-01', '2016-01-01')), FECHADA)
  assert.equal(r.cargosLideranca, 1)
  assert.deepEqual(r.cargosTitulos, ['Presidente — Comissão Fictícia (sem data de fim)'])
  assert.equal(contarCargos(null, cargos(cargo({})), null, FECHADA).cargosLideranca, 1)
})

test('participação encerrada antes da janela: o cargo não conta', () => {
  const r = contarCargos(null, cargos(cargo({})), comissoes(part('10', '2015-03-01', '2016-12-31')), FECHADA)
  assert.equal(r.cargosLideranca, 0)
  assert.deepEqual(r.cargosTitulos, [])
})

test('participação encerrada dentro da janela: 0,4 e "(encerrado)", pela maior data de fim', () => {
  const c = comissoes(part('10', '2015-03-01', '2023-06-30'), part('10', '2023-07-01', '2024-05-31'))
  const r = contarCargos(null, cargos(cargo({})), c, FECHADA)
  assert.equal(r.cargosLideranca, 0.4)
  assert.deepEqual(r.cargosTitulos, ['Presidente — Comissão Fictícia (encerrado)'])
})

test('participação aberta (mesmo havendo outra encerrada): segue 1,0', () => {
  const c = comissoes(part('10', '2015-03-01', '2016-12-31'), part('10', '2025-01-01'))
  assert.equal(contarCargos(null, cargos(cargo({})), c, FECHADA).cargosLideranca, 1)
})

test('cargo com DataFim próprio não é mexido pela regra (a)', () => {
  const c = comissoes(part('10', '2015-03-01', '2016-12-31'))
  const r = contarCargos(null, cargos(cargo({ DataFim: '2026-11-30' })), c, FECHADA)
  assert.equal(r.cargosLideranca, 1)
  assert.deepEqual(r.cargosTitulos, ['Presidente — Comissão Fictícia'])
})

test('fora de exercício no corte: tudo o que era ativo vira 0,4; liderança repetida não duplica', () => {
  const ls = { LiderancaParlamentar: { Parlamentar: { Liderancas: { Lideranca: [
    { DescricaoTipoLideranca: 'Líder', Partido: { SiglaPartido: 'XX' }, DataInicio: '2024-01-01' },
    { DescricaoTipoLideranca: 'Líder', Partido: { SiglaPartido: 'XX' }, DataInicio: '2025-01-01' },
  ] } } } }
  const r = contarCargos(ls, cargos(cargo({ DataInicio: '2024-02-01' })), null, { ...FECHADA, fimExercicio: '2026-03-31' })
  assert.equal(r.cargosLideranca, 0.8)
  assert.deepEqual(r.cargosTitulos, ['Líder — XX (encerrado)', 'Presidente — Comissão Fictícia (encerrado)'])
  const sem = contarCargos(ls, cargos(cargo({ DataInicio: '2024-02-01' })), null, FECHADA)
  assert.equal(sem.cargosLideranca, 2)
})

test('fimExercicio vazio ou no corte (janela fechada) não muda nada', () => {
  const l = lid({})
  assert.equal(contarCargos(l, null, null, { ...FECHADA, fimExercicio: '' }).cargosLideranca, 1)
  assert.equal(contarCargos(l, null, null, { ...FECHADA, fimExercicio: '2026-11-30' }).cargosLideranca, 1)
  assert.equal(contarCargos(l, null, null, { ...FECHADA, fimExercicio: '2026-11-29' }).cargosLideranca, 0.4)
})

test('janela aberta: fim de exercício igual a hoje já é aberto só na janela fechada', () => {
  const aberta: ParametrosCargos = {
    inicioJanela: '2023-02-01', corteCargos: '2027-01-31', hoje: '2026-12-22', janelaFechada: false, temPeriodo: false, encerraPeloRegistro: true,
  }
  const l = lid({})
  assert.equal(contarCargos(l, null, null, { ...aberta, fimExercicio: '2026-12-22' }).cargosLideranca, 0.4)
  assert.equal(contarCargos(l, null, null, { ...aberta, fimExercicio: '2026-12-23' }).cargosLideranca, 1)
  // regra (a) na janela aberta: participação encerrada em 2025 encerra o cargo
  const c = comissoes(part('10', '2015-03-01', '2025-05-01'))
  const r = contarCargos(null, cargos(cargo({})), c, aberta)
  assert.equal(r.cargosLideranca, 0.4)
  // participação cujo fim ainda não chegou segue ativa
  const c2 = comissoes(part('10', '2015-03-01', '2026-12-30'))
  assert.equal(contarCargos(null, cargos(cargo({})), c2, aberta).cargosLideranca, 1)
})

test('participação antiga já encerrada não encerra cargo novo no mesmo colegiado', () => {
  const antiga = comissoes(part('10', '2015-03-01', '2024-12-31'))
  const novo = cargo({ DataInicio: '2025-02-01' })
  assert.equal(contarCargos(null, cargos(novo), antiga, FECHADA).cargosLideranca, 1)
  const mesmoDia = comissoes(part('10', '2015-03-01', '2025-02-01'))
  assert.equal(contarCargos(null, cargos(novo), mesmoDia, FECHADA).cargosLideranca, 1)
  // com a passagem nova também encerrada, vale o fim dela
  const duas = comissoes(part('10', '2015-03-01', '2024-12-31'), part('10', '2025-02-01', '2025-08-31'))
  assert.equal(contarCargos(null, cargos(novo), duas, FECHADA).cargosLideranca, 0.4)
})

test('regra desligada (até a 57ª): nem a participação encerrada nem o fim do exercício mexem na conta', () => {
  const ate57 = { ...FECHADA, encerraPeloRegistro: false, fimExercicio: '2026-03-31' }
  const c = comissoes(part('10', '2015-03-01', '2016-12-31'))
  const r = contarCargos(lid({}), cargos(cargo({})), c, ate57)
  assert.equal(r.cargosLideranca, 2)
  assert.deepEqual(r.cargosTitulos, ['Líder — XX', 'Presidente — Comissão Fictícia (sem data de fim)'])
})

test('coleta: a 57ª nem consulta comissoes.json; a 58ª consulta e encerra a função', async () => {
  const original = globalThis.fetch
  const pedidos: string[] = []
  let comissoesFora = false
  globalThis.fetch = (async (url: string) => {
    pedidos.push(String(url))
    if (comissoesFora && String(url).includes('/comissoes.json')) return new Response('', { status: 404 })
    const corpo = String(url).includes('/cargos.json') ? cargos(cargo({}))
      : String(url).includes('/comissoes.json') ? comissoes(part('10', '2015-03-01', '2016-12-31'))
      : String(url).includes('/processo') ? [] : {}
    return new Response(JSON.stringify(corpo), { status: 200, headers: { 'Content-Type': 'application/json' } })
  }) as typeof fetch
  try {
    const ambiente = (relogio: string) => {
      const m = new Map<string, unknown>()
      return {
        LEGIS_BASE_URL: 'https://fonte.invalid', ENVIRONMENT: 'test', RELOGIO_SIMULADO: relogio,
        SENADO_CACHE: {
          get: async (k: string) => m.get(k) ?? null,
          put: async (k: string, v: string) => { m.set(k, JSON.parse(v)) },
        },
      } as unknown as Env
    }
    const l57 = await getRawDimensions(ambiente('2026-12-28T09:00:00-03:00'), '1', legislatura(57), { fimExercicio: '2026-03-31' })
    assert.equal(l57.cargosLideranca, 1)
    assert.ok(!pedidos.some((u) => u.includes('/comissoes.json')))
    const l58 = await getRawDimensions(ambiente('2027-09-01T09:00:00-03:00'), '1', legislatura(58))
    assert.equal(l58.cargosLideranca, 0)
    assert.ok(pedidos.some((u) => u.includes('/comissoes.json')))
    comissoesFora = true
    await assert.rejects(getRawDimensions(ambiente('2027-09-01T09:00:00-03:00'), '1', legislatura(58)), /participações em comissões/)
    const l57SemFonte = await getRawDimensions(ambiente('2026-12-28T09:00:00-03:00'), '1', legislatura(57))
    assert.equal(l57SemFonte.cargosLideranca, 1)
  } finally {
    globalThis.fetch = original
  }
})
