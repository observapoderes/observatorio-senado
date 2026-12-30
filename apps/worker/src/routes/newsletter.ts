import { Hono } from 'hono'
import type { Env } from '../types'
import { enviarEdicao, vetarEdicao, cabecalhosCancelamento } from '../services/newsletter'
import { iguaisTempoConstante, pseudonimo, segredoVeto, verificarVeto } from '../services/assinatura'
import { contarEventos, desfazerEvento, registrarEvento, ipDoPedido } from '../services/rate-limit'
import { exigirAdmin } from '../services/admin'
import { COR, CONTATO, ESTILO, FONTE, SITE, botaoEmail, esc as escapeHtml, ligacaoRodape, moldeEmail } from '../services/email-base'
import { formVeto, htmlAcao, htmlMessage } from '../services/pagina-api'

export const newsletter = new Hono<{ Bindings: Env }>()

// ============================================================================
// Schema D1 (executado via /admin/migrate)
// CREATE TABLE IF NOT EXISTS newsletter_subscribers (
//   id INTEGER PRIMARY KEY AUTOINCREMENT,
//   email TEXT NOT NULL UNIQUE,
//   status TEXT NOT NULL DEFAULT 'pending', -- pending | active | unsubscribed
//   token TEXT NOT NULL,
//   created_at TEXT NOT NULL DEFAULT (datetime('now')),
//   confirmed_at TEXT,
//   unsubscribed_at TEXT,
//   ip TEXT,
//   user_agent TEXT
// );
// CREATE INDEX IF NOT EXISTS idx_newsletter_status ON newsletter_subscribers(status);
// CREATE INDEX IF NOT EXISTS idx_newsletter_token  ON newsletter_subscribers(token);
// ============================================================================

const FROM_EMAIL = 'Observatório do Senado <noreply@observasenado.org>'
const REPLY_TO = CONTATO
const API_BASE = 'https://api.observasenado.org'

// Anti-abuso do /subscribe
const UMA_HORA_MS = 60 * 60 * 1000
const LIMITE_INSCRICOES_IP_HORA = 5
const INTERVALO_CONFIRMACAO_MS = 10 * 60 * 1000
const LIMITE_CONFIRMACOES_DIA = 3
/** Teto de e-mails de confirmação por hora, somando todos os visitantes. */
const TETO_CONFIRMACOES_HORA = 60
/** Validade do link de confirmação. */
const VALIDADE_CONFIRMACAO_SQL = `COALESCE(confirm_sent_at, created_at) > datetime('now', '-7 days')`
const TOKEN_RE = /^[0-9a-f]{32,64}$/
const MSG_VERIFIQUE = 'Verifique seu e-mail para confirmar a inscrição.'

function isValidEmail(e: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) && e.length <= 200
}

function generateToken(): string {
  const bytes = new Uint8Array(24)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

async function sendEmailViaResend(
  apiKey: string,
  to: string,
  subject: string,
  html: string,
  headers?: Record<string, string>,
  text?: string,
): Promise<{ ok: boolean; error?: string }> {
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: FROM_EMAIL,
        to: [to],
        reply_to: REPLY_TO,
        subject,
        html,
        ...(text ? { text } : {}),
        ...(headers ? { headers } : {}),
      }),
    })
    if (!r.ok) {
      const text = await r.text()
      return { ok: false, error: `Resend ${r.status}: ${text.slice(0, 200)}` }
    }
    return { ok: true }
  } catch (err) {
    return { ok: false, error: String(err) }
  }
}

const P = `class="t1" style="margin:0 0 16px;${ESTILO.corpo}"`

