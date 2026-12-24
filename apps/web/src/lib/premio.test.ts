import assert from 'node:assert/strict'
import { test } from 'node:test'
import { descricaoDoResultado, distribuicaoPartidaria, edicaoDivulgadaDa, enxugarEdicao, premiadosDa, resultadoDoVencedor, urlPlanilhaDoResultado, type EdicaoDivulgada } from './premio'

test('resultado do vencedor: nota nas categorias gerais, dado contado nas temáticas', () => {
  const ind = (valor: number, unidade: string) => ({ rotulo: 'x', valor, unidade, detalhe: '' })
  assert.equal(resultadoDoVencedor({ eixo: 'grande_premio' }, { idsTotal: 73.8, indicador: ind(73.8, 'IDS') }), 'Nota 73,8')
  assert.equal(resultadoDoVencedor({ eixo: 'estadual' }, { idsTotal: 70, indicador: ind(70, 'IDS') }), 'Nota 70,0')
  assert.equal(resultadoDoVencedor({ eixo: 'tematico' }, { idsTotal: 50, indicador: ind(1150, 'relatorias') }), '1.150 relatorias')
  assert.equal(resultadoDoVencedor({ eixo: 'tematico' }, { idsTotal: 50, indicador: ind(98.4, '% das votações') }), '98,4% das votações')
  assert.equal(resultadoDoVencedor({ eixo: 'tematico' }, { idsTotal: 50, indicador: ind(0, 'R$/mês') }), 'R$ 0 por mês')
  assert.equal(resultadoDoVencedor({ eixo: 'tematico' }, { idsTotal: 50, indicador: ind(12345.6, 'R$/mês') }), 'R$ 12.346 por mês')
})

test('distribuição partidária: cada senador conta uma vez, as categorias somam todas', () => {
  const v = (senadorCod: string, partido: string) => ({ vencedor: { senadorCod, partido } })
  const linhas = distribuicaoPartidaria([v('1', 'PP'), v('1', 'PP'), v('1', 'PP'), v('2', 'MDB'), v('3', 'MDB'), v('4', 'S/Partido'), v('5', ''), v('6', 'PT')])
  assert.deepEqual(linhas, [
    { partido: 'MDB', premiados: 2, categorias: 2 },
    { partido: 'Sem partido', premiados: 2, categorias: 2 },
    { partido: 'PP', premiados: 1, categorias: 3 },
    { partido: 'PT', premiados: 1, categorias: 1 },
  ])
  assert.equal(linhas.reduce((n, l) => n + l.categorias, 0), 8)
  assert.deepEqual(distribuicaoPartidaria([]), [])
})

test('resultado no HTML: o build guarda só o que a página mostra e descreve o resultado pelo que foi divulgado', () => {
  const categoria = (id: string, cod: string) => ({
    id, eixo: 'estadual', titulo: `Destaque ${id}`, descricao: 'texto que fica na API', criterio: 'idsTotal', elegiveis: 3, houveDesempate: false,
    podio: [{ nome: 'fica na API' }],
    vencedor: {
      posicao: 1, senadorCod: cod, nome: `Senador ${cod}`, partido: 'PX', uf: 'SC', fotoUrl: 'https://exemplo.invalid/foto.jpg', idsTotal: 70.5, valor: 70.5, mesesAtivos: 45, emExercicio: true,
      indicador: { rotulo: 'Composição do IDS', valor: 70.5, unidade: 'de 100', detalhe: 'em 45 meses de exercício', composicao: [{ rotulo: 'Produtividade', valor: 85 }] },
    },
  })
  const daApi = {
    edicao: { id: 'leg57', titulo: '57ª Legislatura (2023–2027)', status: 'divulgada', apuracaoSha256: 'abc', periodo: { inicio: '2023-02-01', fim: '2026-11-30' }, apuradoEm: '2026-12-22T23:38:09.443Z', divulgadoEm: '2026-12-22T23:59:08.184Z' },
    apuracao: { apuradoEm: '2026-12-22T23:37:28.637Z', metodologiaVersao: 'v5', coorte: { avaliados: 107 }, categorias: [categoria('a', '1'), categoria('b', '1'), categoria('c', '2')] },
  } as unknown as EdicaoDivulgada
  const e = enxugarEdicao(daApi)
  assert.deepEqual(Object.keys(e.edicao).sort(), ['apuradoEm', 'divulgadoEm', 'id', 'periodo', 'titulo'])
  assert.deepEqual(Object.keys(e.apuracao).sort(), ['apuradoEm', 'categorias', 'metodologiaVersao'])
  assert.deepEqual(e.apuracao.categorias[0], {
    id: 'a', eixo: 'estadual', titulo: 'Destaque a', elegiveis: 3,
    vencedor: { senadorCod: '1', nome: 'Senador 1', partido: 'PX', uf: 'SC', idsTotal: 70.5, indicador: { valor: 70.5, unidade: 'de 100' } },
  })
  // O que a tabela escreve sai igual com a edição inteira e com a enxuta.
  assert.equal(resultadoDoVencedor(e.apuracao.categorias[0], e.apuracao.categorias[0].vencedor), resultadoDoVencedor(daApi.apuracao.categorias[0], daApi.apuracao.categorias[0].vencedor))
  assert.deepEqual(distribuicaoPartidaria(e.apuracao.categorias), distribuicaoPartidaria(daApi.apuracao.categorias))
  assert.equal(premiadosDa(e), 2)
  assert.equal(edicaoDivulgadaDa([e], 57), e)
  assert.equal(edicaoDivulgadaDa([e], 58), undefined, 'edição de outra legislatura não vale')
  assert.equal(edicaoDivulgadaDa([{ ...e, edicao: { ...e.edicao, id: 'leg57-2025' } }], 57), undefined, 'edição anual não é o resultado da legislatura')
  assert.equal(
    descricaoDoResultado('57ª Legislatura', e),
    'Vencedores do Prêmio Observatório do Senado da 57ª Legislatura: 2 senadores premiados em 3 categorias, com os registros de 1º de fevereiro de 2023 a 30 de novembro de 2026. Vence quem lidera um critério numérico, calculado com dados abertos do Senado.',
  )
  const semPeriodo = { ...e, edicao: { id: 'leg57', titulo: 't' }, apuracao: { ...e.apuracao, categorias: e.apuracao.categorias.slice(0, 1) } }
  assert.equal(descricaoDoResultado('57ª Legislatura', semPeriodo), 'Vencedores do Prêmio Observatório do Senado da 57ª Legislatura: 1 senador premiado em 1 categoria. Vence quem lidera um critério numérico, calculado com dados abertos do Senado.')
})

test('planilha do resultado: endereço fixo da API, sem parâmetro de legislatura', () => {
  const url = urlPlanilhaDoResultado('leg57')
  assert.match(url, /^https?:\/\/[^/]+\/api\/premiacao\/edicoes\/leg57\/ranking\.csv$/)
  assert.ok(!url.includes('?'))
  assert.ok(urlPlanilhaDoResultado('leg57-2026').endsWith('/api/premiacao/edicoes/leg57-2026/ranking.csv'))
})
