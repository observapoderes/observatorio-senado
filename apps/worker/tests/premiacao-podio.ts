/**
 * Emissão complementar do Grande Prêmio: 2º e 3º lugar de uma edição já aprovada.
 * Banco em memória, Chrome falso e nenhum pedido de rede: o serviço de e-mail é simulado.
 *   pnpm --filter worker test:premiacao-podio
 */
import './chrome-falso'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { afterEach, test } from 'node:test'
import Database from 'better-sqlite3'
import { SqliteD1 } from '../src/runtime/node/d1-sqlite'
import { app } from '../src/index'
import type { Env } from '../src/types'
import type { CategoriaApurada, Premiacao, Premiado } from '../src/services/premiacao'
import { assinarCertificado, sha256Hex } from '../src/services/assinatura'
import { dadosDoCertificado, definicaoPorId, emitirPodio, listarCertificados } from '../src/services/premiacao-edicoes'
import type { Certificado, DadosCertificado } from '../src/services/premiacao-edicoes'
import { htmlCertificado, justificativa, nomeArquivo } from '../src/services/certificado'
import { montarEmail } from '../src/services/premiacao-email'

const SEGREDO = 'segredo-de-teste'
const premiado = (posicao: number, cod: string, nome: string, uf: string, ids: number): Premiado => ({
  posicao, senadorCod: cod, nome, partido: 'PXX', uf, idsTotal: ids, valor: ids, mesesAtivos: 45, emExercicio: true,
  indicador: { rotulo: 'Composição do IDS', valor: ids, unidade: 'de 100', detalhe: 'em 45 meses de exercício' },
} as unknown as Premiado)

const ANA = premiado(1, '1', 'Ana Exemplo', 'SC', 76.1)
const BIA = premiado(2, '2', 'Bia Exemplo', 'MT', 71.6)
const CAIO = premiado(3, '3', 'Caio Exemplo', 'PR', 70.6)
const categoria = (id: string, eixo: CategoriaApurada['eixo'], titulo: string, podio: Premiado[], uf?: string) => ({
  id, eixo, titulo, descricao: 'Maior Índice de Desempenho Senatorial.', criterio: 'idsTotal', elegiveis: eixo === 'grande_premio' ? 80 : 3,
  uf, vencedor: podio[0], podio, houveDesempate: false,
}) as unknown as CategoriaApurada

const GP = categoria('grande_premio', 'grande_premio', 'Grande Prêmio', [ANA, BIA, CAIO])
const APURACAO = {
  metodologiaVersao: 'v5.3', apuradoEm: '2026-12-22T23:00:00.000Z',
  categorias: [
    GP,
    categoria('estadual_mt', 'estadual', 'Destaque Mato Grosso', [{ ...BIA, posicao: 1 }], 'MT'),
    categoria('regional_co', 'regional', 'Destaque Centro-Oeste', [{ ...BIA, posicao: 1 }]),
    categoria('estadual_pr', 'estadual', 'Destaque Paraná', [{ ...CAIO, posicao: 1 }], 'PR'),
  ],
} as unknown as Premiacao
const DEF = definicaoPorId('leg57')
const TRATAMENTO: Record<string, string> = { 1: 'Senadora', 2: 'Senadora', 3: 'Senador' }