/** E-mail de confirmação: um botão e o texto do que acontece. */
export function confirmHtml(token: string): string {
  const url = `${API_BASE}/api/newsletter/confirm?token=${token}`
  return moldeEmail({
    titulo: 'Confirme sua inscrição',
    preheader: 'Falta um clique para receber a newsletter do Observatório do Senado.',
    linhas: `<tr><td class="pad" style="padding:24px 24px 32px;">
<h1 class="t1" style="margin:0 0 16px;font-family:${FONTE};font-size:32px;line-height:34px;font-weight:700;color:${COR.tinta};">Confirme sua inscrição</h1>
<p ${P}>Alguém informou este endereço para receber a newsletter do Observatório do Senado, uma edição por mês.</p>
<p ${P}>Para começar a receber, confirme a inscrição. Você abre uma página e confirma lá.</p>
<div style="margin:24px 0;">${botaoEmail(url, 'Abrir a página de confirmação')}</div>
<p class="t2" style="margin:0 0 8px;${ESTILO.apoio}">Se o botão não abrir, copie este endereço no navegador:<br><a class="lk" href="${url}" style="${ESTILO.ligacao}word-break:break-all;">${url}</a></p>
<p class="t2" style="margin:0;${ESTILO.apoio}">Se não foi você, ignore este e-mail: sem a confirmação, nada é enviado.</p>
</td></tr>`,
  })
}

export function confirmTexto(token: string): string {
  return [
    'Confirme sua inscrição',
    '',
    'Alguém informou este endereço para receber a newsletter do Observatório do Senado, uma edição por mês.',
    'Para começar a receber, abra o endereço abaixo e confirme a inscrição:',
    `${API_BASE}/api/newsletter/confirm?token=${token}`,
    '',
    'Se não foi você, ignore este e-mail: sem a confirmação, nada é enviado.',
    '',
    `Observatório do Senado · ${SITE}`,
  ].join('\n')
}

/** E-mail de boas-vindas, com o link de cancelamento. */
export function welcomeHtml(unsubToken: string): string {
  const url = `${API_BASE}/api/newsletter/unsubscribe?token=${unsubToken}`
  return moldeEmail({
    titulo: 'Inscrição confirmada',
    preheader: 'Você receberá uma edição por mês.',
    linhas: `<tr><td class="pad" style="padding:24px 24px 32px;">
<h1 class="t1" style="margin:0 0 16px;font-family:${FONTE};font-size:32px;line-height:34px;font-weight:700;color:${COR.tinta};">Inscrição confirmada</h1>
<p ${P}>Você vai receber a newsletter do Observatório do Senado: uma edição por mês, sobre o mês anterior, com o que mudou no ranking, nas votações e nas matérias dos senadores.</p>
<div style="margin:24px 0;">${botaoEmail(SITE, 'Ver o ranking dos senadores')}</div>
<p class="t2" style="margin:0;${ESTILO.apoio}">Para deixar de receber, use o link de cancelamento no fim de cada edição ou <a class="lk" href="${url}" style="${ESTILO.ligacao}">abra a página de cancelamento</a>.</p>
</td></tr>`,
    rodapeExtra: ligacaoRodape(url, 'Cancelar inscrição'),
  })
}

export function welcomeTexto(unsubToken: string): string {
  return [
    'Inscrição confirmada',
    '',
    'Você vai receber a newsletter do Observatório do Senado: uma edição por mês, sobre o mês anterior, com o que mudou no ranking, nas votações e nas matérias dos senadores.',
    `Ranking: ${SITE}`,
    '',
    `Para deixar de receber: ${API_BASE}/api/newsletter/unsubscribe?token=${unsubToken}`,
    '',
    'Observatório do Senado',
  ].join('\n')
}

/** Rodapé com cancelamento nas edições escritas à mão no painel (`/admin/send`). */
function appendUnsubscribe(html: string, unsubToken: string): string {
  const url = `${API_BASE}/api/newsletter/unsubscribe?token=${unsubToken}`
  const footer = `<p style="margin:32px 0 0;padding-top:12px;border-top:1px solid ${COR.linha};font-family:${FONTE};font-size:13px;line-height:18px;color:${COR.tinta2};text-align:left;">Você recebe este e-mail porque se inscreveu na newsletter do Observatório do Senado.<br><a href="${url}" style="color:${COR.azul};text-decoration:underline;">Cancelar inscrição</a> · <a href="${SITE}" style="color:${COR.azul};text-decoration:underline;">observasenado.org</a></p>`
  if (html.includes('</body>')) return html.replace('</body>', `${footer}</body>`)
  return html + footer
}

