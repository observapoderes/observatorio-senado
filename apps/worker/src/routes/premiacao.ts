import { Hono } from 'hono'
import type { Env } from '../types'
import {
  apurarPremiacao,
  getSnapshotFixado,
  setSnapshotFixado,
  PremiacaoIndisponivel,
  concorrentesAPartirDe,
  reguaLegislatura,
  MESES_MIN_VITORIA,
  REGIOES,
  DIVULGAR_RESULTADO,
} from '../services/premiacao'
import type { Premiacao } from '../services/premiacao'
import { listSnapshots } from '../services/ranking'
import { getEleitoEm } from '../services/legis'
import { anotarScores, compararPorIds } from '../services/posicao'
import { montarCsv } from '../services/ranking-csv'
import { idEdicao, legislatura as legislaturaDe, legislaturaCorrente, notaAPartirDe, hojeBrasilia, reguaVigente } from '../services/legislatura'
import {
  EdicaoInvalida,
  aprovarEdicao,
  cancelarAprovacao,
  criarEdicao,
  definirDivulgacao,
  definirEmail,
  edicaoDivulgada,
  edicoesPossiveis,
  emitirPodio,
  iniciarApuracao,
  lerPdf,
  listarCertificados,
  listarEdicoes,
  normalizarCodigo,
  obterCertificado,
  obterEdicao,
  obterScores,
  revogarCertificado,
  tituloDoReconhecimento,
  verificarCertificado,
} from '../services/premiacao-edicoes'
import type { Certificado } from '../services/premiacao-edicoes'
import { nomeArquivo, pdfDoCertificado, pdfParaGrafica } from '../services/certificado'
import { pdfDeConferencia } from '../services/certificado-conferencia'
import { enviarCertificados, previaEmail } from '../services/premiacao-email'
import { enviarMinutaTeste, minutaEmail, pdfDeMinuta, prontidaoDaEdicao } from '../services/premiacao-minuta'
import { pseudonimo } from '../services/assinatura'
import { contarEventos, registrarEvento, ipDoPedido } from '../services/rate-limit'
import { ehAdmin, exigirAdmin } from '../services/admin'

const premiacao = new Hono<{ Bindings: Env }>()

/** A legislatura tem snapshot do ranking ou edição do prêmio no banco. */
async function legislaturaComDado(env: Env, numero: number): Promise<boolean> {
  if ((await listSnapshots(env, numero).catch(() => [])).length > 0) return true
  const row = await env.SENADO_DB.prepare(`SELECT 1 AS ok FROM premiacao_edicoes WHERE legislatura = ? LIMIT 1`)
    .bind(numero).first<{ ok: number }>().catch(() => null)
  return !!row
}

/**
 * Legislatura de um pedido público: `?legislatura=N`, ou a corrente sem parâmetro.
 * Número inválido, futuro ou anterior sem dado dá `null` (404).
 */
async function legislaturaPublica(c: { env: Env; req: { query: (k: string) => string | undefined } }): Promise<number | null> {
  const corrente = legislaturaCorrente(c.env).numero
  const q = c.req.query('legislatura')
  if (q === undefined || q === '') return corrente
  if (!/^\d{1,4}$/.test(q)) return null
  const n = Number(q)
  if (n < 57 || n > corrente) return null
  if (n < corrente && !(await legislaturaComDado(c.env, n))) return null
  return n
}

/**
 * Legislatura de um pedido do admin: `?legislatura=N` ou, sem parâmetro, a mais
 * antiga cujo prêmio ainda não foi divulgado (a 57ª até sair o resultado dela),
 * limitada à corrente. Não depende do relógio além desse teto.
 */
