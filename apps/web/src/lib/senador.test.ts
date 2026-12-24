import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  DIMENSOES, MAX_COMPARAR, descricaoDaPagina, fraseDaPosicao, lerAba, temAba, lerSelecao, linkContestacao, mediaMensal, mediasDoSenado,
  montarCitacao, montarSelecao, separarFuncoes, textoFuncao, textoSituacao, tituloDaPagina,
} from './senador'
import type { IdsScore } from './types'
import { deUf } from './ufs'

const arns = { senadorCod: '345', nome: 'Flávio Arns', partido: 'PSB', uf: 'PR', idsTotal: 77.4, mesesAtivos: 46, emExercicio: true, dataInicioExercicio: '2023-02-01' } as IdsScore

test('os pesos das dimensões somam 100', () => {
  assert.equal(DIMENSOES.reduce((t, d) => t + d.peso, 0), 100)
})

test('situação: soma de meses sem inventar intervalo', () => {
  // Camilo Santana: titular licenciado como ministro, em exercício de novo desde 04/2026; 8 meses no total.
  assert.equal(textoSituacao({ ...arns, mesesAtivos: 8 }), '8 meses de exercício na legislatura. Em exercício hoje.')
  assert.equal(textoSituacao(arns), '46 meses de exercício na legislatura. Em exercício hoje.')
  // Wellington Dias: várias passagens curtas, última em 25/11/2026.
  const dias = { ...arns, emExercicio: false, mesesAtivos: 1, dataFimExercicio: '2026-11-25' }
  assert.equal(textoSituacao(dias), '1 mês de exercício na legislatura. Último dia: 25/11/2026.')
  // Licenciada (Leila Barros): não diz que o mandato acabou.
  const lic = { ...arns, emExercicio: false, mesesAtivos: 44, dataFimExercicio: '2026-10-03' }
  assert.equal(textoSituacao(lic), '44 meses de exercício na legislatura. Último dia: 03/10/2026.')
  assert.ok(!/mandato|desde/.test(textoSituacao(lic)))
  assert.equal(textoSituacao({ emExercicio: false }), 'Fora de exercício.')
})

test('posição: universo explícito, ou o motivo de não concorrer', () => {
  assert.equal(fraseDaPosicao(arns, 4, 81, 24), '4º entre os 81 que concorrem ao prêmio')
  assert.equal(fraseDaPosicao({ mesesAtivos: 3 }, null, 81, 24), 'Fora da disputa do prêmio: 3 meses de exercício, menos de 24')
  assert.equal(fraseDaPosicao({ mesesAtivos: undefined }, null, 81, 24), 'Fora da disputa do prêmio')
})

test('funções encerradas ficam fora de "exerce hoje"', () => {
  const titulos = ['Vice-líder do Senado Federal (encerrado)', 'PRESIDENTE — Comissão de Esporte', 'Líder (Encerrado)']
  const r = separarFuncoes(titulos, true)
  assert.deepEqual(r.hoje, ['Presidente, Comissão de Esporte'])
  assert.deepEqual(r.anteriores, ['Vice-líder do Senado Federal', 'Líder'])
  assert.equal(r.parcial, false)
})

test('cargo sem data de fim não vira "hoje"; liderança diz de quem é', () => {
  // Paulo Paim: CPI de 2017 e Medida Provisória de 2018 sem data de fim.
  const r = separarFuncoes(['PRESIDENTE — CPI da Previdência - 2017 (sem data de fim)', 'Vice-líder do Senado Federal — PT', 'PRESIDENTE — Comissão de Esporte'], true)
  assert.deepEqual(r.semFim, ['Presidente, CPI da Previdência - 2017'])
  assert.deepEqual(r.hoje, ['Vice-líder do PT no Senado Federal', 'Presidente, Comissão de Esporte'])
  assert.deepEqual(separarFuncoes(['PRESIDENTE — CPI da Previdência - 2017 (sem data de fim)'], false).anteriores, ['Presidente, CPI da Previdência - 2017'])
})

test('cargo sai em grafia comum, com o partido da liderança entre parênteses', () => {
  assert.equal(textoFuncao('1º VICE-PRESIDENTE — Comissão Diretora do Senado Federal'), '1º vice-presidente, Comissão Diretora do Senado Federal')
  assert.equal(textoFuncao('Líder do Senado Federal — PT'), 'Líder do PT no Senado Federal')
  assert.equal(textoFuncao('Vice-líder do Congresso Nacional'), 'Vice-líder do Congresso Nacional')
  assert.deepEqual(['PR', 'BA', 'SP', 'DF', 'RJ', 'PB', 'XX'].map(deUf), ['do Paraná', 'da Bahia', 'de São Paulo', 'do Distrito Federal', 'do Rio de Janeiro', 'da Paraíba', 'de XX'])
})

