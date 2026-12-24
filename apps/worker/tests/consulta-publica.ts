import assert from 'node:assert/strict'
import { nomePartido } from '../src/services/legis'
import { test } from 'node:test'
import { app } from '../src/index'
import {
  ehTextoPrincipal, janelas, lerPlacar, montarPainel, situacaoConsulta, votacoesDoTexto,
} from '../src/services/consulta-publica'
import type { VotacaoFonte } from '../src/services/consulta-publica'
import type { Env } from '../src/types'
import { legislatura } from '../src/services/legislatura'

const voto = (codigo: number, sigla: string, partido = 'AA') => ({
  codigoParlamentar: codigo, nomeParlamentar: `Senador ${codigo}`,
  siglaPartidoParlamentar: partido, siglaUFParlamentar: 'DF', siglaVotoParlamentar: sigla,
})
const votacao = (id: number, materia: number, extra: Partial<VotacaoFonte> = {}): VotacaoFonte => ({
  codigoMateria: materia, codigoSessaoVotacao: id, dataSessao: '2025-05-20', sigla: 'PL',
  identificacao: `PL ${materia}/2025`, descricaoVotacao: 'Votação nominal do Projeto de Lei, nos termos do parecer.',
  resultadoVotacao: 'A', votacaoSecreta: 'N', votos: [voto(1, 'Sim')], ...extra,
})

test('texto principal: aceita projeto, turnos e substitutivo', () => {
  for (const d of [
    'Votação nominal do Projeto de Lei nº 2.253, de 2022, nos termos do parecer, ressalvados os destaques.',
    'Votação nominal da Proposta de Emenda à Constituição nº 9, de 2023 (2º turno).',
    'Votação, em segundo turno, da PEC nº 72/2023.',
    'Votação Nominal em 2º Turno da Proposta de Emenda à Constituição nº 137, de 2019.',
    'Votação nominal da Emenda nº 8 (Substitutivo) ao Projeto de Lei nº 896, de 2023, ressalvado o destaque.',
    'Emenda nº 2 (Substitutivo) ao Projeto de Lei Complementar nº 204, de 2025, nos termos do parecer.',
    'Votação nominal do Projeto de Lei nº 2.384/2023 e das Emendas nºs 23 e 26, de redação.',
    'Votação nominal do PLV nº 12/2023 e Pressupostos Constitucionais da MPV nº 1.154/2023, nos termos do Parecer.',
  ]) assert.equal(ehTextoPrincipal({ sigla: 'PL', descricaoVotacao: d }), true, d)
})

test('texto principal: recusa destaque, emenda avulsa, requerimento e questão de ordem', () => {
  for (const d of [
    'Votação nominal da Emenda nº 58 ao Substitutivo da Relatora ao Projeto de Lei nº 182, de 2024, destacada.',
    'Votação nominal da Emenda nº 85 à Proposta de Emenda à Constituição nº 18, de 2025, nos termos do acordo de Plenário.',
    'Votação nominal do Art. 28 do Projeto de Lei nº 2.903, de 2023, destacado.',
    'Votação nominal do Requerimento nº 857, de 2024, que solicita urgência para o Projeto de Lei nº 2.234, de 2022.',
    'Votação nominal da decisão da Presidência na Questão de Ordem apresentada.',
    '',
    'Votação nominal da Emenda nº 58 ao Substitutivo da Relatora ao PL nº 182, de 2024.',
    'Votação nominal da Subemenda ao Substitutivo do Relator ao PLP nº 175/2024.',
    'Votação nominal do Art. 28 do Projeto de Lei nº 2.903, de 2023.',
    'Votação nominal da redação final do Projeto de Lei nº 1, de 2024.',
    'Votação nominal do Recurso nº 3, de 2024, ao Projeto de Lei nº 1, de 2024.',
    'Votação nominal do Substitutivo da Câmara dos Deputados ao PLP nº 22/2025, nos termos do parecer.',
  ]) assert.equal(ehTextoPrincipal({ sigla: 'PL', descricaoVotacao: d }), false, d)
  assert.equal(ehTextoPrincipal({ sigla: 'RQS', descricaoVotacao: 'Solicita urgência para o Projeto de Lei' }), false)
})

test('PEC só conta depois do 2º turno', () => {
  const pec = (d: string) => ehTextoPrincipal({ sigla: 'PEC', descricaoVotacao: d })
  assert.equal(pec('Votação nominal da Proposta de Emenda à Constituição nº 1, de 2025, em primeiro turno.'), false)
  assert.equal(pec('Votação nominal da PEC nº 66/2023, nos termos do parecer (1º turno).'), false)
  assert.equal(pec('Votação nominal do 2º turno da Proposta de Emenda à Constituição nº 169, de 2019.'), true)
  assert.equal(pec('Votação nominal da Proposta de Emenda à Constituição nº 1, de 2025, em segundo turno.'), true)
})