// ============================================================================
// PUBLIC ENDPOINTS
// ============================================================================

/**
 * Reserva um envio de confirmação para o e-mail: no máximo 1 a cada 10 min e
 * 3 por dia. Impede usar o formulário para bombardear a caixa de terceiros.
 */
async function reservarEnvioConfirmacao(env: Env, email: string): Promise<{ bucket: string; em: number } | null> {
  const bucket = `email:${await pseudonimo(env.ADMIN_SECRET, email)}`
  if (await contarEventos(env, bucket, INTERVALO_CONFIRMACAO_MS) > 0) return null
  if (await contarEventos(env, bucket, 24 * UMA_HORA_MS) >= LIMITE_CONFIRMACOES_DIA) return null
  return { bucket, em: await registrarEvento(env, bucket) }
}

async function dispararConfirmacao(env: Env, email: string, token: string): Promise<boolean> {
  if (!env.RESEND_API_KEY) return false
  const send = await sendEmailViaResend(
    env.RESEND_API_KEY,
    email,
    'Confirme sua inscrição no Observatório do Senado',
    confirmHtml(token),
    undefined,
    confirmTexto(token),
  )
  if (!send.ok) {
    console.error('newsletter confirm send failed:', send.error)
    return false
  }
  await env.SENADO_DB.prepare(
    `UPDATE newsletter_subscribers SET confirm_sent_at=datetime('now') WHERE email=?`,
  ).bind(email).run()
  return true
}

newsletter.post('/subscribe', async (c) => {
  const body = (await c.req.json<{ email?: string; website?: string }>().catch(() => ({}))) as {
    email?: string
    website?: string
  }

  // Honeypot: campo invisível no formulário — só bots o preenchem.
  if (body.website) {
    return c.json({ ok: true, message: MSG_VERIFIQUE })
  }

  const email = (body.email ?? '').trim().toLowerCase()

  if (!isValidEmail(email)) {
    return c.json({ error: 'E-mail inválido.' }, 400)
  }

  // IP e user-agent não são gravados junto do e-mail: o anti-abuso usa só o pseudônimo da rede.
  const bucketIp = `ip:${await pseudonimo(c.env.ADMIN_SECRET, ipDoPedido(c))}`
  if (await contarEventos(c.env, bucketIp, UMA_HORA_MS) >= LIMITE_INSCRICOES_IP_HORA) {
    return c.json({ error: 'Muitas tentativas a partir desta conexão. Tente novamente em uma hora.' }, 429)
  }
  const emIp = await registrarEvento(c.env, bucketIp)

  // Idempotente: se já está active, finge que mandou (privacy)
  const existing = await c.env.SENADO_DB.prepare(
    'SELECT status FROM newsletter_subscribers WHERE email = ?',
  )
    .bind(email)
    .first<{ status: string }>()

  if (existing?.status === 'active') {
    return c.json({ ok: true, message: MSG_VERIFIQUE })
  }

  // Teto geral: passou do limite, responde igual ao sucesso e deixa um aviso no log.
  if (await contarEventos(c.env, 'confirmacoes', UMA_HORA_MS) >= TETO_CONFIRMACOES_HORA) {
    console.warn('[newsletter] teto de confirmações por hora atingido; inscrição não enviada')
    return c.json({ ok: true, message: MSG_VERIFIQUE })
  }

  const reserva = await reservarEnvioConfirmacao(c.env, email)
  if (!reserva) {
    return c.json({ ok: true, message: MSG_VERIFIQUE })
  }
  const emGeral = await registrarEvento(c.env, 'confirmacoes')

  const token = generateToken()
  await c.env.SENADO_DB.prepare(
    `INSERT INTO newsletter_subscribers (email, status, token, confirm_sent_at)
     VALUES (?, 'pending', ?, datetime('now'))
     ON CONFLICT(email) DO UPDATE SET token=excluded.token, status='pending', ip=NULL, user_agent=NULL, confirm_sent_at=excluded.confirm_sent_at`,
  )
    .bind(email, token)
    .run()

  if (!(await dispararConfirmacao(c.env, email, token))) {
    // A falha é nossa, não da pessoa: devolve as três reservas para que tentar de novo funcione.
    await desfazerEvento(c.env, reserva.bucket, reserva.em)
    await desfazerEvento(c.env, 'confirmacoes', emGeral)
    await desfazerEvento(c.env, bucketIp, emIp)
    if (!existing) await c.env.SENADO_DB.prepare(`DELETE FROM newsletter_subscribers WHERE email = ? AND status = 'pending'`).bind(email).run()
    return c.json({ error: 'Não conseguimos enviar o e-mail de confirmação. Tente mais tarde.' }, 503)
  }

  return c.json({ ok: true, message: MSG_VERIFIQUE })
})

