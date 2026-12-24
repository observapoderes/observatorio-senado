import { test } from 'node:test'
import assert from 'node:assert/strict'
import { colunasDados, type ContextoDados } from './dados'

type DescricaoCsv = { legislatura: number; fase: 'registros' | 'parcial' | 'plena'; mesesMinPosicao: number | null }
// Importado por endereço, e não por caminho, para o tsc do site não entrar no código do worker (que pede os tipos da Cloudflare).
const doWorker = async (d: DescricaoCsv) => {
  const m = (await import(new URL('../../../worker/src/services/ranking-csv.ts', import.meta.url).href)) as { colunasCsv: (d: DescricaoCsv) => { chave: string; descricao: string }[] }
  return m.colunasCsv(d)
}

// A página /dados/ repete o dicionário do worker. Se o CSV ganhar, perder ou renomear coluna, ou mudar a descrição
// de uma fase, este teste avisa. Os três contextos: a 57ª plena de hoje, a 58ª em registros e a 58ª parcial (régua 6).
const CONTEXTOS: { nome: string; web: ContextoDados; worker: DescricaoCsv }[] = [
  {
    nome: '57ª plena (hoje)',
    web: { legislatura: 57, fase: 'plena', mesesMinPosicao: 24, mesesMinPremio: 24 },
    worker: { legislatura: 57, fase: 'plena', mesesMinPosicao: 24 },
  },
  {
    nome: '58ª em registros',
    web: { legislatura: 58, fase: 'registros', mesesMinPosicao: null, mesesMinPremio: 24 },
    worker: { legislatura: 58, fase: 'registros', mesesMinPosicao: null },
  },
  {
    nome: '58ª parcial, régua de 6 meses',
    web: { legislatura: 58, fase: 'parcial', mesesMinPosicao: 6, mesesMinPremio: 24 },
    worker: { legislatura: 58, fase: 'parcial', mesesMinPosicao: 6 },
  },
  {
    nome: '58ª plena antes dos 24 meses, régua de 12',
    web: { legislatura: 58, fase: 'plena', mesesMinPosicao: 12, mesesMinPremio: 24 },
    worker: { legislatura: 58, fase: 'plena', mesesMinPosicao: 12 },
  },
]

for (const c of CONTEXTOS) {
  test(`o dicionário de /dados/ confere com o CSV do worker: ${c.nome}`, async () => {
    const esperado = await doWorker(c.worker)
    assert.equal(esperado.length, 29)
    assert.deepEqual(
      colunasDados(c.web).map(({ chave, descricao }) => ({ chave, descricao })),
      esperado,
    )
  })
}

test('as descrições que variam dizem a legislatura e a fase', () => {
  const por = (c: ContextoDados, chave: string) => colunasDados(c).find((x) => x.chave === chave)?.descricao
  assert.equal(por(CONTEXTOS[1].web, 'ids'), 'Nota do IDS, de 0 a 100; vazia nos primeiros 6 meses da 58ª Legislatura.')
  assert.equal(por(CONTEXTOS[2].web, 'posicao'), 'Posição entre os senadores com ao menos 6 meses de exercício na 58ª Legislatura; vazio para os demais.')
  assert.equal(por(CONTEXTOS[0].web, 'meses_exercicio'), 'Meses de exercício na 57ª Legislatura.')
})
