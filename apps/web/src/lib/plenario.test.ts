import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ORDEM_UFS, angulosDaUf, distribuirFileiras, caminhoCadeira, posicaoSigla } from './plenario'

test('27 UFs únicas, 5 regiões, na ordem do DESIGN.md', () => {
  assert.equal(ORDEM_UFS.length, 27)
  assert.equal(new Set(ORDEM_UFS).size, 27)
  assert.deepEqual(ORDEM_UFS.slice(0, 3), ['MA', 'PI', 'CE'])
  assert.equal(ORDEM_UFS[ORDEM_UFS.length - 1], 'TO')
})

test('ângulos: começa em 6,3°, cada raio tem 11° e o círculo fecha em 360°', () => {
  const primeiro = angulosDaUf('MA')
  assert.equal(primeiro.ini, 6.3)
  assert.equal(primeiro.fim - primeiro.ini, 11)
  // BA fecha o Nordeste; ES começa depois de um corredor de 12,6°.
  const ba = angulosDaUf('BA')
  const es = angulosDaUf('ES')
  assert.ok(Math.abs(es.ini - ba.fim - 12.6) < 1e-9)
  // O último raio termina 6,3° antes de fechar o círculo.
  assert.ok(Math.abs(angulosDaUf('TO').fim + 6.3 - 360) < 1e-9)
})

test('nenhum raio se sobrepõe ao seguinte', () => {
  for (let i = 1; i < ORDEM_UFS.length; i++) {
    assert.ok(angulosDaUf(ORDEM_UFS[i]).ini >= angulosDaUf(ORDEM_UFS[i - 1]).fim)
  }
})

test('fileiras: dentro = 2022; fora = 2018 em ordem alfabética', () => {
  const r = distribuirFileiras([
    { nome: 'Zélia', eleitoEm: 2018 },
    { nome: 'Ana', eleitoEm: 2018 },
    { nome: 'Mário', eleitoEm: 2022 },
  ])
  assert.deepEqual(r.map((c) => c?.nome), ['Mário', 'Ana', 'Zélia'])
})

test('fileiras: sem o ano, ordem alfabética; vaga vira null', () => {
  const r = distribuirFileiras([{ nome: 'Zélia' }, { nome: 'Ana' }])
  assert.deepEqual(r.map((c) => c?.nome ?? null), ['Ana', 'Zélia', null])
})

test('fileiras: cadeira de 2022 vaga deixa a de dentro vazia', () => {
  const r = distribuirFileiras([
    { nome: 'B', eleitoEm: 2018 },
    { nome: 'A', eleitoEm: 2018 },
  ])
  assert.deepEqual(r.map((c) => c?.nome ?? null), [null, 'A', 'B'])
})

test('caminhos e siglas têm coordenadas finitas dentro do quadro', () => {
  for (const uf of ORDEM_UFS) {
    for (const f of [0, 1, 2] as const) assert.ok(!/NaN|Infinity/.test(caminhoCadeira(uf, f, 4.6)))
    const { x, y } = posicaoSigla(uf)
    assert.ok(x > -16 && x < 256 && y > -16 && y < 256)
  }
})
