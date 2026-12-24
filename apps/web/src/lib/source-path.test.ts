import assert from 'node:assert/strict'
import test from 'node:test'
import { decodeSourceSegment, encodeSourceSegment } from './source-path'

test('codifica convenções de rota como segmento literal seguro', () => {
  const original = '[...arquivo]'
  const encoded = encodeSourceSegment(original)

  assert.equal(encoded, '~5B...arquivo~5D')
  assert.equal(decodeSourceSegment(encoded), original)
})

test('preserva reversibilidade para percentuais e tils', () => {
  for (const segment of ['100%auditado', '~rascunho', 'ação pública.ts']) {
    assert.equal(decodeSourceSegment(encodeSourceSegment(segment)), segment)
  }
})