async function legislaturaDoAdmin(c: { env: Env; req: { query: (k: string) => string | undefined } }): Promise<number | null> {
  const corrente = legislaturaCorrente(c.env).numero
  const q = c.req.query('legislatura')
  if (q !== undefined && q !== '') {
    if (!/^\d{1,4}$/.test(q)) return null
    const n = Number(q)
    return n >= 57 && n <= corrente ? n : null
  }
  const { results } = await c.env.SENADO_DB.prepare(`SELECT legislatura FROM premiacao_edicoes WHERE id = 'leg' || legislatura AND status = 'divulgada'`)
    .all<{ legislatura: number }>().catch(() => ({ results: [] as { legislatura: number }[] }))
  const divulgadas = new Set((results ?? []).map((r) => r.legislatura))
  let n = 57
  while (n < corrente && divulgadas.has(n)) n++
  return n
}

const SEM_LEGISLATURA = { error: 'legislatura não encontrada' }

/**
 * Corrente ainda sem prêmio apurável: sem nota (fase de registros) ou sem ninguém
 * com 24 meses. É um estado normal, não erro: 200 com o motivo e as datas.
 */
function estadoSemPremio(env: Env, numero: number, motivo: 'sem_nota' | 'sem_concorrentes') {
  const leg = legislaturaDe(numero)
  return {
    edicao: idEdicao(leg),
    legislatura: numero,
    divulgado: false,
    motivo,
    notaAPartirDe: notaAPartirDe(leg),
    concorrentesAPartirDe: concorrentesAPartirDe(leg),
    rankingDe: null,
    mesesParaConcorrer: MESES_MIN_VITORIA,
    coorte: null,
    categorias: [] as unknown[],
  }
}


/**
 * Versão pública enquanto o resultado não é divulgado: categorias e tamanho
 * da coorte, sem vencedor, pódio nem snapshot que identifique a apuração.
 */
function semResultado(p: Premiacao) {
  return {
    edicao: p.edicao,
    legislatura: p.legislatura,
    divulgado: false,
    ...situacaoDoRanking(p),
    coorte: p.coorte,
    categorias: p.categorias.map((cat) => ({
      id: cat.id,
      eixo: cat.eixo,
      titulo: cat.titulo,
      descricao: cat.descricao,
      criterio: cat.criterio,
      peso: cat.peso,
      regiao: cat.regiao,
      uf: cat.uf,
      ufs: cat.ufs,
      elegiveis: cat.elegiveis,
    })),
  }
}

/** De que data é o ranking usado e quantos meses o site exige hoje para concorrer (o ranking fixado pode ser mais antigo). */
const situacaoDoRanking = (r: { snapshot?: string | null } | undefined | null) => ({
  rankingDe: r?.snapshot ?? null,
  mesesParaConcorrer: MESES_MIN_VITORIA,
})

premiacao.get('/', async (c) => {
  const numero = await legislaturaPublica(c)
  if (numero === null) return c.json(SEM_LEGISLATURA, 404)
  const cacheado = 'public, max-age=300, stale-while-revalidate=3600'
  try {
    // Edição da legislatura aprovada e divulgada pelo admin: vale o resultado travado.
    const divulgada = await edicaoDivulgada(c.env, idEdicao(legislaturaDe(numero))).catch(() => null)
    if (divulgada) {
      return c.json({ ...divulgada.apuracao, ...situacaoDoRanking(divulgada.apuracao as { snapshot?: string }), divulgado: true }, 200, {
        'Cache-Control': cacheado,
      })
    }
    const resultado = await apurarPremiacao(c.env, numero)
    if (!DIVULGAR_RESULTADO) {
      // O admin vê a apuração completa; a resposta não pode ir para cache compartilhado.
      if (await ehAdmin(c)) {
        return c.json({ ...resultado, ...situacaoDoRanking(resultado), divulgado: false }, 200, {
          'Cache-Control': 'private, no-store',
          Vary: 'X-Admin-Secret',
        })
      }
      return c.json(semResultado(resultado), 200, { 'Cache-Control': cacheado, Vary: 'X-Admin-Secret' })
    }
    // Resultado congelado não muda até alguém repinar: pode cachear por mais tempo.
    return c.json({ ...resultado, ...situacaoDoRanking(resultado), divulgado: true }, 200, { 'Cache-Control': cacheado })
  } catch (err) {
    if (err instanceof PremiacaoIndisponivel) {
      const corrente = legislaturaCorrente(c.env)
      if (numero === corrente.numero) {
        const publicaNota = reguaVigente(corrente, hojeBrasilia(c.env)).publicaNota
        if (err.motivo === 'snapshot_sem_nota' || (err.motivo === 'sem_snapshot' && !publicaNota)) {
          return c.json(estadoSemPremio(c.env, numero, 'sem_nota'), 200, { 'Cache-Control': cacheado })
        }
        if (err.motivo === 'sem_elegiveis') {
          return c.json(estadoSemPremio(c.env, numero, 'sem_concorrentes'), 200, { 'Cache-Control': cacheado })
        }
      } else if (err.motivo === 'sem_snapshot') {
        return c.json(SEM_LEGISLATURA, 404)
      }
      // 503: a apuração recusa em vez de publicar prêmio sobre dado parcial.
      return c.json(
        { error: 'premiacao indisponivel', motivo: err.motivo, detalhe: err.detalhe },
        503,
      )
    }
    // Rota pública: o detalhe do erro pode trazer caminhos do servidor.
    console.error('[premiacao] erro:', err)
    return c.json({ error: 'apuracao falhou' }, 500)
  }
})

