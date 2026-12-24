import assert from 'node:assert/strict'
import { test } from 'node:test'
import { anoInicial, anosDaLegislatura } from './anos'
import { faixa } from './faixas'
import { dataCurta, dataDoInstante, diasDesde, nota, reais, semAcento } from './formato'
import { NOME_UF, REGIOES } from './ufs'

test('data sem hora não recua um dia no fuso de Brasília', () => {
  const fuso = process.env.TZ
  process.env.TZ = 'America/Sao_Paulo'
  assert.equal(new Date('2023-02-01').getDate(), 31, 'o erro que a função evita')
  assert.equal(dataCurta('2023-02-01'), '01/02/2023')
  process.env.TZ = fuso
  assert.equal(dataCurta('2026-10-03T00:00:00'), '03/10/2026')
  assert.equal(dataCurta(undefined), '')
})

test('instante vira a data de Brasília', () => {
  assert.equal(dataDoInstante('2026-12-22T01:30:00.000Z'), '21/12/2026')
  assert.equal(dataDoInstante('inválida'), '')
  assert.equal(diasDesde('2026-12-20T12:00:00Z', Date.parse('2026-12-28T12:00:00Z')), 8)
})

test('nota, valor e busca em português', () => {
  assert.equal(nota(77.4), '77,4')
  assert.equal(nota(76), '76,0')
  assert.equal(reais(1221923.38), 'R$ 1.221.923')
  assert.equal(semAcento(' Flávio São '), 'flavio sao')
})

test('em janeiro de 2027 as abas abrem em 2026, com 2027 disponível', () => {
  const anos = [2023, 2024, 2025, 2026, 2027]
  assert.equal(anoInicial(anos, new Date('2026-12-22T12:00:00Z')), 2026)
  const jan = new Date('2027-01-05T12:00:00Z')
  assert.equal(anoInicial(anos, jan), 2026)
  assert.deepEqual(anosDaLegislatura(anos, jan), [2027, 2026, 2025, 2024, 2023])
  assert.equal(anosDaLegislatura(anos, new Date('2028-06-01T12:00:00Z'))[0], 2027)
  assert.equal(anosDaLegislatura(anos, new Date('2027-01-01T01:00:00Z'))[0], 2026, 'ainda é 31/12 em Brasília')
})

test('faixas cobrem de 0 a 100 nos cortes certos', () => {
  assert.deepEqual([0, 24.9, 25, 39.9, 40, 54.9, 55, 74.9, 75, 100].map((n) => faixa(n).passo), [1, 1, 2, 2, 3, 3, 4, 4, 5, 5])
})

test('27 unidades da federação, cada uma em uma região', () => {
  const ufs = REGIOES.flatMap((r) => r.ufs as readonly string[])
  assert.equal(new Set(ufs).size, 27)
  assert.deepEqual([...ufs].sort(), Object.keys(NOME_UF).sort())
})

test('nota nula ou ausente vira traço, nunca zero nem NaN', () => {
  assert.equal(nota(null), '–')
  assert.equal(nota(undefined), '–')
  assert.equal(nota(Number.NaN), '–')
  assert.equal(nota(0), '0,0')
  assert.equal(nota(77.44), '77,4')
})
