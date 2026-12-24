import assert from 'node:assert/strict'
import { test } from 'node:test'
import { legislatura } from '../src/services/legislatura'
import { contarPronunciamentos, estavaPresente, getRawDimensions, urlPronunciamentos } from '../src/services/legis'
import { snapshotsComparaveis } from '../src/services/newsletter-data'
import type { Env, IdsScore } from '../src/types'

const item = (codigo: string, data: string) => ({ CodigoPronunciamento: codigo, DataPronunciamento: data })
const CAMINHO = ['DiscursosParlamentar', 'Parlamentar', 'Pronunciamentos', 'Pronunciamento']
const resposta = (itens: unknown) => ({ DiscursosParlamentar: { Parlamentar: { Pronunciamentos: { Pronunciamento: itens } } } })

test('a consulta usa dataInicio: com outro nome a API ignora o filtro sem avisar', () => {
  const u = new URL(urlPronunciamentos('https://legis.test', '825', 'apartes', 2025))
  assert.equal(u.pathname, '/senador/825/apartes.json')
  assert.deepEqual(Object.fromEntries(u.searchParams), { dataInicio: '20250101', dataFim: '20251231' })
})

test('conta cada pronunciamento uma vez e só dentro da janela', () => {
  const leg57 = (d: string) => d >= '2023-02-01'
  const respostas = [
    resposta([item('1', '2003-03-14'), item('2', '2023-01-31'), item('3', '2023-02-01')]),
    resposta([item('3', '2023-02-01'), item('4', '2024-05-10')]),
    resposta(item('5', '2025-05-10')), // um só item vem como objeto
    { DiscursosParlamentar: { Parlamentar: {} } },
  ]
  assert.equal(contarPronunciamentos(respostas, CAMINHO, leg57), 3)
  assert.equal(contarPronunciamentos(respostas, CAMINHO, (d) => d.startsWith('2024')), 1)
})

test('falha na fonte de discursos interrompe a apuração em vez de virar zero', async () => {
  const env = { LEGIS_BASE_URL: 'https://legis.test', SENADO_CACHE: { get: async () => null, put: async () => undefined } } as unknown as Env
  const original = globalThis.fetch
  globalThis.fetch = (async (input) => {
    const u = String(input)
    if (u.includes('/discursos')) return new Response('', { status: 404 })
    return u.includes('/processo') ? Response.json([]) : Response.json({})
  }) as typeof fetch
  try { await assert.rejects(getRawDimensions(env, '1', legislatura(57)), /falha ao coletar discursos de 1/) }
  finally { globalThis.fetch = original }
})

test('ranking anterior à correção não gera subida nem queda', () => {
  const s = [{ metodologiaVersao: 'v5' }] as IdsScore[]
  assert.equal(snapshotsComparaveis(s, s, '2026-12-20T12:35:02Z'), false)
  assert.equal(snapshotsComparaveis(s, s, '2026-12-22T10:44:39.772Z'), false, 'antes da correção da presença')
  assert.equal(snapshotsComparaveis(s, s, '2026-12-27T03:00:00Z'), true)
})

test('presença: vale o voto, a abstenção, a presidência da sessão e estar presente sem votar', () => {
  for (const [sigla, descricao] of [
    ['Votou', ''], ['Sim', ''], ['Não', ''], ['Abstenção', ''], ['Presidente (art. 51 RISF)', ''],
    ['P-NRV', 'Presente – Não registrou voto'], ['P-OD', 'Presente (obstrução declarada)'],
  ]) assert.equal(estavaPresente(sigla, descricao), true, sigla)
  for (const [sigla, descricao] of [
    ['AP', 'Atividade parlamentar'], ['MIS', 'Missão da Casa no País/exterior'], ['LS', 'Licença saúde'], ['LP', 'Licença Particular'],
    ['NCom', 'Não Compareceu'], ['NA', 'Dispositivo não citado'], ['', ''],
  ]) assert.equal(estavaPresente(sigla, descricao), false, sigla)
})