/** Lê o token do link (query) ou do formulário (corpo); só aceita o formato que o sistema gera. */
async function lerToken(c: any): Promise<string> {
  let token = c.req.query('token') ?? ''
  if (!token) {
    const corpo = await c.req.parseBody().catch(() => ({}))
    token = String((corpo as Record<string, unknown>).token ?? '')
  }
  return TOKEN_RE.test(token) ? token : ''
}

const MSG_LINK_USADO = 'Este link já foi usado ou venceu. Se você ainda não recebe a newsletter, inscreva-se de novo em observasenado.org.'

// Confirmar e cancelar: o GET só mostra o botão (antivírus e scanners de e-mail
// abrem links sozinhos); a mudança acontece no POST.
newsletter.get('/confirm', async (c) => {
  const token = await lerToken(c)
  if (!token) return c.html(htmlMessage('Link inválido', 'O link de confirmação está incompleto.'), 400)

  const row = await c.env.SENADO_DB.prepare(
    `SELECT id FROM newsletter_subscribers WHERE token = ? AND status = 'pending' AND ${VALIDADE_CONFIRMACAO_SQL}`,
  ).bind(token).first<{ id: number }>()
  if (!row) return c.html(htmlMessage('Link inválido', MSG_LINK_USADO), 404)

  return c.html(htmlAcao('Confirmar inscrição', 'Para receber a newsletter do Observatório do Senado, confirme a inscrição.', 'Confirmar inscrição', '/api/newsletter/confirm', token))
})

newsletter.post('/confirm', async (c) => {
  const token = await lerToken(c)
  if (!token) return c.html(htmlMessage('Link inválido', 'O link de confirmação está incompleto.'), 400)

  // Uso único e com prazo de 7 dias; o token novo vira o de cancelamento nos próximos e-mails.
  const novoToken = generateToken()
  const r = await c.env.SENADO_DB.prepare(
    `UPDATE newsletter_subscribers SET status='active', token=?, confirmed_at=datetime('now')
     WHERE token=? AND status='pending' AND ${VALIDADE_CONFIRMACAO_SQL}`,
  ).bind(novoToken, token).run()
  if (!r.meta.changes) return c.html(htmlMessage('Link inválido', MSG_LINK_USADO), 404)

  if (c.env.RESEND_API_KEY) {
    const row = await c.env.SENADO_DB.prepare('SELECT email FROM newsletter_subscribers WHERE token = ?')
      .bind(novoToken).first<{ email: string }>()
    if (row) {
      await sendEmailViaResend(
        c.env.RESEND_API_KEY,
        row.email,
        'Inscrição confirmada no Observatório do Senado',
        welcomeHtml(novoToken),
        cabecalhosCancelamento(novoToken),
        welcomeTexto(novoToken),
      )
    }
  }

  return c.html(
    htmlMessage(
      'Inscrição confirmada',
      'Você vai receber a próxima edição mensal, que sai nos primeiros dias do mês.',
    ),
  )
})

