import type { Env } from '../types'
import { getSenadorList } from './legis'
import { hojeBrasilia, legislatura } from './legislatura'
import type { Premiacao, CategoriaApurada } from './premiacao'
import { dadosDoCertificado, definicaoPorId, EdicaoInvalida, lerEmailsGuardados, listarCertificados, obterEdicao, tituloDoReconhecimento } from './premiacao-edicoes'
import type { Certificado, DefinicaoEdicao, Edicao } from './premiacao-edicoes'
import { FROM_EMAIL, REPLY_TO, montarEmail } from './premiacao-email'
import { htmlCertificado, imprimirPdf, nomeArquivo } from './certificado'

/**
 * Minuta do e-mail aos vencedores, antes de aprovar a edição.
 *
 * Usa a apuração atual e a arte real do certificado, mas com código que não
 * existe (OS-L57-0000-0000), marca de "sem validade" e nada gravado no banco.
 */

export interface VencedorProntidao {
  senadorCod: string
  nome: string
  tratamento: string
  partido: string
  uf: string
  categorias: { id: string; titulo: string }[]
  email: string | null
  /**
   * oficial = cadastro do Senado; guardado = lido na apuração (o cadastro já não traz o senador);
   * digitado = definido no painel; ausente = sem e-mail.
   */
  origemEmail: 'oficial' | 'guardado' | 'digitado' | 'ausente'
  /** Quando o e-mail guardado foi lido (só em `guardado`). */
  guardadoEm?: string
  /** Falso quando o cadastro do Senado estava fora do ar e o e-mail não pôde ser conferido. */
  emailConferido: boolean
}

export interface Prontidao {
  fase: 'apuracao' | 'certificados'
  vencedores: VencedorProntidao[]
  comEmail: number
  semEmail: { senadorCod: string; nome: string }[]
  certificados: number
  pdfsGerados: number
  enviados: number
  /** Falso quando o cadastro do Senado não respondeu e os e-mails abaixo não foram conferidos. */
  cadastroConferido: boolean
  proximoPasso: string
}

export function codigoDeMinuta(def: Pick<DefinicaoEdicao, 'prefixo'>): string {
  return `OS-${def.prefixo}-0000-0000`
}

/** Vencedores da apuração, agrupados por senador, na ordem das categorias. */
export function agruparVencedores(apuracao: Premiacao): Map<string, { cats: CategoriaApurada[] }> {
  const m = new Map<string, { cats: CategoriaApurada[] }>()
  for (const cat of apuracao.categorias) {
    const g = m.get(cat.vencedor.senadorCod) ?? { cats: [] }
    g.cats.push(cat)
    m.set(cat.vencedor.senadorCod, g)
  }
  return m
}

export function proximoPasso(status: Edicao['status'], p: Pick<Prontidao, 'semEmail' | 'certificados' | 'pdfsGerados' | 'enviados' | 'vencedores'> & { cadastroConferido?: boolean }): string {
  const falta = p.semEmail.length
  switch (status) {
    case 'rascunho':
    case 'apurando':
      return 'Conclua a apuração para ver os vencedores e a minuta do e-mail.'
    case 'apurada':
      if (p.cadastroConferido === false) return 'O cadastro do Senado não respondeu: os e-mails abaixo não foram conferidos. Tente de novo antes de aprovar.'
      return falta > 0
        ? `Confira a minuta e preencha o e-mail de ${falta} vencedor(es) sem endereço (após aprovar) antes de enviar.`
        : 'Confira a minuta do e-mail e, estando tudo certo, aprove a edição para emitir os certificados.'
    case 'aprovada':
    case 'divulgada':
      if (p.certificados > 0 && p.pdfsGerados < p.certificados) {
        return `Aguarde a geração dos PDFs (${p.pdfsGerados} de ${p.certificados}) e use "Enviar teste" antes do envio real.`
      }
      if (falta > 0) return `Defina o e-mail de ${falta} vencedor(es) sem endereço e envie.`
      if (p.enviados >= p.certificados && p.certificados > 0) return 'Todos os certificados já foram enviados.'
      return 'Envie um teste para você e, estando certo, use "Enviar a todos os que faltam".'
  }
}

