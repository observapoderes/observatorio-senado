import assert from 'node:assert/strict'
import test from 'node:test'
import { consultaDividida, desfecho, resumoConsulta } from './consulta'
import type { ProjetoConsulta } from './consulta'

const projeto = (sim: number, nao: number, extra: Partial<ProjetoConsulta> = {}): ProjetoConsulta => ({
  codigo: 1,
  identificacao: 'PL 1/2025',
  ementa: '',
  data: '2025-05-20',
  descricao: '',
  aprovado: true,
  consulta: { sim, nao, aberta: false },
  situacao: sim === nao ? 'empate' : 'valida',
  ladoConsulta: sim === nao ? null : sim > nao ? 'S' : 'N',
  placar: { sim: 50, nao: 10, abstencao: 0, semVoto: 21 },
  votos: [],
  urlConsulta: '',
  urlMateria: '',
  ...extra,
})

test('resumo da consulta: inteiro quando há folga, decimal perto do meio', () => {
  assert.equal(resumoConsulta(projeto(30, 970)), '97% Não')
  assert.equal(resumoConsulta(projeto(550, 450)), '55% Sim')
  assert.equal(resumoConsulta(projeto(549, 451)), '54,9% Sim')
  assert.equal(resumoConsulta(projeto(5496, 4504)), '54,96% Sim')
  assert.equal(resumoConsulta(projeto(496, 504)), '50,4% Não')
  assert.equal(resumoConsulta(projeto(50001, 49999)), '50,001% Sim')
  assert.equal(resumoConsulta(projeto(200, 200)), 'empate')
  assert.equal(resumoConsulta(projeto(0, 0)), 'nenhum voto')
  assert.equal(resumoConsulta(projeto(0, 0, { consulta: null })), 'sem consulta')
})

test('consulta dividida: só abaixo de 55% e quando o projeto está na conta', () => {
  assert.equal(consultaDividida(projeto(549, 451)), true)
  assert.equal(consultaDividida(projeto(550, 450)), false)
  assert.equal(consultaDividida(projeto(10, 9, { situacao: 'poucos_votos', ladoConsulta: null })), false)
})

test('desfecho: junta a consulta e o resultado sem dizer quem acertou', () => {
  assert.equal(desfecho(projeto(970, 30)), 'A consulta apoiou e o Senado aprovou.')
  assert.equal(desfecho(projeto(30, 970)), 'A consulta foi contra e o Senado aprovou.')
  assert.equal(desfecho(projeto(30, 970, { aprovado: false })), 'A consulta foi contra e o Senado rejeitou.')
  assert.equal(desfecho(projeto(549, 451)), 'A consulta ficou dividida (54,9% Sim) e o Senado aprovou.')
  assert.equal(desfecho(projeto(200, 200)), 'A consulta terminou empatada e o Senado aprovou.')
  assert.equal(desfecho(projeto(970, 30, { aprovado: null })), 'A consulta apoiou. A fonte não informa o resultado da votação no Senado.')
})

test('desfecho: explica por que o projeto ficou fora da conta', () => {
  const poucos = { situacao: 'poucos_votos', ladoConsulta: null } as const
  assert.equal(desfecho(projeto(1, 0, poucos)), 'A consulta teve só 1 voto, insuficiente para comparar. O Senado aprovou.')
  assert.equal(desfecho(projeto(10, 9, poucos)), 'A consulta teve só 19 votos, insuficientes para comparar. O Senado aprovou.')
  assert.equal(desfecho(projeto(0, 0, poucos)), 'A consulta não teve nenhum voto. O Senado aprovou.')
  assert.equal(desfecho(projeto(0, 0, { situacao: 'sem_consulta', consulta: null, ladoConsulta: null })), 'Este projeto não teve consulta pública. O Senado aprovou.')
})
