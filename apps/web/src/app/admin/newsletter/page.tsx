'use client'

import { useEffect, useMemo, useState, useCallback } from 'react'
import { marked } from 'marked'
import DOMPurify from 'dompurify'
import { pedir, type Acesso } from '../acesso'
import { CabecalhoAdmin, Entrada, Mensagem, instante, plural, useConfirmar, usePainel } from '../comum'

type Tab = 'edicoes' | 'inscritos' | 'novo'

interface Run {
  id: number
  edicao: string
  subject: string
  status: 'preview' | 'sending' | 'sent' | 'vetoed' | 'discarded'
  enviados: number
  falhas: number
  computed_at: string
  enviado_em: string | null
  prompt_tokens: number | null
  output_tokens: number | null
  modelo: string | null
}

interface Subscriber {
  id: number
  email: string
  status: string
  created_at: string
  confirmed_at: string | null
  unsubscribed_at: string | null
}

interface Stats {
  pending: number
  active: number
  unsubscribed: number
  total: number
}

const DEFAULT_MD = `Olá,

Este é um exemplo de boletim. Use **markdown** para formatar.

- Item um
- Item dois

[Acesse o ranking](https://observasenado.org)

Observatório do Senado
`

const AZUL = '#0047BB'
const TINTA = '#0B1220'
const FONTE = "Archivo,'Helvetica Neue',Arial,sans-serif"

/** Moldura do boletim escrito à mão: mesma identidade dos e-mails (assinatura no alto, rodapé azul). O servidor acrescenta o link de cancelamento. */
function wrapHtml(innerHtml: string, subject: string): string {
  return `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;padding:0;background:#ffffff;font-family:${FONTE};color:${TINTA}">
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" width="600" style="max-width:600px;width:100%;background:#ffffff">
    <tr><td style="padding:20px 24px 16px;border-bottom:1px solid ${TINTA}">
      <a href="https://observasenado.org" style="text-decoration:none"><img src="https://observasenado.org/marca/assinatura-horizontal.png" width="172" height="48" alt="Observatório do Senado" style="display:block;border:0;width:172px;height:48px;font-family:${FONTE};font-size:18px;font-weight:700;color:${TINTA}"></a>
    </td></tr>
    <tr><td style="padding:24px;font-family:${FONTE};font-size:16px;line-height:25px;color:${TINTA}">
      <div class="content">${innerHtml}</div>
    </td></tr>
    <tr><td style="padding:24px;background:${AZUL};font-family:${FONTE};font-size:13px;line-height:18px;color:#ffffff">
      <p style="margin:0 0 8px;font-size:16px;line-height:22px;font-weight:700;color:#ffffff">Observatório do Senado</p>
      <p style="margin:0 0 12px;color:#ffffff">Iniciativa cidadã independente, sem vínculo com o Senado Federal, partidos ou governo.</p>
      <p style="margin:0;color:#ffffff"><a href="https://observasenado.org" style="color:#ffffff;text-decoration:underline">observasenado.org</a></p>
    </td></tr>
  </table>
</body></html>`
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))
}

const ROTULO_EDICAO: Record<string, string> = {
  preview: 'Aguardando envio',
  sending: 'Enviando',
  sent: 'Enviada',
  vetoed: 'Vetada',
  discarded: 'Descartada',
}
const ROTULO_INSCRITO: Record<string, string> = {
  active: 'Ativo',
  pending: 'Aguardando confirmação',
  unsubscribed: 'Cancelado',
}

function Etiqueta({ texto }: { texto: string }) {
  return <span className="etiqueta">{texto}</span>
}

type EnvioResultado = { sent?: number; failed?: number; total?: number; enviados?: number; falhas?: number; test?: boolean; ok?: boolean; error?: string; errors?: string[]; rejeitados?: string[] }