/** Metadados estáveis: regiões, piso de sanidade e snapshot em uso. */
premiacao.get('/meta', async (c) => {
  const numero = await legislaturaPublica(c)
  if (numero === null) return c.json(SEM_LEGISLATURA, 404)
  const fixado = await getSnapshotFixado(c.env, numero)
  return c.json(
    {
      edicao: idEdicao(legislaturaDe(numero)),
      legislatura: numero,
      divulgado: DIVULGAR_RESULTADO,
      congelado: fixado !== null,
      snapshot: fixado,
      mesesMinimosVitoria: MESES_MIN_VITORIA,
      minLinhasSnapshot: reguaLegislatura(numero).minLinhas,
      regioes: Object.entries(REGIOES).map(([id, r]) => ({
        id,
        nome: r.nome,
        ufs: r.ufs,
      })),
    },
    200,
    { 'Cache-Control': 'public, max-age=300, stale-while-revalidate=3600' },
  )
})

/** Admin: lista snapshots disponíveis para congelar (`?legislatura=N`; sem ele, a do prêmio em aberto). */
premiacao.get('/snapshots', exigirAdmin, async (c) => {
  const numero = await legislaturaDoAdmin(c)
  if (numero === null) return c.json(SEM_LEGISLATURA, 404)
  const piso = reguaLegislatura(numero).minLinhas
  const snapshots = await listSnapshots(c.env, numero)
  const fixado = await getSnapshotFixado(c.env, numero)
  return c.json({
    legislatura: numero,
    fixado,
    minLinhasSnapshot: piso,
    snapshots: snapshots.map((s) => ({
      ...s,
      apto: s.total >= piso,
      emUso: s.computedAt === fixado,
    })),
  })
})

/**
 * Admin: fixa o snapshot da apuração.
 *
 * Sem `computed_at`, congela o snapshot mais recente que passe no piso de
 * sanidade. Recusa snapshots inexistentes ou truncados — é exatamente o caso
 * que o piso existe para barrar.
 */
premiacao.post('/congelar', exigirAdmin, async (c) => {
  const numero = await legislaturaDoAdmin(c)
  if (numero === null) return c.json(SEM_LEGISLATURA, 404)
  const piso = reguaLegislatura(numero).minLinhas
  const snapshots = await listSnapshots(c.env, numero)
  if (snapshots.length === 0) {
    return c.json({ error: 'nenhum snapshot disponível' }, 503)
  }

  const pedido = c.req.query('computed_at')
  const alvo = pedido
    ? snapshots.find((s) => s.computedAt === pedido)
    : snapshots.find((s) => s.total >= piso)

  if (!alvo) {
    return c.json(
      {
        error: pedido
          ? `snapshot ${pedido} não existe`
          : `nenhum snapshot com ao menos ${piso} linhas`,
        disponiveis: snapshots.slice(0, 10),
      },
      404,
    )
  }

  if (alvo.total < piso) {
    return c.json(
      {
        error: 'snapshot incompleto',
        detalhe: `${alvo.computedAt} tem ${alvo.total} linhas, mínimo ${piso}`,
      },
      422,
    )
  }

  await setSnapshotFixado(c.env, alvo.computedAt, numero)
  return c.json({ ok: true, congelado: true, legislatura: numero, snapshot: alvo.computedAt, total: alvo.total })
})