test('proposição que voltou da Câmara conta uma vez, pela última votação', () => {
  const r = votacoesDoTexto([
    votacao(1, 100, { identificacao: 'PLP 66/2023', dataSessao: '2024-08-14' }),
    votacao(2, 200, { identificacao: 'PLP 66/2023 (fase 2)', dataSessao: '2025-09-02' }),
    votacao(3, 300, { identificacao: 'PLP 66/2023 (Substitutivo-CD)', dataSessao: '2025-10-02' }),
  ])
  assert.deepEqual(r.map((v) => v.codigoMateria), [200])
})

test('usa a última votação do texto e ignora as secretas', () => {
  const r = votacoesDoTexto([votacao(12, 7), votacao(11, 7), votacao(13, 7, { votacaoSecreta: 'S' }), votacao(14, 7, { descricaoVotacao: 'Emenda nº 1, destacada' })])
  assert.deepEqual(r.map((v) => v.codigoSessaoVotacao), [12])
})

test('lê o placar do e-Cidadania e reconhece página sem consulta', () => {
  const html = '<figure class="grafico-consulta-publica"><footer><span class="contabilizacao-favor">6.856</span> <span class="contabilizacao-contra">7.676</span></footer></figure>'
  assert.deepEqual(lerPlacar(html), { sim: 6856, nao: 7676, aberta: true })
  assert.equal(lerPlacar(html + 'Este texto não é mais passível de votação.')?.aberta, false)
  assert.equal(lerPlacar('<html></html>'), null)
})

test('mínimo de votos e empate', () => {
  const p = (sim: number, nao: number) => situacaoConsulta({ sim, nao, aberta: false })
  assert.deepEqual([p(50, 49), p(50, 50), p(51, 49), situacaoConsulta(null)], ['poucos_votos', 'empate', 'valida', 'sem_consulta'])
})

test('conta conforme e contrário, separa ausência e usa o partido do dia do voto', () => {
  const votos = [voto(1, 'Sim'), voto(2, 'Não', 'BB'), voto(3, 'Abstenção'), voto(4, 'AP'), voto(5, 'Presidente (art. 51 RISF)')]
  const p = montarPainel(
    [votacao(1, 10, { votos }), votacao(2, 20, { dataSessao: '2026-01-01', votos: [voto(1, 'Sim', 'BB')] }), votacao(3, 30, { votos })],
    new Map([[10, { sim: 20, nao: 180, aberta: false }], [20, { sim: 300, nao: 1, aberta: false }], [30, { sim: 1, nao: 0, aberta: false }]]),
    new Map([[1, { partido: 'CC', emExercicio: true }]]),
    new Date('2026-12-22T12:00:00Z'),
    legislatura(57),
  )
  assert.deepEqual(p.geral, { conforme: 2, contrario: 1, abstencao: 1, semVoto: 2, pct: 66.7 })
  const s1 = p.senadores.find((s) => s.codigo === 1)
  assert.deepEqual([s1?.partido, s1?.emExercicio, s1?.conforme, s1?.contrario, s1?.pct], ['CC', true, 1, 1, 50])
  assert.equal(p.senadores.find((s) => s.codigo === 4)?.pct, null)
  assert.deepEqual(p.partidos.map((x) => [x.partido, x.conforme, x.contrario, x.senadores]), [['AA', 0, 1, 1], ['BB', 2, 0, 2]])
  assert.equal(p.cobertura.projetosNaConta, 2)
  assert.equal(p.projetos.find((x) => x.codigo === 30)?.ladoConsulta, null)
})

test('painel: quem está sem partido aparece por extenso, no voto e no cadastro', () => {
  const p = montarPainel(
    [votacao(1, 10, { votos: [voto(1, 'Sim', 'S/Partido'), voto(2, 'Sim', 'AA')] })],
    new Map([[10, { sim: 300, nao: 1, aberta: false }]]),
    new Map([[2, { partido: 'S/Partido', emExercicio: true }]]),
    new Date('2026-12-22T12:00:00Z'),
    legislatura(57),
  )
  assert.deepEqual(p.senadores.map((s) => s.partido), ['Sem partido', 'Sem partido'])
  assert.deepEqual(p.partidos.map((x) => x.partido).sort(), ['AA', 'Sem partido'])
})

test('janelas cobrem a legislatura sem furo e param no fim dela', () => {
  assert.deepEqual(janelas('2027-06-10', legislatura(57)).at(-1), ['2027-01-01', '2027-01-31'])
  assert.deepEqual(janelas('2024-02-10', legislatura(57)), [['2023-02-01', '2023-06-30'], ['2023-07-01', '2023-12-31'], ['2024-01-01', '2024-02-10']])
})

test('rota responde 503 antes do primeiro cálculo', async () => {
  const env = { SENADO_CACHE: { get: async () => null } } as unknown as Env
  assert.equal((await app.request('/api/consulta-publica', {}, env)).status, 503)
})

test('sigla de partido vazia, nula ou "S/Partido" vira "Sem partido"', () => {
  assert.deepEqual(['', null, undefined, ' S/Partido ', ' PSD '].map(nomePartido),
    ['Sem partido', 'Sem partido', 'Sem partido', 'Sem partido', 'PSD'])
})