function resumoEnvio(d: EnvioResultado): string {
  if (d.test) return d.ok ? 'E-mail de teste enviado.' : `Erro: o teste não saiu. ${d.error ?? ''}`.trim()
  const ok = d.enviados ?? d.sent ?? 0
  const falhas = d.falhas ?? d.failed ?? 0
  const lista = d.rejeitados ?? d.errors ?? []
  return `Envio concluído: ${plural(ok, 'e-mail enviado', 'e-mails enviados')} e ${plural(falhas, 'falha', 'falhas')}.${lista.length ? `\nEndereços com falha (até 10):\n${lista.slice(0, 10).join('\n')}` : ''}`
}

export default function AdminNewsletterPage() {
  const [stats, setStats] = useState<Stats | null>(null)
  const [tab, setTab] = useState<Tab>('edicoes')
  const { confirmar, dialogo } = useConfirmar()

  // Aba Edições
  const [runs, setRuns] = useState<Run[]>([])
  const [runsLoading, setRunsLoading] = useState(false)
  const [selectedRun, setSelectedRun] = useState<(Run & { html: string }) | null>(null)
  const [sendingRun, setSendingRun] = useState<string | null>(null)
  const [runLog, setRunLog] = useState('')

  // Aba Inscritos
  const [subscribers, setSubscribers] = useState<Subscriber[]>([])
  const [subsLoading, setSubsLoading] = useState(false)

  // Aba Boletim avulso
  const [subject, setSubject] = useState('')
  const [md, setMd] = useState(DEFAULT_MD)
  const [testTo, setTestTo] = useState('')
  const [busy, setBusy] = useState<'idle' | 'test' | 'send'>('idle')
  const [log, setLog] = useState('')

  const innerHtml = useMemo(() => {
    if (typeof window === 'undefined') return ''
    const raw = marked.parse(md, { async: false }) as string
    return DOMPurify.sanitize(raw, { USE_PROFILES: { html: true } })
  }, [md])

  const fullHtml = useMemo(() => wrapHtml(innerHtml, subject || 'Observatório do Senado'), [innerHtml, subject])

  const painel = usePainel(async (a) => {
    const r = await pedir(a, '/api/newsletter/admin/stats')
    if (r.ok) setStats(await r.json())
    return r.status
  })
  const { acesso } = painel

  const [falhaRuns, setFalhaRuns] = useState('')
  const [falhaSubs, setFalhaSubs] = useState('')
  const fetchRuns = useCallback(async (a: Acesso) => {
    setRunsLoading(true)
    try {
      const r = await pedir(a, '/api/newsletter/admin/runs')
      if (!r.ok) throw new Error(`a API respondeu ${r.status}`)
      setRuns(((await r.json()) as { runs: Run[] }).runs ?? [])
      setFalhaRuns('')
    } catch (err) {
      setFalhaRuns((err as Error).message)
    } finally {
      setRunsLoading(false)
    }
  }, [])

  const fetchSubscribers = useCallback(async (a: Acesso) => {
    setSubsLoading(true)
    try {
      const r = await pedir(a, '/api/newsletter/admin/subscribers')
      if (!r.ok) throw new Error(`a API respondeu ${r.status}`)
      setSubscribers(((await r.json()) as { subscribers: Subscriber[] }).subscribers ?? [])
      setFalhaSubs('')
    } catch (err) {
      setFalhaSubs((err as Error).message)
    } finally {
      setSubsLoading(false)
    }
  }, [])

  const fetchStats = useCallback(async (a: Acesso) => {
    const r = await pedir(a, '/api/newsletter/admin/stats')
    if (r.ok) setStats(await r.json())
  }, [])

  useEffect(() => {
    if (!acesso) return
    if (tab === 'edicoes') void fetchRuns(acesso)
    if (tab === 'inscritos') void fetchSubscribers(acesso)
  }, [acesso, tab, fetchRuns, fetchSubscribers])

  async function previewRun(run: Run) {
    if (selectedRun?.edicao === run.edicao) {
      setSelectedRun(null)
      return
    }
    const r = await pedir(acesso!, `/api/newsletter/admin/run/${run.edicao}`).catch(() => null)
    if (!r?.ok) {
      setRunLog(`Erro: a prévia de ${run.edicao} não abriu. Tente de novo.`)
      return
    }
    const data = (await r.json()) as Run & { html: string }
    setSelectedRun({ ...run, html: data.html })
  }

  async function vetoRun(edicao: string) {
    const n = stats?.active ?? 0
    const ok = await confirmar({
      titulo: `Vetar a edição ${edicao}?`,
      texto: (
        <p>
          A edição não sai sozinha às 14:00 do dia da prévia. Os {plural(n, 'inscrito ativo', 'inscritos ativos')} não recebem nada por esse envio.
          Depois você ainda pode enviá-la à mão, na lista de edições.
        </p>
      ),
      rotulo: 'Vetar esta edição',
      perigo: true,
    })
    if (ok === null) return
    setRunLog('')
    try {
      const r = await pedir(acesso!, '/api/newsletter/admin/veto', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ edicao }),
      })
      const data = (await r.json().catch(() => ({}))) as { error?: string }
      if (!r.ok) setRunLog(`Erro: ${data.error ?? `a API respondeu ${r.status}`}`)
      else {
        setRunLog(`Edição ${edicao} vetada.`)
        void fetchRuns(acesso!)
      }
    } catch (err) {
      setRunLog(`Erro: não foi possível falar com a API (${String(err)}).`)
    }
  }

  async function sendRun(edicao: string) {
    const n = stats?.active ?? 0
    const ok = await confirmar({
      titulo: `Enviar a edição ${edicao} agora?`,
      texto: (
        <p>
          O e-mail sai agora para <strong>{plural(n, 'pessoa com inscrição ativa', 'pessoas com inscrição ativa')}</strong>. Não dá para desfazer nem para recolher os e-mails já enviados.
        </p>
      ),
      rotulo: `Enviar a ${plural(n, 'pessoa', 'pessoas')}`,
      perigo: true,
    })
    if (ok === null) return
    setSendingRun(edicao)
    setRunLog('')
    try {
      const r = await pedir(acesso!, '/api/newsletter/admin/send-run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ edicao }),
      })
      const data = (await r.json().catch(() => ({}))) as EnvioResultado
      if (!r.ok) setRunLog(`Erro: ${data.error ?? `a API respondeu ${r.status}`}`)
      else {
        setRunLog(resumoEnvio(data))
        void fetchRuns(acesso!)
        void fetchStats(acesso!)
      }
    } catch (err) {
      setRunLog(`Erro: não foi possível falar com a API (${String(err)}).`)
    } finally {
      setSendingRun(null)
    }
  }

  async function sendCustom(mode: 'test' | 'all') {
    if (!subject.trim() || !md.trim()) {
      setLog('Erro: preencha o assunto e o texto.')
      return
    }
    if (mode === 'test' && !testTo.trim()) {
      setLog('Erro: informe o endereço que receberá o teste.')
      return
    }
    const n = stats?.active ?? 0
    const ok = await confirmar(
      mode === 'all'
        ? {
            titulo: 'Enviar este boletim a todos os inscritos?',
            texto: <p>O boletim sai agora para <strong>{plural(n, 'pessoa com inscrição ativa', 'pessoas com inscrição ativa')}</strong>. Não dá para desfazer.</p>,
            rotulo: `Enviar a ${plural(n, 'pessoa', 'pessoas')}`,
            perigo: true,
          }
        : {
            titulo: 'Enviar o teste?',
            texto: <p>Uma pessoa recebe o boletim: <strong>{testTo.trim()}</strong>. Os inscritos não recebem nada.</p>,
            rotulo: 'Enviar o teste a 1 pessoa',
          },
    )
    if (ok === null) return
    setBusy(mode === 'all' ? 'send' : 'test')
    setLog('Enviando.')
    try {
      const r = await pedir(acesso!, '/api/newsletter/admin/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subject, html: fullHtml, test_to: mode === 'test' ? testTo.trim() : undefined }),
      })
      const data = (await r.json().catch(() => ({}))) as EnvioResultado
      if (!r.ok) setLog(`Erro: ${data.error ?? `a API respondeu ${r.status}`}`)
      else {
        setLog(resumoEnvio(data))
        if (mode === 'all') void fetchStats(acesso!)
      }
    } catch (err) {
      setLog(`Erro: não foi possível falar com a API (${String(err)}).`)
    } finally {
      setBusy('idle')
    }
  }

  if (!acesso) return <Entrada titulo="Administração da newsletter" painel={painel} />

  const abas: [Tab, string][] = [['edicoes', 'Edições geradas'], ['inscritos', 'Inscritos'], ['novo', 'Boletim avulso']]

  return (
    <div>
      <CabecalhoAdmin atual="newsletter" titulo="Newsletter" painel={painel} />
      {stats && (
        <p className="apoio">
          <strong>{plural(stats.active, 'inscrito ativo', 'inscritos ativos')}</strong>, {plural(stats.pending, 'aguardando confirmação', 'aguardando confirmação')} e {plural(stats.unsubscribed, 'cancelado', 'cancelados')}.{' '}
          <button type="button" className="link" onClick={() => void fetchStats(acesso!)}>Atualizar números</button>
        </p>
      )}

      <div className="abas" role="tablist" aria-label="Seções da newsletter">
        {abas.map(([t, nome]) => (
          <button key={t} role="tab" id={`aba-${t}`} aria-selected={tab === t} aria-controls="painel-aba" onClick={() => setTab(t)}>{nome}</button>
        ))}
      </div>

      <div id="painel-aba" role="tabpanel" aria-labelledby={`aba-${tab}`}>
        {tab === 'edicoes' && (
          <div>
            {runsLoading && <p>Buscando as edições geradas.</p>}
            {!runsLoading && falhaRuns && (
              <p role="alert">Não foi possível buscar as edições ({falhaRuns}). <button type="button" className="link" onClick={() => void fetchRuns(acesso!)}>Tentar de novo</button></p>
            )}
            {!runsLoading && !falhaRuns && runs.length === 0 && <p>Nenhuma edição foi gerada ainda. A edição do mês anterior é gerada na primeira segunda-feira entre os dias 2 e 8, às 09:00.</p>}
            {runs.length > 0 && (
              <div className={selectedRun ? 'duas' : ''}>
                <div>
                  <ul className="edicoes" aria-label="Edições da newsletter, da mais recente para a mais antiga">
                    {runs.map((run) => (
                      <li key={run.id}>
                        <h3>
                          {run.edicao} <Etiqueta texto={ROTULO_EDICAO[run.status] ?? run.status} />
                        </h3>
                        <p className="apoio">
                          Gerada em {instante(run.computed_at)}.
                          {run.enviados > 0 && ` Enviada a ${run.enviados.toLocaleString('pt-BR')} ${run.enviados === 1 ? 'pessoa' : 'pessoas'}.`}
                        </p>
                        <div className="linha-acoes">
                          <button type="button" className="link" onClick={() => void previewRun(run)}>
                            {selectedRun?.edicao === run.edicao ? 'Fechar a prévia' : 'Ver a prévia'}
                          </button>
                          {['preview', 'vetoed', 'discarded'].includes(run.status) && (
                            <button type="button" className="link" disabled={sendingRun === run.edicao} onClick={() => void sendRun(run.edicao)}>
                              {sendingRun === run.edicao ? 'Enviando' : 'Enviar aos inscritos'}
                            </button>
                          )}
                          {run.status === 'preview' && (
                            <button type="button" className="link perigo" onClick={() => void vetoRun(run.edicao)}>Vetar o envio</button>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                  <Mensagem texto={runLog} />
                </div>
                {selectedRun && (
                  <div>
                    <h3>Prévia da edição {selectedRun.edicao}</h3>
                    <div className="moldura">
                      <iframe title={`Prévia da edição ${selectedRun.edicao}`} srcDoc={selectedRun.html} sandbox="" />
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {tab === 'inscritos' && (
          <div>
            {subsLoading && <p>Buscando os inscritos.</p>}
            {!subsLoading && falhaSubs && (
              <p role="alert">Não foi possível buscar os inscritos ({falhaSubs}). <button type="button" className="link" onClick={() => void fetchSubscribers(acesso!)}>Tentar de novo</button></p>
            )}
            {!subsLoading && !falhaSubs && subscribers.length === 0 && <p>Ainda não há inscritos.</p>}
            {subscribers.length > 0 && (
              <div className="tabela-rolagem">
                <table>
                  <caption className="apoio" style={{ textAlign: 'left', paddingBottom: 8 }}>Pessoas inscritas, da mais recente para a mais antiga</caption>
                  <thead>
                    <tr>
                      <th scope="col" className="num">Nº</th>
                      <th scope="col">E-mail</th>
                      <th scope="col">Situação</th>
                      <th scope="col">Inscrito em</th>
                      <th scope="col">Confirmou em</th>
                    </tr>
                  </thead>
                  <tbody>
                    {subscribers.map((s) => (
                      <tr key={s.id}>
                        <td className="num">{s.id}</td>
                        <td className="mono">{s.email}</td>
                        <td><Etiqueta texto={ROTULO_INSCRITO[s.status] ?? s.status} /></td>
                        <td style={{ whiteSpace: 'nowrap' }}>{instante(s.created_at)}</td>
                        <td style={{ whiteSpace: 'nowrap' }}>{instante(s.confirmed_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {tab === 'novo' && (
          <div className="duas">
            <div>
              <label className="campo">
                Assunto
                <input type="text" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Ex.: Boletim de dezembro de 2026" />
              </label>
              <label className="campo">
                Texto do boletim (Markdown)
                <textarea className="codigo" value={md} onChange={(e) => setMd(e.target.value)} rows={18} spellCheck />
              </label>
              <p className="apoio">O texto aceita títulos, listas, links, negrito e itálico. O link para cancelar a inscrição é acrescentado automaticamente no fim.</p>

              <h3 style={{ marginTop: 24 }}>Enviar um teste</h3>
              <label className="campo">
                Endereço que recebe o teste
                <input type="email" value={testTo} onChange={(e) => setTestTo(e.target.value)} placeholder="endereço de e-mail" />
              </label>
              <button type="button" className="btn sec" onClick={() => void sendCustom('test')} disabled={busy !== 'idle'}>
                {busy === 'test' ? 'Enviando o teste' : 'Enviar o teste a 1 pessoa'}
              </button>

              <h3 style={{ marginTop: 32 }}>Enviar a todos os inscritos</h3>
              <p>O boletim sai agora para {plural(stats?.active ?? 0, 'pessoa com inscrição ativa', 'pessoas com inscrição ativa')}.</p>
              <button type="button" className="btn" onClick={() => void sendCustom('all')} disabled={busy !== 'idle' || !stats?.active}>
                {busy === 'send' ? 'Enviando' : `Enviar a ${plural(stats?.active ?? 0, 'pessoa', 'pessoas')}`}
              </button>
              <Mensagem texto={log} />
            </div>

            <div>
              <h3>Como o boletim aparece</h3>
              <div className="moldura">
                <iframe title="Pré-visualização do boletim" srcDoc={fullHtml} sandbox="" />
              </div>
            </div>
          </div>
        )}
      </div>
      {dialogo}
    </div>
  )
}