export async function prontidaoDaEdicao(env: Env, edicao: Edicao, apuracao: Premiacao | null): Promise<Prontidao | null> {
  const certs = (await listarCertificados(env, edicao.id)).filter((c) => !c.revogadoEm)
  let vencedores: VencedorProntidao[]
  let cadastroConferido = true
  if (certs.length > 0) {
    const guardados = await lerEmailsGuardados(env, edicao.id)
    const grupos = new Map<string, Certificado[]>()
    for (const c of certs) grupos.set(c.senadorCod, [...(grupos.get(c.senadorCod) ?? []), c])
    vencedores = [...grupos.entries()].map(([senadorCod, l]) => {
      const email = l.find((x) => x.email)?.email ?? null
      const oficial = l[0].emailOficial
      const g = guardados[senadorCod]
      const doGuardado = !!email && email === oficial && g?.usadoNaAprovacao === true && g.email === email
      return {
        senadorCod,
        nome: l[0].dados.senador.nome,
        tratamento: l[0].dados.senador.tratamento,
        partido: l[0].dados.senador.partido,
        uf: l[0].dados.senador.uf,
        categorias: l.map((x) => ({ id: x.categoriaId, titulo: tituloDoReconhecimento(x.dados) })),
        email,
        origemEmail: !email ? 'ausente' : doGuardado ? 'guardado' : email === oficial ? 'oficial' : 'digitado',
        guardadoEm: doGuardado ? g.lidoEm : undefined,
        emailConferido: true,
      }
    })
  } else if (apuracao) {
    // Falha da fonte não derruba a tela: o e-mail fica "não conferido".
    const lista = await getSenadorList(env, legislatura(edicao.legislatura)).catch(() => null)
    cadastroConferido = lista !== null
    const cadastro = new Map((lista ?? []).map((s) => [s.codigo, s]))
    const guardados = await lerEmailsGuardados(env, edicao.id)
    vencedores = [...agruparVencedores(apuracao).entries()].map(([senadorCod, g]) => {
      const v = g.cats[0].vencedor
      const doCadastro = cadastro.get(senadorCod)?.email?.trim() || null
      const gu = guardados[senadorCod]
      const email = doCadastro || gu?.email || null
      return {
        senadorCod,
        nome: v.nome,
        tratamento: cadastro.get(senadorCod)?.formaTratamento ?? gu?.tratamento ?? 'Senador(a)',
        partido: v.partido,
        uf: v.uf,
        categorias: g.cats.map((c) => ({ id: c.id, titulo: c.titulo })),
        email,
        origemEmail: doCadastro ? 'oficial' : email ? 'guardado' : 'ausente',
        guardadoEm: !doCadastro && email ? gu?.lidoEm : undefined,
        emailConferido: cadastroConferido,
      }
    })
  } else {
    return null
  }
  const p = {
    fase: certs.length > 0 ? ('certificados' as const) : ('apuracao' as const),
    vencedores,
    comEmail: vencedores.filter((v) => v.email).length,
    semEmail: vencedores.filter((v) => !v.email).map((v) => ({ senadorCod: v.senadorCod, nome: v.nome })),
    certificados: certs.length,
    pdfsGerados: certs.filter((c) => c.pdfGerado).length,
    enviados: certs.filter((c) => c.enviadoEm).length,
    cadastroConferido,
  }
  return { ...p, proximoPasso: proximoPasso(edicao.status, p) }
}