/** Edição divulgada, com um certificado já enviado para cada vencedor. */
async function preparar(status = 'divulgada', apuracao = APURACAO) {
  const db = new Database(':memory:')
  db.exec(readFileSync(new URL('../src/db/schema.sql', import.meta.url), 'utf8'))
  const env = {
    SENADO_DB: new SqliteD1(db), SENADO_CACHE: { get: async () => null, put: async () => {}, delete: async () => {} },
    ADM_BASE_URL: 'https://adm.exemplo.test', LEGIS_BASE_URL: 'https://legis.exemplo.test', CACHE_TTL: '60',
    ENVIRONMENT: 'production', ADMIN_SECRET: SEGREDO, RESEND_API_KEY: 'chave-de-teste',
  } as unknown as Env
  const pedir = (caminho: string, corpo?: unknown) => app.request(caminho, {
    method: corpo === undefined ? 'GET' : 'POST',
    headers: { 'cf-connecting-ip': '203.0.113.30', 'X-Admin-Secret': SEGREDO, 'Content-Type': 'application/json' },
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
  }, env)
  assert.equal((await pedir('/admin/migrate', {})).status, 200)
  const json = JSON.stringify(apuracao)
  const sha = await sha256Hex(json)
  db.prepare(`INSERT INTO premiacao_edicoes (id, tipo, legislatura, titulo, periodo_inicio, periodo_fim, status, apuracao_json, apuracao_sha256)
    VALUES ('leg57', 'legislatura', 57, ?, ?, ?, ?, ?, ?)`).run(DEF.titulo, DEF.periodo.inicio, DEF.periodo.fim, status, json, sha)
  for (const [i, cat] of apuracao.categorias.entries()) {
    const cod = cat.vencedor.senadorCod
    const codigo = `OS-L57-AAAA-000${i}`
    const dados = JSON.stringify(dadosDoCertificado(DEF, apuracao, sha, cat, TRATAMENTO[cod], codigo, '2026-12-22'))
    db.prepare(`INSERT INTO premiacao_certificados (codigo, edicao_id, categoria_id, senador_cod, dados_json, assinatura, pdf_base64, pdf_sha256,
      emitido_em, email, email_oficial, enviado_em, envios) VALUES (?, 'leg57', ?, ?, ?, ?, 'JVBERg==', ?, '2026-12-22', ?, ?, '2026-12-23T00:00:00.000Z', 1)`)
      .run(codigo, cat.id, cod, dados, await assinarCertificado(SEGREDO, codigo, dados), 'f'.repeat(64), `gabinete${cod}@exemplo.test`, `gabinete${cod}@exemplo.test`)
  }
  const originais = () => JSON.stringify(db.prepare(`SELECT * FROM premiacao_certificados WHERE categoria_id NOT LIKE 'grande_premio:%' ORDER BY codigo`).all())
  const edicao = () => JSON.stringify(db.prepare(`SELECT * FROM premiacao_edicoes`).all())
  return { db, env, pedir, originais, edicao }
}

interface Mensagem { to: string[]; subject: string; text: string; html: string; attachments: { filename: string }[] }
const fetchReal = globalThis.fetch
/** Troca a rede por uma caixa de saída; qualquer outro endereço derruba o teste. */
function caixaDeSaida(falhar = false): Mensagem[] {
  const saida: Mensagem[] = []
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    assert.equal(String(url), 'https://api.resend.com/emails')
    if (falhar) return new Response('fora do ar', { status: 500 })
    saida.push(JSON.parse(String(init.body)))
    return new Response('{}', { status: 200 })
  }) as typeof fetch
  return saida
}
afterEach(() => { globalThis.fetch = fetchReal })

test('emite só o 2º e o 3º lugar do Grande Prêmio, uma vez, e não toca nos existentes', async () => {
  const { db, env, pedir, originais, edicao } = await preparar()
  const antes = originais()
  const edicaoAntes = edicao()

  const r = await (await pedir('/api/premiacao/admin/edicoes/leg57/podio', {})).json() as { emitidos: number; certificados: { categoria: string; nome: string; codigo: string; pdfSha256: string }[] }
  assert.equal(r.emitidos, 2)
  assert.deepEqual(r.certificados.map((c) => `${c.categoria}: ${c.nome}`), ['2º lugar no Grande Prêmio: Bia Exemplo', '3º lugar no Grande Prêmio: Caio Exemplo'])
  for (const c of r.certificados) {
    assert.match(c.codigo, /^OS-L57-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/)
    assert.match(c.pdfSha256, /^[0-9a-f]{64}$/)
  }

  const linhas = db.prepare(`SELECT * FROM premiacao_certificados ORDER BY codigo`).all()
  const outra = await (await pedir('/api/premiacao/admin/edicoes/leg57/podio', {})).json() as { emitidos: number; certificados: { codigo: string }[] }
  assert.equal(outra.emitidos, 0)
  assert.deepEqual(outra.certificados.map((c) => c.codigo), r.certificados.map((c) => c.codigo))
  assert.deepEqual(db.prepare(`SELECT * FROM premiacao_certificados ORDER BY codigo`).all(), linhas)

  // Dois pedidos ao mesmo tempo, em banco limpo: também só um certificado por colocação.
  const limpo = await preparar()
  const juntos = await Promise.all([emitirPodio(limpo.env, 'leg57'), emitirPodio(limpo.env, 'leg57')])
  assert.equal(juntos.flatMap((e) => e.emitidos).length, 2)
  assert.equal((await listarCertificados(limpo.env, 'leg57')).length, 6)

  assert.equal(originais(), antes)
  assert.equal(edicao(), edicaoAntes)
  const [bia] = (await listarCertificados(env, 'leg57')).filter((c) => c.dados.posicao === 2)
  assert.equal(bia.email, 'gabinete2@exemplo.test', 'o destinatário é o que o senador já tinha na edição')
  assert.equal(bia.dados.senador.tratamento, 'Senadora')
})