/** Admin: volta a apurar sobre o snapshot mais recente. */
premiacao.post('/descongelar', exigirAdmin, async (c) => {
  const numero = await legislaturaDoAdmin(c)
  if (numero === null) return c.json(SEM_LEGISLATURA, 404)
  await setSnapshotFixado(c.env, null, numero)
  return c.json({ ok: true, congelado: false, legislatura: numero })
})


// ─── Verificação pública de certificados ────────────────────────────────────

const LIMITE_VERIFICACOES_HORA = 60

/** Conferência por código. Limitada por IP para não virar oráculo de força bruta. */
premiacao.get('/verificar/:codigo', async (c) => {
  const bucket = `verificar:${await pseudonimo(c.env.ADMIN_SECRET, ipDoPedido(c))}`
  if ((await contarEventos(c.env, bucket, 60 * 60 * 1000)) >= LIMITE_VERIFICACOES_HORA) {
    return c.json({ error: 'muitas consultas; tente de novo em uma hora' }, 429)
  }
  await registrarEvento(c.env, bucket)
  const v = await verificarCertificado(c.env, c.req.param('codigo'))
  if (!v) return c.json({ error: 'certificado não encontrado' }, 404, { 'Cache-Control': 'no-store' })
  return c.json(v, 200, { 'Cache-Control': 'no-store' })
})

/**
 * PDF de um certificado emitido. Só serve o arquivo já
 * emitido: uma requisição pública nunca dispara o Chrome.
 */
premiacao.get('/certificado/:codigo/pdf', async (c) => {
  const bucket = `verificar:${await pseudonimo(c.env.ADMIN_SECRET, ipDoPedido(c))}`
  if ((await contarEventos(c.env, bucket, 60 * 60 * 1000)) >= LIMITE_VERIFICACOES_HORA) {
    return c.json({ error: 'muitas consultas; tente de novo em uma hora' }, 429)
  }
  await registrarEvento(c.env, bucket)
  const codigo = normalizarCodigo(c.req.param('codigo'))
  const cert = await obterCertificado(c.env, codigo)
  const pdf = cert ? await lerPdf(c.env, codigo) : null
  if (!cert || !pdf) return c.json({ error: 'certificado não encontrado' }, 404)
  return c.body(new Uint8Array(pdf), 200, {
    'Content-Type': 'application/pdf',
    'Content-Disposition': `inline; filename="${nomeArquivo(cert.dados)}"`,
    'Cache-Control': 'public, max-age=86400',
  })
})

/** Resultados públicos: só as edições divulgadas. */
premiacao.get('/edicoes', async (c) => {
  const numero = await legislaturaPublica(c)
  if (numero === null) return c.json(SEM_LEGISLATURA, 404)
  const todas = await listarEdicoes(c.env).catch(() => [])
  const divulgadas = await Promise.all(
    todas.filter((e) => e.status === 'divulgada' && e.legislatura === numero).map((e) => edicaoDivulgada(c.env, e.id)),
  )
  return c.json(
    { edicoes: divulgadas.filter(Boolean) },
    200,
    { 'Cache-Control': 'public, max-age=300, stale-while-revalidate=3600' },
  )
})

/**
 * GET /api/premiacao/edicoes/:id/ranking.csv: a planilha do resultado de uma edição divulgada. Traz o
 * ranking do período da edição, o mesmo que a apuração usou, com as colunas de /api/ranking.csv. Não
 * muda depois da aprovação; sem divulgação, não existe.
 */