/** Certificados de amostra de um senador (todas as categorias ou só uma). Nada é gravado. */
export async function certificadosDeMinuta(
  env: Env,
  edicaoId: string,
  senadorCod: string | undefined,
  categoriaId?: string,
): Promise<Certificado[]> {
  const r = await obterEdicao(env, edicaoId)
  if (!r) throw new EdicaoInvalida('edição não existe')
  if (r.edicao.status !== 'apurada' || !r.apuracao) {
    throw new EdicaoInvalida('a minuta só existe para edição apurada e ainda não aprovada')
  }
  const def = definicaoPorId(edicaoId)
  const grupos = agruparVencedores(r.apuracao)
  const cod = senadorCod ?? r.apuracao.categorias.find((c) => c.eixo === 'grande_premio')?.vencedor.senadorCod
  const g = cod ? grupos.get(cod) : undefined
  if (!cod || !g) throw new EdicaoInvalida('este senador não venceu nenhuma categoria da edição')
  const cats = categoriaId ? g.cats.filter((c) => c.id === categoriaId) : g.cats
  if (cats.length === 0) throw new EdicaoInvalida('o senador não venceu essa categoria')
  const oficial = (await getSenadorList(env, legislatura(def.legislatura)).catch(() => [])).find((s) => s.codigo === cod)
  const guardado = (await lerEmailsGuardados(env, edicaoId))[cod]
  const email = oficial?.email?.trim() || guardado?.email || null
  const emitidoEm = hojeBrasilia(env)
  const sha = r.edicao.apuracaoSha256 ?? '0'.repeat(64)
  return cats.map((cat) => ({
    codigo: codigoDeMinuta(def),
    edicaoId,
    categoriaId: cat.id,
    senadorCod: cod,
    dados: dadosDoCertificado(def, r.apuracao!, sha, cat, oficial?.formaTratamento ?? guardado?.tratamento, codigoDeMinuta(def), emitidoEm),
    pdfSha256: null,
    pdfGerado: false,
    emitidoEm,
    email,
    emailOficial: email,
    enviadoEm: null,
    envios: 0,
    envioErro: null,
    revogadoEm: null,
    motivoRevogacao: null,
  }))
}

export async function minutaEmail(env: Env, edicaoId: string, senadorCod?: string) {
  const certs = await certificadosDeMinuta(env, edicaoId, senadorCod)
  return {
    ...montarEmail(certs, { minuta: true }),
    senadorCod: certs[0].senadorCod,
    para: certs[0].email,
    anexos: certs.map((c) => nomeArquivo(c.dados)),
    categorias: certs.map((c) => ({ id: c.categoriaId, titulo: c.dados.categoria.titulo })),
  }
}

export async function pdfDeMinuta(env: Env, edicaoId: string, senadorCod: string | undefined, categoriaId?: string) {
  const [cert] = await certificadosDeMinuta(env, edicaoId, senadorCod, categoriaId)
  return { pdf: await imprimirPdf(await htmlCertificado(cert.dados, { minuta: true })), nome: nomeArquivo(cert.dados).replace(/\.pdf$/, '-minuta.pdf') }
}

/** Envia a minuta SÓ ao admin, com as amostras anexas. Nunca ao gabinete. */
export async function enviarMinutaTeste(env: Env, edicaoId: string, senadorCod?: string) {
  if (!env.RESEND_API_KEY) throw new EdicaoInvalida('RESEND_API_KEY não configurada')
  if (!env.ADMIN_PREVIEW_EMAIL) throw new EdicaoInvalida('ADMIN_PREVIEW_EMAIL não configurado')
  const certs = await certificadosDeMinuta(env, edicaoId, senadorCod)
  const anexos = []
  for (const c of certs) {
    const pdf = await imprimirPdf(await htmlCertificado(c.dados, { minuta: true }))
    anexos.push({ filename: nomeArquivo(c.dados).replace(/\.pdf$/, '-minuta.pdf'), content: Buffer.from(pdf).toString('base64') })
  }
  const { assunto, html, texto } = montarEmail(certs, { minuta: true })
  let r: Response
  try {
    r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: FROM_EMAIL, to: [env.ADMIN_PREVIEW_EMAIL], reply_to: REPLY_TO, subject: assunto, html, text: texto, attachments: anexos }),
    })
  } catch (err) {
    return { ok: false, para: env.ADMIN_PREVIEW_EMAIL, erro: String(err) }
  }
  return r.ok
    ? { ok: true, para: env.ADMIN_PREVIEW_EMAIL, anexos: anexos.map((a) => a.filename) }
    : { ok: false, para: env.ADMIN_PREVIEW_EMAIL, erro: `Resend ${r.status}: ${(await r.text()).slice(0, 200)}` }
}