test('sem aprovação, ou com o resultado guardado alterado, não emite', async () => {
  for (const status of ['rascunho', 'apurada']) {
    const { env } = await preparar(status)
    await assert.rejects(emitirPodio(env, 'leg57'), /depois da aprovação/)
  }
  const { db, env } = await preparar()
  db.prepare(`UPDATE premiacao_edicoes SET apuracao_json = replace(apuracao_json, '71.6', '99.9')`).run()
  await assert.rejects(emitirPodio(env, 'leg57'), /não confere com o hash/)
  assert.equal((await listarCertificados(env, 'leg57')).length, 4)
})

test('a verificação pública diz a colocação, e a de quem venceu continua sem ela', async () => {
  const { env, pedir } = await preparar()
  const { emitidos } = await emitirPodio(env, 'leg57')
  const ver = async (codigo: string) => await (await pedir(`/api/premiacao/verificar/${codigo}`)).json() as Record<string, unknown>
  const [segundo, terceiro, vencedor] = [await ver(emitidos[0]), await ver(emitidos[1]), await ver('OS-L57-AAAA-0000')]
  assert.deepEqual([segundo.situacao, segundo.posicao, terceiro.situacao, terceiro.posicao], ['valido', 2, 'valido', 3])
  assert.equal(vencedor.situacao, 'valido')
  assert.ok(!('posicao' in vencedor))
})

test('enviar pendentes alcança só os certificados novos, uma vez', async () => {
  const { env, pedir, originais } = await preparar()
  const { emitidos } = await emitirPodio(env, 'leg57')
  const antes = originais()
  const saida = caixaDeSaida()
  // Dois pedidos juntos: o segundo não encontra pendente e não manda nada.
  const enviar = () => pedir('/api/premiacao/admin/edicoes/leg57/enviar-pendentes', {})
  await Promise.all([enviar(), enviar()])
  await enviar()

  assert.deepEqual(saida.map((m) => m.to), [['gabinete2@exemplo.test'], ['gabinete3@exemplo.test']])
  assert.deepEqual(saida.map((m) => m.attachments.map((a) => a.filename)), [
    ['certificado-leg57-2-lugar-no-grande-premio-bia-exemplo.pdf'],
    ['certificado-leg57-3-lugar-no-grande-premio-caio-exemplo.pdf'],
  ])
  for (const [i, m] of saida.entries()) {
    assert.doesNotMatch(m.subject, /Reenvio/)
    assert.ok(m.text.includes(emitidos[i]))
    assert.doesNotMatch(m.text + m.html, /OS-L57-AAAA|primeiro lugar/, 'nada dos certificados já enviados')
  }
  assert.match(saida[0].text, /se soma aos já enviados desta edição, que continuam válidos/)
  assert.match(saida[1].text, /se soma ao já enviado desta edição, que continua válido/)
  assert.equal(originais(), antes, 'os certificados já enviados ficam como estavam')
})

test('falha no envio deixa o certificado pendente e não marca os outros', async () => {
  const { env, pedir, originais } = await preparar()
  await emitirPodio(env, 'leg57')
  const antes = originais()
  caixaDeSaida(true)
  const r = await (await pedir('/api/premiacao/admin/edicoes/leg57/enviar-pendentes', {})).json() as { enviados: number; falhas: number }
  assert.deepEqual([r.enviados, r.falhas], [0, 2])
  assert.equal((await listarCertificados(env, 'leg57')).filter((c) => !c.enviadoEm).length, 2)
  assert.equal(originais(), antes)
})