test('quem saiu do exercício não exerce função hoje; lista cheia é parcial', () => {
  const dez = Array.from({ length: 10 }, (_, i) => `Cargo ${i}`)
  const r = separarFuncoes(dez, false)
  assert.equal(r.hoje.length, 0)
  assert.equal(r.anteriores.length, 10)
  assert.equal(r.parcial, true)
  assert.deepEqual(separarFuncoes(undefined, true), { hoje: [], semFim: [], anteriores: [], parcial: false })
})

test('citação traz nome, nota, posição, data do ranking e link próprio', () => {
  const c = montarCitacao(arns, 1, 81, '2026-12-22T10:44:39.772Z', 24)
  assert.equal(
    c,
    'Flávio Arns (PSB, PR): nota 77,4 de 100 no Índice de Desempenho Senatorial, 1º entre os 81 que concorrem ao prêmio. Observatório do Senado, ranking de 22/12/2026. https://observasenado.org/senador/345/',
  )
  const fora = montarCitacao({ ...arns, mesesAtivos: 3 }, null, 81, '2026-12-22T10:44:39.772Z', 24)
  assert.match(fora, /fora da disputa do prêmio: 3 meses de exercício, menos de 24\./)
})

test('o instante perto da meia-noite UTC cai no dia de Brasília', () => {
  assert.match(montarCitacao(arns, 1, 81, '2026-12-23T01:30:00Z', 24), /ranking de 22\/12\/2026/)
})

