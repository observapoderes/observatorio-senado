import type { Env } from '../types'
import type { Certificado, DadosCertificado } from './premiacao-edicoes'
import { listarCertificados, registrarEnvio } from './premiacao-edicoes'
import { URL_VERIFICACAO, justificativa, nomeArquivo, pdfDoCertificado } from './certificado'
import { CONTATO, COR, ESTILO, FONTE, FONTE_MONO, SITE, esc, moldeEmail } from './email-base'

/**
 * E-mail de entrega dos certificados ao gabinete.
 *
 * Um e-mail por senador, com todos os certificados dele na edição anexados.
 * Remetente e assinatura são só institucionais; o texto evita concordância de
 * gênero fora da saudação, e a saudação usa a forma oficial de tratamento.
 */

export const FROM_EMAIL = 'Observatório do Senado <premiacao@observasenado.org>'
export const REPLY_TO = CONTATO

/** "Excelentíssima Senhora Senadora Fulana" / "Excelentíssimo Senhor Senador Fulano". */
function saudacao(d: DadosCertificado): string {
  const t = d.senador.tratamento
  if (t === 'Senadora') return `Excelentíssima Senhora Senadora ${d.senador.nome}`
  if (t === 'Senador') return `Excelentíssimo Senhor Senador ${d.senador.nome}`
  return `Ao Gabinete de ${t} ${d.senador.nome}`
}

export interface OpcoesEmail {
  /** Parágrafo opcional escrito pelo admin, ex.: data da divulgação pública. */
  mensagem?: string
  /** Marca o e-mail como reenvio. */
  reenvio?: boolean
  /** Envio de teste para o admin: assunto com [TESTE] e aviso no topo. */
  teste?: boolean
  /** Minuta antes da aprovação: assunto com [MINUTA] e aviso de que os anexos não valem. */
  minuta?: boolean
}

/** Número da legislatura da edição (57, 58...), lido do id ou do título. */
export function legislaturaDaEdicao(e: DadosCertificado['edicao']): number | null {
  const n = e.id.match(/^leg(\d+)/)?.[1] ?? e.titulo.match(/(\d+)ª Legislatura/)?.[1]
  return n ? Number(n) : null
}