test('prévia e envio a um senador levam só o pendente; códigos escolhidos valem para outro endereço', async () => {
  const { env, pedir, originais } = await preparar()
  const { emitidos: [codigo] } = await emitirPodio(env, 'leg57')
  const antes = originais()
  const saida = caixaDeSaida()
  // O painel antigo manda reenvio=1 porque o senador já recebeu outro: a prévia não chama de reenvio o que é novo.
  const previa = await (await pedir('/api/premiacao/admin/edicoes/leg57/email-previa?senador=2&reenvio=1')).json() as { assunto: string; anexos: string[]; para: string }
  assert.equal(previa.assunto, 'Prêmio Observatório do Senado: 57ª Legislatura (2023–2027): certificado de segundo lugar no Grande Prêmio')
  assert.deepEqual(previa.anexos, ['certificado-leg57-2-lugar-no-grande-premio-bia-exemplo.pdf'])

  await pedir('/api/premiacao/admin/edicoes/leg57/enviar', { senadorCod: '2', paraTeste: 'teste@exemplo.test' })
  assert.match(saida[0].subject, /^\[TESTE\] /)
  assert.equal(saida[0].attachments.length, 1)
  assert.equal((await listarCertificados(env, 'leg57')).find((c) => c.codigo === codigo)!.enviadoEm, null, 'teste não conta como envio')

  await pedir('/api/premiacao/admin/edicoes/leg57/enviar', { senadorCod: '2' })
  await pedir('/api/premiacao/admin/edicoes/leg57/enviar', { senadorCod: '2', codigos: [codigo], para: 'chefia@exemplo.test', reenvio: false })
  assert.deepEqual(saida.slice(1).map((m) => [m.to[0], m.attachments.length, m.subject.startsWith('Reenvio')]), [['gabinete2@exemplo.test', 1, false], ['chefia@exemplo.test', 1, false]])
  const novo = (await listarCertificados(env, 'leg57')).find((c) => c.codigo === codigo)!
  assert.deepEqual([novo.envios, novo.email], [2, 'gabinete2@exemplo.test'])

  // Código de outro senador, lista vazia e endereço inválido são recusados sem enviar nada.
  for (const corpo of [{ codigos: ['OS-L57-AAAA-0000'] }, { codigos: [] }, { codigos: [codigo], para: 'sem-arroba' }]) {
    assert.equal((await pedir('/api/premiacao/admin/edicoes/leg57/enviar', { senadorCod: '2', ...corpo })).status, 400)
  }
  assert.equal(saida.length, 3)
  assert.equal(originais(), antes)
})

const dados = (p: Premiado, cat = GP): DadosCertificado =>
  dadosDoCertificado(DEF, APURACAO, 'a'.repeat(64), cat, TRATAMENTO[p.senadorCod], 'OS-L57-7K3M-Q9XA', '2026-12-27', p)
const cert = (d: DadosCertificado) => ({ codigo: d.codigo, dados: d }) as Certificado

test('o certificado diz a colocação e não parece o de quem venceu', async () => {
  const html = await htmlCertificado(dados(BIA))
  assert.match(html, /<p>por ter obtido o<\/p>\s*<p class="categoria">2º lugar no Grande Prêmio<\/p>/)
  assert.doesNotMatch(html, /primeiro lugar|<p class="categoria">Grande Prêmio</)
  assert.match(await htmlCertificado(dados(CAIO)), /<p class="categoria">3º lugar no Grande Prêmio<\/p>/)
  assert.equal(justificativa(dados(BIA)), 'Segundo maior Índice de Desempenho Senatorial de 71,6 em 100 entre 80 concorrentes de todo o Senado, em 45 meses de exercício.')
  assert.match(justificativa(dados(CAIO)), /^Terceiro maior Índice/)
  assert.match(nomeArquivo(dados(CAIO)), /-3-lugar-no-grande-premio-/)

  const primeiro = await htmlCertificado(dados(ANA))
  assert.match(primeiro, /<p>pelo primeiro lugar na categoria<\/p>\s*<p class="categoria">Grande Prêmio<\/p>/)
  assert.ok(!('posicao' in dados(ANA)))
})

test('o e-mail diz a colocação no texto e no HTML, e o reenvio de todos separa vitória de pódio', () => {
  const so = montarEmail([cert(dados(BIA))])
  for (const corpo of [so.texto, so.html]) {
    assert.match(corpo, /Vossa Excelência obteve o segundo lugar na categoria Grande Prêmio do /)
    assert.match(corpo, /2º lugar no Grande Prêmio/)
    assert.doesNotMatch(corpo, /primeiro lugar|já enviado/)
  }
  assert.match(so.texto, /^Excelentíssima Senhora Senadora Bia Exemplo,/)
  assert.match(montarEmail([cert(dados(CAIO))]).texto, /^Excelentíssimo Senhor Senador Caio Exemplo,\n\n.*obteve o terceiro lugar na categoria Grande Prêmio do /)

  const vitoria = dados({ ...BIA, posicao: 1 }, APURACAO.categorias[1])
  assert.match(montarEmail([cert(vitoria), cert(dados(BIA))]).texto, /obteve o primeiro lugar em uma categoria e o segundo lugar na categoria Grande Prêmio do /)
  assert.match(montarEmail([cert(vitoria), cert(vitoria), cert(dados(BIA))]).texto, /obteve o primeiro lugar em 2 categorias e o segundo lugar/)
})