newsletter.get('/unsubscribe', async (c) => {
  const token = await lerToken(c)
  if (!token) return c.html(htmlMessage('Link inválido', 'O link de cancelamento está incompleto.'), 400)

  const row = await c.env.SENADO_DB.prepare('SELECT status FROM newsletter_subscribers WHERE token = ?')
    .bind(token).first<{ status: string }>()
  if (!row) return c.html(htmlMessage('Link inválido', 'Este link não é mais válido.'), 404)
  if (row.status === 'unsubscribed') {
    return c.html(htmlMessage('Inscrição cancelada', 'Esta inscrição já estava cancelada.'))
  }

  return c.html(htmlAcao('Cancelar inscrição', 'Você deixará de receber e-mails do Observatório do Senado.', 'Cancelar inscrição', '/api/newsletter/unsubscribe', token))
})

// Aceita também o clique único do provedor de e-mail (RFC 8058): POST com o
// token na URL e o corpo "List-Unsubscribe=One-Click".
newsletter.post('/unsubscribe', async (c) => {
  const token = await lerToken(c)
  if (!token) return c.html(htmlMessage('Link inválido', 'O link de cancelamento está incompleto.'), 400)

  const row = await c.env.SENADO_DB.prepare('SELECT id FROM newsletter_subscribers WHERE token = ?')
    .bind(token).first<{ id: number }>()
  if (!row) return c.html(htmlMessage('Link inválido', 'Este link não é mais válido.'), 404)

  await c.env.SENADO_DB.prepare(
    `UPDATE newsletter_subscribers SET status='unsubscribed', unsubscribed_at=COALESCE(unsubscribed_at, datetime('now'))
     WHERE id=? AND status != 'unsubscribed'`,
  ).bind(row.id).run()

  return c.html(
    htmlMessage(
      'Inscrição cancelada',
      'Sua inscrição foi cancelada. Você não receberá mais e-mails do Observatório do Senado.',
    ),
  )
})

// ============================================================================
// VETO — link assinado no e-mail de prévia. O GET só mostra a confirmação
// (scanners de e-mail abrem links sozinhos); o veto acontece no POST.
// ============================================================================

/** Mês coberto (2026-12), edição extra (2026-12-extra) e as semanais de até dezembro de 2026 (2026-W53). */
const EDICAO_RE = /^\d{4}-(?:W\d{2}|\d{2}(?:-extra)?)$/

async function lerVeto(c: any, fonte: Record<string, unknown>): Promise<{ edicao: string; sig: string } | null> {
  const edicao = String(fonte.edicao ?? '')
  const sig = String(fonte.sig ?? '')
  if (!EDICAO_RE.test(edicao) || !/^[0-9a-f]{64}$/.test(sig)) return null
  if (!(await verificarVeto(segredoVeto(c.env), edicao, sig))) return null
  return { edicao, sig }
}

const STATUS_DESCRICAO: Record<string, string> = {
  sending: 'está sendo enviada neste momento',
  sent: 'já foi enviada aos inscritos',
  vetoed: 'já foi vetada e não será enviada automaticamente',
  discarded: 'foi descartada',
}

newsletter.get('/veto', async (c) => {
  const v = await lerVeto(c, c.req.query())
  if (!v) return c.html(htmlMessage('Link inválido', 'Este link de veto não é válido.'), 400)

  const run = await c.env.SENADO_DB.prepare(
    `SELECT subject, status FROM newsletter_runs WHERE edicao = ?`,
  ).bind(v.edicao).first<{ subject: string; status: string }>()
  if (!run) return c.html(htmlMessage('Edição não encontrada', `A edição ${v.edicao} não existe.`), 404)

  if (run.status !== 'preview') {
    return c.html(htmlMessage(`Edição ${v.edicao}`, `Esta edição ${STATUS_DESCRICAO[run.status] ?? `está com status "${escapeHtml(run.status)}"`}.`))
  }

  const form = formVeto(`${API_BASE}/api/newsletter/veto`, v.edicao, v.sig)
  return c.html(
    htmlMessage(
      `Vetar a edição ${v.edicao}?`,
      `“${escapeHtml(run.subject)}” será enviada automaticamente hoje às 14:00 (Brasília). Vetada, ela não sai. Você ainda pode enviá-la à mão pelo painel de administração.`,
      form,
    ),
  )
})

