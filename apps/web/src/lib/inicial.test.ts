import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buscar, calcularPosicoes, lerEndereco, listar, montarEndereco, posicaoDe, vinculo, FILTROS_INICIAIS } from './inicial'
import type { IdsScore } from './types'

const s = (cod: string, nome: string, idsTotal: number, extra: Partial<IdsScore> = {}) =>
  ({ senadorCod: cod, nome, partido: 'PSD', uf: 'SP', idsTotal, mesesAtivos: 40, ...extra }) as IdsScore

test('posição: só entre quem concorre, empate divide e quem não concorre fica de fora', () => {
  const lista = [s('1', 'A', 70), s('2', 'B', 80), s('3', 'C', 70), s('4', 'D', 90, { concorrePremio: false, mesesAtivos: 5 }), s('5', 'E', 50)]
  const m = calcularPosicoes(lista, 24)
  assert.equal(m.get('2'), 1)
  assert.equal(m.get('1'), 2)
  assert.equal(m.get('3'), 2)
  assert.equal(m.get('5'), 4)
  assert.equal(m.has('4'), false)
})

test('posição não depende da linha da tabela nem do filtro', () => {
  const lista = [s('1', 'A', 70), s('2', 'B', 80), s('3', 'C', 60)]
  const m = calcularPosicoes(lista, 24)
  const filtrada = listar(lista, { ver: 'todos', partido: '', ordenar: 'idsTotal', sentido: 'asc' }, 24)
  assert.deepEqual(filtrada.map((x) => posicaoDe(x, m)), [3, 2, 1])
})

test('a posição da API vale mais que a calculada; null da API vale "fora da disputa"', () => {
  const m = calcularPosicoes([s('1', 'A', 70)])
  assert.equal(posicaoDe(s('1', 'A', 70, { posicao: 7 }), m), 7)
  assert.equal(posicaoDe(s('1', 'A', 70, { posicao: null as unknown as undefined }), m), null)
})

test('sem concorrePremio, valem os meses de exercício da legislatura', () => {
  const m = calcularPosicoes([s('1', 'A', 70, { mesesAtivos: 23 }), s('2', 'B', 60, { mesesAtivos: 24 })], 24)
  assert.equal(m.has('1'), false)
  assert.equal(m.get('2'), 1)
})

test('recortes: exercício, prêmio, saiu e todos', () => {
  const lista = [s('1', 'A', 70), s('2', 'B', 80, { emExercicio: false }), s('3', 'C', 60, { concorrePremio: false })]
  const ids = (ver: 'exercicio' | 'premio' | 'saiu' | 'todos') => listar(lista, { ...FILTROS_INICIAIS, ver }, 24).map((x) => x.senadorCod)
  assert.deepEqual(ids('exercicio'), ['1', '3'])
  assert.deepEqual(ids('premio'), ['2', '1'])
  assert.deepEqual(ids('saiu'), ['2'])
  assert.deepEqual(ids('todos'), ['2', '1', '3'])
})

test('busca sem acento, por nome, partido, sigla e estado', () => {
  const l = [
    { nome: 'Flávio Arns', partido: 'PSB', uf: 'PR' },
    { nome: 'Mara Gabrilli', partido: 'PSD', uf: 'SP' },
    { nome: 'Patrick Cunha', partido: 'MDB', uf: 'AL' },
  ]
  assert.deepEqual(buscar(l, 'flavio').map((x) => x.nome), ['Flávio Arns'])
  assert.deepEqual(buscar(l, 'são paulo').map((x) => x.nome), ['Mara Gabrilli'])
  assert.deepEqual(buscar(l, 'sp').map((x) => x.nome), ['Mara Gabrilli'])
  assert.deepEqual(buscar(l, 'psb').map((x) => x.nome), ['Flávio Arns'])
  assert.deepEqual(buscar(l, 'patr').map((x) => x.nome), ['Patrick Cunha'])
  assert.deepEqual(buscar(l, '  '), [])
})

test('endereço: lê, descarta o inválido e só grava o que não é padrão', () => {
  assert.deepEqual(lerEndereco('?uf=sp&ver=saiu'), { ...FILTROS_INICIAIS, uf: 'SP', ver: 'saiu' })
  assert.equal(lerEndereco('?uf=XX&ver=lixo&ordenar=senha').uf, '')
  assert.equal(lerEndereco('?ver=lixo').ver, 'exercicio')
  assert.equal(montarEndereco(FILTROS_INICIAIS), '')
  assert.equal(montarEndereco({ ...FILTROS_INICIAIS, uf: 'SP', ver: 'premio' }), '?uf=SP&ver=premio')
  const f = { ...FILTROS_INICIAIS, ordenar: 'nome' as const, sentido: 'asc' as const, partido: 'PT' }
  assert.deepEqual(lerEndereco(montarEndereco(f)), f)
})

test('titular e suplente vêm do status', () => {
  assert.equal(vinculo(s('1', 'A', 1, { status: 'suplente_efetivo' })), 'Suplente')
  assert.equal(vinculo(s('1', 'A', 1, { status: 'titular_voltou' })), 'Titular')
  assert.equal(vinculo(s('1', 'A', 1, { status: 'recente' })), null)
})