premiacao.get('/edicoes/:id/ranking.csv', async (c) => {
  const id = c.req.param('id')
  const divulgada = await edicaoDivulgada(c.env, id).catch(() => null)
  const scores = divulgada ? await obterScores(c.env, id) : null
  if (!divulgada || !scores) return c.json({ error: 'resultado não divulgado' }, 404)
  const { edicao, apuracao } = divulgada
  const eleitoEm = await getEleitoEm(c.env, legislaturaDe(edicao.legislatura)).catch(() => new Map<string, number>())
  const todos = anotarScores(scores, eleitoEm, apuracao.coorte.mesesMinimosVitoria)
  const ordenados = [
    ...todos.filter((s) => s.posicao !== null).sort((a, b) => a.posicao! - b.posicao!),
    ...todos.filter((s) => s.posicao === null).sort(compararPorIds),
  ]
  const corpo = montarCsv(ordenados, { computedAt: apuracao.apuradoEm ?? null, metodologiaVersao: apuracao.metodologiaVersao ?? null })
  return c.body(corpo, 200, {
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename="premio-${edicao.id}.csv"`,
    'Cache-Control': 'public, max-age=300, stale-while-revalidate=3600',
  })
})

// ─── Admin: edições, apuração, aprovação e certificados ─────────────────────

const admin = new Hono<{ Bindings: Env }>()

admin.use('*', exigirAdmin)

admin.onError((err, c) => {
  if (err instanceof EdicaoInvalida || err instanceof PremiacaoIndisponivel) {
    return c.json({ error: err.message }, 400)
  }
  console.error('[premiacao/admin]', err)
  return c.json({ error: (err as Error).message ?? String(err) }, 500)
})

/** Certificado sem o PDF, agrupado por senador para a tela de envio. */
function porSenador(certs: Certificado[]) {
  const grupos = new Map<string, Certificado[]>()
  for (const cert of certs) {
    const g = grupos.get(cert.senadorCod) ?? []
    g.push(cert)
    grupos.set(cert.senadorCod, g)
  }
  return [...grupos.entries()].map(([senadorCod, lista]) => ({
    senadorCod,
    nome: lista[0].dados.senador.nome,
    tratamento: lista[0].dados.senador.tratamento,
    partido: lista[0].dados.senador.partido,
    uf: lista[0].dados.senador.uf,
    email: lista.find((x) => x.email)?.email ?? null,
    emailOficial: lista[0].emailOficial,
    certificados: lista.map((x) => ({
      codigo: x.codigo,
      categoriaId: x.categoriaId,
      categoria: tituloDoReconhecimento(x.dados),
      eixo: x.dados.categoria.eixo,
      pdfGerado: x.pdfGerado,
      pdfSha256: x.pdfSha256,
      enviadoEm: x.enviadoEm,
      envios: x.envios,
      envioErro: x.envioErro,
      revogadoEm: x.revogadoEm,
      motivoRevogacao: x.motivoRevogacao,
    })),
  }))
}

admin.get('/edicoes', async (c) => {
  const criadas = await listarEdicoes(c.env)
  const ids = new Set(criadas.map((e) => e.id))
  return c.json({
    edicoes: criadas,
    possiveis: (await edicoesPossiveis(c.env))
      .filter((d) => !ids.has(d.id))
      .map((d) => ({ id: d.id, tipo: d.tipo, titulo: d.titulo, periodo: d.periodo })),
  })
})

admin.post('/edicoes', async (c) => {
  const { id } = await c.req.json<{ id?: string }>()
  if (!id) return c.json({ error: 'id obrigatório' }, 400)
  return c.json({ edicao: await criarEdicao(c.env, id) })
})

admin.get('/edicoes/:id', async (c) => {
  const r = await obterEdicao(c.env, c.req.param('id'))
  if (!r) return c.json({ error: 'edição não existe' }, 404)
  return c.json({
    ...r,
    // Nenhuma edição é apurada sobre ranking guardado: todas recalculam até a data oficial.
    snapshots: [],
    senadores: porSenador(await listarCertificados(c.env, r.edicao.id)),
    // A tela da edição não depende da fonte do Senado: se a prontidão falhar, vem sem ela.
    prontidao: await prontidaoDaEdicao(c.env, r.edicao, r.apuracao).catch(() => null),
  })
})

/** Minuta do e-mail com os vencedores da apuração atual (edição ainda não aprovada). */
admin.get('/edicoes/:id/minuta', async (c) => {
  return c.json(await minutaEmail(c.env, c.req.param('id'), c.req.query('senador') || undefined))
})

/** Certificado de amostra: arte real, marcado como sem validade, código inexistente. */
admin.get('/edicoes/:id/minuta/certificado', async (c) => {
  const { pdf, nome } = await pdfDeMinuta(
    c.env, c.req.param('id'), c.req.query('senador') || undefined, c.req.query('categoria') || undefined,
  )
  return c.body(new Uint8Array(pdf), 200, {
    'Content-Type': 'application/pdf',
    'Content-Disposition': `inline; filename="${nome}"`,
    'Cache-Control': 'no-store',
  })
})

/** Envia a minuta só ao e-mail do admin. */
admin.post('/edicoes/:id/minuta/teste', async (c) => {
  const body = await c.req.json<{ senadorCod?: string }>().catch(() => ({} as { senadorCod?: string }))
  const r = await enviarMinutaTeste(c.env, c.req.param('id'), body.senadorCod || undefined)
  return c.json(r, r.ok ? 200 : 502)
})

/** Ranking completo do período usado na apuração, para auditoria. */
admin.get('/edicoes/:id/scores', async (c) => {
  const scores = await obterScores(c.env, c.req.param('id'))
  if (!scores) return c.json({ error: 'edição sem apuração' }, 404)
  return c.json({ scores })
})

admin.post('/edicoes/:id/apurar', async (c) => {
  return c.json({ edicao: await iniciarApuracao(c.env, c.req.param('id')) })
})

admin.post('/edicoes/:id/aprovar', async (c) => {
  const edicao = await aprovarEdicao(c.env, c.req.param('id'))
  // Emite os PDFs em segundo plano: o hash fica fixo antes do primeiro envio.
  void (async () => {
    for (const cert of await listarCertificados(c.env, edicao.id)) {
      await pdfDoCertificado(c.env, cert.codigo).catch((err) =>
        console.error(`[premiacao] PDF ${cert.codigo} falhou:`, err),
      )
    }
  })()
  return c.json({ edicao })
})

/**
 * Certificados do 2º e do 3º lugar do Grande Prêmio, com os PDFs. Repetir não emite
 * de novo; só completa o PDF que faltar. Nenhum e-mail sai aqui.
 */
admin.post('/edicoes/:id/podio', async (c) => {
  const id = c.req.param('id')
  const { emitidos, existentes } = await emitirPodio(c.env, id)
  for (const codigo of [...emitidos, ...existentes]) await pdfDoCertificado(c.env, codigo)
  const certificados = (await listarCertificados(c.env, id))
    .filter((x) => x.dados.posicao)
    .map((x) => ({
      codigo: x.codigo,
      senadorCod: x.senadorCod,
      nome: x.dados.senador.nome,
      categoria: tituloDoReconhecimento(x.dados),
      pdfSha256: x.pdfSha256,
      novo: emitidos.includes(x.codigo),
      enviadoEm: x.enviadoEm,
    }))
  return c.json({ emitidos: emitidos.length, certificados })
})

admin.post('/edicoes/:id/cancelar-aprovacao', async (c) => {
  return c.json({ edicao: await cancelarAprovacao(c.env, c.req.param('id')) })
})

admin.post('/edicoes/:id/divulgar', async (c) => {
  const { divulgar } = await c.req.json<{ divulgar?: boolean }>()
  return c.json({ edicao: await definirDivulgacao(c.env, c.req.param('id'), divulgar !== false) })
})

admin.post('/edicoes/:id/email', async (c) => {
  const { senadorCod, email } = await c.req.json<{ senadorCod?: string; email?: string }>()
  if (!senadorCod) return c.json({ error: 'senadorCod obrigatório' }, 400)
  const n = await definirEmail(c.env, c.req.param('id'), senadorCod, email ?? '')
  return c.json({ ok: true, atualizados: n })
})

admin.get('/edicoes/:id/email-previa', async (c) => {
  const senadorCod = c.req.query('senador')
  if (!senadorCod) return c.json({ error: 'senador obrigatório' }, 400)
  const p = await previaEmail(c.env, c.req.param('id'), senadorCod, {
    mensagem: c.req.query('mensagem') ?? undefined,
    reenvio: c.req.query('reenvio') === '1',
    codigos: c.req.queries('codigo'),
  })
  if (!p) return c.json({ error: 'sem certificados válidos para este senador' }, 404)
  return c.json(p)
})

admin.post('/edicoes/:id/enviar', async (c) => {
  const body = await c.req.json<{
    senadorCod?: string; mensagem?: string; paraTeste?: string; codigos?: string[]; para?: string; reenvio?: boolean
  }>()
  if (!body.senadorCod) return c.json({ error: 'senadorCod obrigatório' }, 400)
  const r = await enviarCertificados(c.env, c.req.param('id'), body.senadorCod, {
    mensagem: body.mensagem,
    paraTeste: body.paraTeste?.trim() || undefined,
    codigos: body.codigos,
    para: body.para?.trim() || undefined,
    reenvio: body.reenvio,
  })
  return c.json(r, r.ok ? 200 : 502)
})

/** Envia só os certificados que ainda não saíram, a quem tem e-mail definido. Um por vez. */
admin.post('/edicoes/:id/enviar-pendentes', async (c) => {
  const body = await c.req.json<{ mensagem?: string }>().catch(() => ({} as { mensagem?: string }))
  const id = c.req.param('id')
  const grupos = porSenador(await listarCertificados(c.env, id)).filter(
    (g) => g.email && g.certificados.some((x) => !x.revogadoEm && !x.enviadoEm),
  )
  const resultados = []
  for (const g of grupos) {
    resultados.push(
      await enviarCertificados(c.env, id, g.senadorCod, { mensagem: body.mensagem, soPendentes: true }).catch((err) => ({
        senadorCod: g.senadorCod, para: g.email!, ok: false, certificados: [], erro: String(err),
      })),
    )
  }
  return c.json({ enviados: resultados.filter((r) => r.ok).length, falhas: resultados.filter((r) => !r.ok).length, resultados })
})

admin.get('/certificados/:codigo/pdf', async (c) => {
  const codigo = normalizarCodigo(c.req.param('codigo'))
  const cert = await obterCertificado(c.env, codigo)
  if (!cert) return c.json({ error: 'certificado não encontrado' }, 404)
  // Versão interna, gerada na hora: não substitui nem altera o PDF guardado.
  if (c.req.query('formato') === 'grafica') {
    return c.body(new Uint8Array(await pdfParaGrafica(cert.dados)), 200, {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${nomeArquivo(cert.dados).replace(/\.pdf$/, '-grafica.pdf')}"`,
      'Cache-Control': 'no-store',
    })
  }
  // Folha interna, também gerada na hora. Nunca sai em rota pública.
  if (c.req.query('formato') === 'conferencia') {
    return c.body(new Uint8Array(await pdfDeConferencia(cert.dados)), 200, {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="conferencia-${codigo.toLowerCase()}.pdf"`,
      'Cache-Control': 'no-store',
    })
  }
  const pdf = await pdfDoCertificado(c.env, codigo)
  return c.body(new Uint8Array(pdf!), 200, {
    'Content-Type': 'application/pdf',
    'Content-Disposition': `inline; filename="${nomeArquivo(cert.dados)}"`,
  })
})

admin.post('/certificados/:codigo/revogar', async (c) => {
  const { motivo } = await c.req.json<{ motivo?: string }>()
  await revogarCertificado(c.env, normalizarCodigo(c.req.param('codigo')), motivo ?? '')
  return c.json({ ok: true })
})

premiacao.route('/admin', admin)

export { premiacao }
