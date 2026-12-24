import { test } from 'node:test'
import assert from 'node:assert/strict'
import { edicoesDoBuild, lerEdicoesDivulgadas } from './premio-build'

const edicao = (id: string) => ({ edicao: { id, titulo: 'Edição de teste' }, apuracao: { apuradoEm: '2026-12-22T00:00:00Z', categorias: [] } })

test('edições lidas no build: lista vazia vale, resposta sem lista derruba', () => {
  assert.deepEqual(lerEdicoesDivulgadas({ edicoes: [] }), [])
  assert.equal(lerEdicoesDivulgadas({ edicoes: [edicao('leg57')] })[0].edicao.id, 'leg57')
  assert.throws(() => lerEdicoesDivulgadas({ error: 'legislatura não encontrada' }), /sem a lista de edições/)
  assert.throws(() => lerEdicoesDivulgadas(null), /sem a lista de edições/)
})

test('edições lidas no build: um pedido por legislatura, e API com erro ou fora do ar interrompe o build', async (t) => {
  const original = globalThis.fetch
  t.after(() => {
    globalThis.fetch = original
  })
  const pedidos: string[] = []
  globalThis.fetch = (async (alvo: string | URL | Request) => {
    const url = String(alvo)
    pedidos.push(url)
    if (url.includes('legislatura=901')) return new Response(JSON.stringify({ edicoes: [edicao('leg901')] }), { status: 200 })
    if (url.includes('legislatura=902')) return new Response('{"error":"legislatura não encontrada"}', { status: 404 })
    if (url.includes('legislatura=903')) return new Response('<html>', { status: 200 })
    throw new Error('fetch failed')
  }) as typeof fetch

  const [a, b] = await Promise.all([edicoesDoBuild(901), edicoesDoBuild(901)])
  assert.equal(a, b)
  assert.equal(a[0].edicao.id, 'leg901')
  assert.equal(pedidos.filter((p) => p.includes('legislatura=901')).length, 1, 'uma leitura por legislatura')
  assert.match(pedidos[0], /\/api\/premiacao\/edicoes\?legislatura=901&build=\d+$/)
  await assert.rejects(edicoesDoBuild(902), /Build interrompido: .*respondeu 404/)
  await assert.rejects(edicoesDoBuild(903), /Build interrompido: .*veio inválida/)
  await assert.rejects(edicoesDoBuild(904), /Build interrompido: .*não respondeu \(fetch failed\)/)
})