export function montarEmail(
  certs: Certificado[],
  opts: OpcoesEmail = {},
): { assunto: string; html: string; texto: string } {
  const d = certs[0].dados
  const varios = certs.length > 1
  const edicao = `Prêmio Observatório do Senado: ${d.edicao.titulo}`
  const assunto =
    (opts.minuta ? '[MINUTA] ' : '') +
    (opts.teste ? '[TESTE] ' : '') +
    (opts.reenvio ? 'Reenvio: ' : '') +
    `${edicao}: ${varios ? 'certificados' : 'certificado'} de reconhecimento`

  const categoriasHtml = certs
    .map((c) => `
      <tr><td class="fio" style="padding:14px 0;border-top:1px solid ${COR.linha}">
        <div class="t1" style="font-family:${FONTE};font-size:18px;line-height:24px;font-weight:700;color:${COR.tinta}">${esc(c.dados.categoria.titulo)}</div>
        <div class="t2" style="${ESTILO.apoio}font-size:14px;line-height:22px;margin-top:4px">${esc(justificativa(c.dados))}</div>
        <div class="t2" style="${ESTILO.apoio}margin-top:6px">Código do certificado:
          <a class="lk" href="${URL_VERIFICACAO}?codigo=${encodeURIComponent(c.codigo)}" style="color:${COR.azul};font-family:${FONTE_MONO};font-size:14px;font-weight:600;text-decoration:underline">${esc(c.codigo)}</a></div>
      </td></tr>`)
    .join('')

  const leg = legislaturaDaEdicao(d.edicao)
  const periodoTxt = d.edicao.tipo === 'legislatura'
    ? (leg ? `ao longo da ${leg}ª Legislatura` : 'ao longo da legislatura')
    : `no ano legislativo de ${d.edicao.titulo.replace(/\D/g, '')}`

  const mensagem = opts.mensagem?.trim()
  const p = `class="t1" style="margin:0 0 16px;${ESTILO.corpo}"`
  const lk = `class="lk" style="${ESTILO.ligacao}"`
  const linhas = `
    ${opts.minuta ? `<tr><td class="pad painel" style="padding:12px 24px;background:${COR.gelo};${ESTILO.apoio}color:${COR.tinta}"><strong>Minuta.</strong> Este e-mail ainda não foi enviado ao gabinete. Os certificados anexos são amostras sem validade e os códigos abaixo não existem.</td></tr>` : ''}
    ${opts.teste ? `<tr><td class="pad painel" style="padding:12px 24px;background:${COR.gelo};${ESTILO.apoio}color:${COR.tinta}"><strong>Envio de teste.</strong> Os anexos são os certificados reais desta edição.</td></tr>` : ''}
    <tr><td class="pad" style="padding:24px 24px 0;">
      <h1 class="t1" style="margin:0 0 16px;font-family:${FONTE};font-size:28px;line-height:32px;font-weight:700;color:${COR.tinta}">${esc(edicao)}</h1>
      <p ${p}>${esc(saudacao(d))},</p>
      <p ${p}>O Observatório do Senado tem a satisfação de comunicar que Vossa Excelência obteve o primeiro lugar ${varios ? `em ${certs.length} categorias` : 'na categoria abaixo'} do <strong>${esc(edicao)}</strong>, que reconhece a atividade parlamentar registrada ${periodoTxt}.</p>
      ${opts.reenvio ? `<p ${p}>Reenviamos, a pedido ou por precaução, ${varios ? 'os certificados já emitidos' : 'o certificado já emitido'}. ${varios ? 'Os códigos continuam os mesmos.' : 'O código continua o mesmo.'}</p>` : ''}
    </td></tr>
    <tr><td class="pad" style="padding:0 24px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${categoriasHtml}</table>
    </td></tr>
    <tr><td class="pad" style="padding:16px 24px 24px;">
      <p ${p}>O prêmio não tem inscrição, indicação nem votação. O resultado decorre exclusivamente dos dados abertos do Senado Federal, aplicados ao Índice de Desempenho Senatorial (IDS), cuja <a href="${SITE}/metodologia" ${lk}>metodologia</a> e cujo <a href="${SITE}/codigo" ${lk}>código-fonte</a> são públicos e podem ser conferidos por qualquer pessoa. O IDS mede atividade registrada, não mérito. O Observatório é uma iniciativa cidadã independente, sem vínculo com o Senado Federal, partidos ou governo.</p>
      <p ${p}>${varios ? 'Seguem anexos os certificados' : 'Segue anexo o certificado'} em PDF. Para consultar ${varios ? 'cada um' : 'o certificado'}, informe o código em <a href="${URL_VERIFICACAO}" ${lk}>observasenado.org/premiacao/verificar</a>. O gabinete pode divulgar ${varios ? 'os certificados' : 'o certificado'} livremente.</p>
      ${mensagem ? `<p ${p}>${esc(mensagem).replace(/\n/g, '<br>')}</p>` : ''}
      <p ${p}>Respeitosamente,<br><strong>Observatório do Senado</strong></p>
      <p class="t2" style="margin:0;${ESTILO.apoio}">Dúvidas ou correções: responda a este e-mail ou escreva para <a href="mailto:${CONTATO}" ${lk}>${CONTATO}</a>.</p>
    </td></tr>`

  const html = moldeEmail({ titulo: assunto, preheader: `${varios ? 'Certificados' : 'Certificado'} do ${edicao}, em anexo.`, linhas })

  const texto = [
    ...(opts.minuta ? ['MINUTA. Este e-mail ainda não foi enviado ao gabinete. Os certificados anexos são amostras sem validade e os códigos abaixo não existem.', ''] : []),
    `${saudacao(d)},`,
    '',
    `O Observatório do Senado tem a satisfação de comunicar que Vossa Excelência obteve o primeiro lugar ${varios ? `em ${certs.length} categorias` : 'na categoria abaixo'} do ${edicao}, que reconhece a atividade parlamentar registrada ${periodoTxt}.`,
    ...(opts.reenvio ? ['', `Reenviamos ${varios ? 'os certificados já emitidos; os códigos' : 'o certificado já emitido; o código'} ${varios ? 'continuam os mesmos' : 'continua o mesmo'}.`] : []),
    '',
    ...certs.flatMap((c) => [
      `• ${c.dados.categoria.titulo}`,
      `  ${justificativa(c.dados)}`,
      `  Código do certificado: ${c.codigo} (${URL_VERIFICACAO}?codigo=${c.codigo})`,
      '',
    ]),
    'O prêmio não tem inscrição, indicação nem votação. O resultado decorre exclusivamente dos dados abertos do Senado Federal, aplicados ao Índice de Desempenho Senatorial (IDS), com metodologia e código-fonte públicos em observasenado.org.',
    '',
    `${varios ? 'Seguem anexos os certificados' : 'Segue anexo o certificado'} em PDF. Para consultar, informe o código em observasenado.org/premiacao/verificar. O gabinete pode divulgá-${varios ? 'los' : 'lo'} livremente.`,
    ...(mensagem ? ['', mensagem] : []),
    '',
    'Respeitosamente,',
    'Observatório do Senado',
    'Iniciativa cidadã independente, sem vínculo com o Senado Federal, partidos ou governo.',
    'O IDS mede atividade registrada, não mérito.',
    REPLY_TO,
  ].join('\n')

  return { assunto, html, texto }
}