test('contestação: e-mail com assunto e corpo preenchidos', () => {
  const l = linkContestacao(arns, '2026-12-22T10:44:39.772Z')
  assert.ok(l.startsWith('mailto:correcoes@observasenado.org?subject='))
  const q = new URL(l.replace('mailto:', 'http://x/')).searchParams
  assert.match(q.get('subject')!, /Flávio Arns \(código 345\)/)
  assert.match(q.get('body')!, /https:\/\/observasenado\.org\/senador\/345\//)
  assert.match(q.get('body')!, /Ranking de: 22\/12\/2026/)
})

test('média mensal só conta meses com gasto', () => {
  assert.deepEqual(mediaMensal([{ mes: 1, total: 100 }, { mes: 2, total: 0 }, { mes: 3, total: 200 }]), { media: 150, meses: 2 })
  assert.equal(mediaMensal([]), null)
  assert.equal(mediaMensal([{ mes: 1, total: 0 }]), null)
})

test('média do Senado usa quem concorre; sem concorrente, todos', () => {
  const mk = (n: number, concorre: boolean) => ({ idsTotal: n, dimProdutividade: n, dimEfetividade: n, dimParticipacao: n, dimFiscalizacao: n, dimCeap: n, dimTransparencia: n, concorrePremio: concorre }) as IdsScore
  assert.equal(mediasDoSenado([mk(40, true), mk(60, true), mk(0, false)], 24)!.idsTotal, 50)
  assert.equal(mediasDoSenado([mk(10, false), mk(20, false)], 24)!.dimCeap, 15)
  assert.equal(mediasDoSenado([], 24), null)
})

test('?s= aceita até 4 códigos numéricos, sem repetição nem lixo', () => {
  assert.deepEqual(lerSelecao('?s=345,5979,22'), ['345', '5979', '22'])
  assert.deepEqual(lerSelecao('?s=345,345,abc,,12x,7'), ['345', '7'])
  assert.deepEqual(lerSelecao('?s=1,2,3,4,5,6'), ['1', '2', '3', '4'])
  assert.equal(MAX_COMPARAR, 4)
  assert.deepEqual(lerSelecao(''), [])
  assert.equal(montarSelecao(['345', '5979']), '?s=345,5979')
  assert.equal(montarSelecao([]), '')
  assert.deepEqual(lerSelecao(montarSelecao(['9', '8'])), ['9', '8'])
})

test('aba: padrão Votações, aceita nomes antigos', () => {
  assert.equal(lerAba(''), 'votacoes')
  assert.equal(temAba('?aba=resumo'), false)
  assert.equal(temAba('?aba=cargos'), true)
  assert.equal(lerAba('?aba=despesas'), 'despesas')
  assert.equal(lerAba('?aba=apartes'), 'discursos')
  assert.equal(lerAba('?aba=cargos'), 'comissoes')
  assert.equal(lerAba('?aba=qualquer'), 'votacoes')
})

test('título e descrição da página trazem nome, partido, UF, nota e data', () => {
  assert.equal(tituloDaPagina(arns), 'Flávio Arns (PSB-PR): nota, votos e gastos')
  const d = descricaoDaPagina(arns, 1, 81, '2026-12-22T10:44:39.772Z', 24)
  assert.match(d, /^Flávio Arns \(PSB, PR\), em exercício\. Nota 77,4 de 100, 1º entre os 81 que concorrem ao prêmio, no ranking de 22\/12\/2026\./)
})

test('na fase parcial a posição é entre quem cumpre a régua da nota, e a falta dela diz isso', () => {
  assert.equal(fraseDaPosicao({ mesesAtivos: 8 }, 3, 40, 24, 6), '3º entre os 40 com ao menos 6 meses de exercício')
  assert.equal(fraseDaPosicao({ mesesAtivos: 4 }, null, 40, 24, 6), 'Sem posição: entra na ordem só quem tem ao menos 6 meses de exercício nesta legislatura.')
  // Com a régua do prêmio (ou sem régua informada) vale a frase de sempre.
  assert.equal(fraseDaPosicao({ mesesAtivos: 30 }, 3, 81, 24, 24), '3º entre os 81 que concorrem ao prêmio')
  assert.equal(fraseDaPosicao({ mesesAtivos: 8 }, null, 81, 24), 'Fora da disputa do prêmio: 8 meses de exercício, menos de 24')
  // Passada a data oficial do prêmio, vale o tempo de exercício até ela.
  assert.equal(fraseDaPosicao({ mesesAtivos: 24, mesesPremio: 23 }, null, 80, 24), 'Fora da disputa do prêmio: 23 meses de exercício na data oficial do prêmio, menos de 24')
  assert.equal(fraseDaPosicao({ mesesAtivos: 1, mesesPremio: 0 }, null, 80, 24), 'Fora da disputa do prêmio: 0 meses de exercício na data oficial do prêmio, menos de 24')
  assert.equal(fraseDaPosicao({ mesesAtivos: 46, mesesPremio: 45 }, 3, 80, 24), '3º entre os 80 que concorrem ao prêmio')
  assert.equal(fraseDaPosicao({ mesesAtivos: 46, mesesPremio: 45 }, null, 80, 24), 'Posição indisponível agora')
  // Antes da data oficial os dois números são iguais e a frase de sempre fica.
  assert.equal(fraseDaPosicao({ mesesAtivos: 8, mesesPremio: 8 }, null, 81, 24), 'Fora da disputa do prêmio: 8 meses de exercício, menos de 24')
})

test('sem nota (fase de registros) o título e a descrição não falam em nota nem em posição', () => {
  const s = { nome: 'Fulano', partido: 'PT', uf: 'SP', senadorCod: '1', idsTotal: null, emExercicio: true } as never
  assert.equal(tituloDaPagina(s), 'Fulano (PT-SP): votos, proposições e gastos')
  const d = descricaoDaPagina(s, null, 0, null, 24, null)
  assert.match(d, /Ainda sem nota nesta legislatura/)
  assert.doesNotMatch(d, /NaN|null|undefined/)
})

test('média do Senado com nulos ignora quem não tem nota e, sem concorrente, usa a régua da posição', () => {
  const mk = (n: number | null, meses: number) => ({ idsTotal: n, dimProdutividade: n, dimEfetividade: n, dimParticipacao: n, dimFiscalizacao: n, dimCeap: n, dimTransparencia: n, mesesAtivos: meses, concorrePremio: false }) as IdsScore
  const m = mediasDoSenado([mk(40, 8), mk(60, 8), mk(null, 8), mk(10, 2)], 24, 6)!
  assert.equal(m.idsTotal, 50, 'só quem tem 6 meses ou mais, sem o nulo')
  assert.equal(mediasDoSenado([mk(null, 8)], 24, 6)!.idsTotal, null)
})

test('citação de quem não tem nota não inventa nota', () => {
  const t = montarCitacao({ nome: 'Fulana', partido: 'X', uf: 'AC', idsTotal: null, senadorCod: '1', mesesAtivos: 3 }, null, 0, null, 24, null)
  assert.match(t, /ainda sem nota/)
  assert.doesNotMatch(t, /NaN|null|undefined/)
})
