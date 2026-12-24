import { test } from 'node:test'
import assert from 'node:assert/strict'
import { conferirRankingArquivado } from './arquivo-build'
import type { RankingResponse } from './types'

const ranking = (parcial: Partial<RankingResponse>) => ({ data: [{ senadorCod: '1' }], ...parcial }) as unknown as RankingResponse

test('guarda do arquivo: ranking vazio ou de outra legislatura derruba o build', () => {
  assert.doesNotThrow(() => conferirRankingArquivado(ranking({ legislatura: 57 }), 57))
  assert.doesNotThrow(() => conferirRankingArquivado(ranking({}), 57), 'API sem envelope não é divergência')
  assert.throws(() => conferirRankingArquivado(ranking({ data: [] }), 57), /veio vazio/)
  assert.throws(() => conferirRankingArquivado(ranking({ legislatura: 58 }), 57), /58ª Legislatura no pedido da 57ª/)
})