/** Certificados de um senador na edição, sem os revogados. */
async function certificadosDoSenador(
  env: Env,
  edicaoId: string,
  senadorCod: string,
): Promise<Certificado[]> {
  return (await listarCertificados(env, edicaoId)).filter(
    (c) => c.senadorCod === senadorCod && !c.revogadoEm,
  )
}

export async function previaEmail(
  env: Env,
  edicaoId: string,
  senadorCod: string,
  opts: OpcoesEmail = {},
) {
  const certs = await certificadosDoSenador(env, edicaoId, senadorCod)
  if (certs.length === 0) return null
  return { ...montarEmail(certs, opts), para: certs[0].email, anexos: certs.map((c) => nomeArquivo(c.dados)) }
}

export interface ResultadoEnvio {
  senadorCod: string
  para: string
  ok: boolean
  certificados: string[]
  erro?: string
}

/**
 * Envia os certificados do senador. Com `paraTeste`, manda ao endereço do
 * admin e não marca nada como enviado.
 */
export async function enviarCertificados(
  env: Env,
  edicaoId: string,
  senadorCod: string,
  opts: OpcoesEmail & { paraTeste?: string } = {},
): Promise<ResultadoEnvio> {
  if (!env.RESEND_API_KEY) throw new Error('RESEND_API_KEY não configurada')
  const certs = await certificadosDoSenador(env, edicaoId, senadorCod)
  if (certs.length === 0) throw new Error('nenhum certificado válido para este senador')
  const para = opts.paraTeste ?? certs[0].email
  if (!para) throw new Error('defina o e-mail de envio antes')

  const anexos = []
  for (const c of certs) {
    const pdf = await pdfDoCertificado(env, c.codigo)
    if (!pdf) throw new Error(`PDF do certificado ${c.codigo} indisponível`)
    anexos.push({ filename: nomeArquivo(c.dados), content: Buffer.from(pdf).toString('base64') })
  }

  const teste = Boolean(opts.paraTeste)
  const reenvio = !teste && (opts.reenvio ?? certs.some((c) => c.enviadoEm))
  const { assunto, html, texto } = montarEmail(certs, { ...opts, teste, reenvio })
  const codigos = certs.map((c) => c.codigo)

  let resultado: { ok: boolean; erro?: string }
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: FROM_EMAIL,
        to: [para],
        reply_to: REPLY_TO,
        subject: assunto,
        html,
        text: texto,
        attachments: anexos,
      }),
    })
    resultado = r.ok ? { ok: true } : { ok: false, erro: `Resend ${r.status}: ${(await r.text()).slice(0, 200)}` }
  } catch (err) {
    resultado = { ok: false, erro: String(err) }
  }

  if (!teste) await registrarEnvio(env, codigos, resultado)
  return { senadorCod, para, ok: resultado.ok, certificados: codigos, erro: resultado.erro }
}