newsletter.post('/veto', async (c) => {
  const v = await lerVeto(c, await c.req.parseBody())
  if (!v) return c.html(htmlMessage('Link inválido', 'Este link de veto não é válido.'), 400)

  if (await vetarEdicao(c.env, v.edicao)) {
    console.log(`[newsletter] edição ${v.edicao} vetada pelo link do e-mail`)
    return c.html(htmlMessage('Edição vetada', `A edição ${v.edicao} não será enviada automaticamente.`))
  }
  const run = await c.env.SENADO_DB.prepare(
    `SELECT status FROM newsletter_runs WHERE edicao = ?`,
  ).bind(v.edicao).first<{ status: string }>()
  return c.html(
    htmlMessage(
      'Não foi possível vetar',
      `A edição ${v.edicao} ${STATUS_DESCRICAO[run?.status ?? ''] ?? 'não está mais aguardando envio'}.`,
    ),
    409,
  )
})

// ============================================================================
// ADMIN ENDPOINTS (requer X-Admin-Secret)
// ============================================================================

newsletter.use('/admin/*', exigirAdmin)

newsletter.get('/admin/stats', async (c) => {
  const r = await c.env.SENADO_DB.prepare(
    `SELECT status, COUNT(*) as n FROM newsletter_subscribers GROUP BY status`,
  ).all<{ status: string; n: number }>()

  const stats = { pending: 0, active: 0, unsubscribed: 0, total: 0 }
  for (const row of r.results) {
    ;(stats as any)[row.status] = row.n
    stats.total += row.n
  }
  return c.json(stats)
})

newsletter.post('/admin/send', async (c) => {
  const body = (await c.req
    .json<{ subject?: string; html?: string; test_to?: string }>()
    .catch(() => ({}))) as { subject?: string; html?: string; test_to?: string }

  if (!body.subject || !body.html) {
    return c.json({ error: 'subject and html are required' }, 400)
  }
  if (!c.env.RESEND_API_KEY) {
    return c.json({ error: 'RESEND_API_KEY not configured' }, 500)
  }

  // Modo teste: envia só pra um e-mail
  if (body.test_to) {
    if (!isValidEmail(body.test_to)) return c.json({ error: 'invalid test_to' }, 400)
    const tmpToken = generateToken()
    const send = await sendEmailViaResend(
      c.env.RESEND_API_KEY,
      body.test_to,
      `[TESTE] ${body.subject}`,
      appendUnsubscribe(body.html, tmpToken),
    )
    return c.json({ test: true, ok: send.ok, error: send.error })
  }

  const subs = await c.env.SENADO_DB.prepare(
    `SELECT email, token FROM newsletter_subscribers WHERE status='active'`,
  ).all<{ email: string; token: string }>()

  let sent = 0
  let failed = 0
  const errors: string[] = []

  // Rate limit suave: ~10 emails por segundo (Resend free = 2/s, paid = 10/s)
  for (const s of subs.results) {
    const r = await sendEmailViaResend(
      c.env.RESEND_API_KEY,
      s.email,
      body.subject,
      appendUnsubscribe(body.html, s.token),
      cabecalhosCancelamento(s.token),
    )
    if (r.ok) sent++
    else {
      failed++
      if (errors.length < 10) errors.push(`${s.email}: ${r.error}`)
    }
    await new Promise((res) => setTimeout(res, 120))
  }

  return c.json({ sent, failed, total: subs.results.length, errors })
})

// ============================================================================
// ADMIN ENDPOINTS — newsletter_runs e subscribers
// ============================================================================

newsletter.get('/admin/runs', async (c) => {
  const rows = await c.env.SENADO_DB.prepare(
    `SELECT id, edicao, subject, status, enviados, falhas,
            computed_at, enviado_em, prompt_tokens, output_tokens, modelo
     FROM newsletter_runs ORDER BY id DESC`,
  ).all<{
    id: number
    edicao: string
    subject: string
    status: string
    enviados: number
    falhas: number
    computed_at: string
    enviado_em: string | null
    prompt_tokens: number | null
    output_tokens: number | null
    modelo: string | null
  }>()

  return c.json({ runs: rows.results })
})

newsletter.get('/admin/run/:edicao', async (c) => {
  const edicao = c.req.param('edicao')
  const row = await c.env.SENADO_DB.prepare(
    `SELECT id, edicao, subject, preheader, html, markdown, status,
            enviados, falhas, computed_at, enviado_em, modelo
     FROM newsletter_runs WHERE edicao = ?`,
  )
    .bind(edicao)
    .first<{
      id: number
      edicao: string
      subject: string
      preheader: string | null
      html: string
      markdown: string
      status: string
      enviados: number
      falhas: number
      computed_at: string
      enviado_em: string | null
      modelo: string | null
    }>()

  if (!row) return c.json({ error: 'edição não encontrada' }, 404)
  return c.json(row)
})

newsletter.get('/admin/subscribers', async (c) => {
  const rows = await c.env.SENADO_DB.prepare(
    `SELECT id, email, status, created_at, confirmed_at, unsubscribed_at
     FROM newsletter_subscribers ORDER BY id DESC`,
  ).all<{
    id: number
    email: string
    status: string
    created_at: string
    confirmed_at: string | null
    unsubscribed_at: string | null
  }>()

  return c.json({ subscribers: rows.results })
})

newsletter.post('/admin/send-run', async (c) => {
  const body = (
    await c.req
      .json<{ edicao?: string; admin_only?: boolean; admin_email?: string }>()
      .catch(() => ({}))
  ) as { edicao?: string; admin_only?: boolean; admin_email?: string }

  if (!body.edicao) return c.json({ error: 'edicao obrigatória' }, 400)
  if (!c.env.RESEND_API_KEY) return c.json({ error: 'RESEND_API_KEY não configurada' }, 500)

  try {
    const r = await enviarEdicao(c.env, body.edicao, {
      adminOnly: body.admin_only ?? false,
      adminEmail: body.admin_email,
    })
    return c.json(r)
  } catch (err) {
    return c.json({ error: String(err) }, 400)
  }
})

newsletter.post('/admin/veto', async (c) => {
  const body = (await c.req.json<{ edicao?: string }>().catch(() => ({}))) as { edicao?: string }
  if (!body.edicao) return c.json({ error: 'edicao obrigatória' }, 400)

  if (await vetarEdicao(c.env, body.edicao)) {
    console.log(`[newsletter] edição ${body.edicao} vetada pelo painel admin`)
    return c.json({ ok: true, edicao: body.edicao, status: 'vetoed' })
  }
  return c.json({ error: 'a edição não está aguardando envio (status diferente de preview)' }, 409)
})

/** Reenvia o e-mail de confirmação aos pendentes (respeitando o limite por destinatário). */
newsletter.post('/admin/reenviar-confirmacao', async (c) => {
  if (!c.env.RESEND_API_KEY) return c.json({ error: 'RESEND_API_KEY não configurada' }, 500)

  const pendentes = await c.env.SENADO_DB.prepare(
    `SELECT email, token FROM newsletter_subscribers WHERE status = 'pending'`,
  ).all<{ email: string; token: string }>()

  let enviados = 0
  let limitados = 0
  let falhas = 0
  let ignorados = 0
  for (const p of pendentes.results) {
    // Domínios reservados (RFC 2606/6761) são endereços de teste: só gerariam bounce.
    if (/@(.+\.)?(example\.(com|org|net)|test|invalid|localhost)$/.test(p.email)) {
      ignorados++
      continue
    }
    if (!(await reservarEnvioConfirmacao(c.env, p.email))) {
      limitados++
      continue
    }
    if (await dispararConfirmacao(c.env, p.email, p.token)) enviados++
    else falhas++
    await new Promise((res) => setTimeout(res, 120))
  }
  return c.json({ pendentes: pendentes.results.length, enviados, limitados, falhas, ignorados })
})
