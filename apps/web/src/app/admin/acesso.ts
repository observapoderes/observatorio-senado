import {
  browserSupportsWebAuthn, sendSignal, startAuthentication, startRegistration, WebAuthnError,
  type PublicKeyCredentialCreationOptionsJSON, type PublicKeyCredentialRequestOptionsJSON,
} from '@simplewebauthn/browser'

/**
 * Conversa do painel com a API: senha da aba ou sessão aberta por passkey.
 * Tudo o que o painel pede passa por `pedir`, para nenhuma tela montar o acesso por conta própria.
 */

export const API = process.env.NEXT_PUBLIC_API_URL ?? 'https://api.observasenado.org'

/** Como a pessoa entrou. A sessão fica num cookie que o código da página não lê. */
export type Acesso = { tipo: 'senha'; senha: string } | { tipo: 'sessao' }

export interface EstadoAcesso { autenticado: boolean; venceEm: string | null; temPasskey: boolean; origemAceita: boolean }
export interface PasskeyDaLista { id: string; apelido: string; criadaEm: string; usadaEm: string | null; sincronizada: boolean }
export type Resultado<T = undefined> = { ok: true; dados: T } | { ok: false; erro: string; confirmar?: boolean }

// ── Senha da aba ─────────────────────────────────────────────────────────────

/** A senha fica só na aba aberta (sessionStorage) e some ao fechá-la. */
const CHAVE_SESSAO = 'observa_admin_sessao'
const CHAVE_ANTIGA = 'observa_admin_secret_v1'

export function lerSenha(): string {
  try {
    localStorage.removeItem(CHAVE_ANTIGA) // versão anterior guardava a senha para sempre
    return sessionStorage.getItem(CHAVE_SESSAO) ?? ''
  } catch {
    return ''
  }
}
export function guardarSenha(s: string): void {
  try { sessionStorage.setItem(CHAVE_SESSAO, s) } catch { /* navegador sem armazenamento: a senha vale só nesta tela */ }
}
export function apagarSenha(): void {
  try {
    sessionStorage.removeItem(CHAVE_SESSAO)
    localStorage.removeItem(CHAVE_ANTIGA)
  } catch { /* nada a apagar */ }
}

// ── Pedidos ──────────────────────────────────────────────────────────────────

const EVENTO_SAIDA = 'painel:sessao-terminou'
export function ouvirSaida(fn: () => void): () => void {
  window.addEventListener(EVENTO_SAIDA, fn)
  return () => window.removeEventListener(EVENTO_SAIDA, fn)
}

export async function pedir(acesso: Acesso, caminho: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers)
  if (acesso.tipo === 'senha') headers.set('X-Admin-Secret', acesso.senha)
  // Com a senha não vai cookie: assim o painel segue funcionando em endereço sem passkey.
  const r = await fetch(`${API}${caminho}`, { credentials: acesso.tipo === 'sessao' ? 'include' : 'omit', ...init, headers })
  if (r.status === 401 && acesso.tipo === 'sessao') window.dispatchEvent(new Event(EVENTO_SAIDA))
  return r
}

const comCookie = (corpo?: unknown): RequestInit => ({
  method: 'POST',
  credentials: 'include',
  ...(corpo === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) }),
})

async function ler<T>(r: Response): Promise<Resultado<T>> {
  const d = (await r.json().catch(() => ({}))) as { error?: string; confirmar?: boolean }
  if (r.ok) return { ok: true, dados: d as T }
  return { ok: false, erro: d.error ?? `A API respondeu ${r.status}.`, confirmar: d.confirmar }
}

const SEM_API = 'Não foi possível falar com a API. Tente de novo em instantes.'

// ── Estado ───────────────────────────────────────────────────────────────────

/** Nulo quando a API não responde ou não aceita passkey neste endereço: a tela oferece só a senha. */
export async function lerEstado(): Promise<EstadoAcesso | null> {
  try {
    const r = await fetch(`${API}/api/acesso/estado`, { credentials: 'include', signal: AbortSignal.timeout(8000) })
    return r.ok ? ((await r.json()) as EstadoAcesso) : null
  } catch {
    return null
  }
}
export const apiComPasskey = (e: EstadoAcesso | null): boolean => e?.origemAceita === true
/**
 * Só a presença da API do navegador. A consulta detalhada (getClientCapabilities) pode
 * não responder nunca e deixaria a tela de entrada presa; o que faltar no aparelho, o
 * próprio navegador diz na hora de usar.
 */
export const navegadorTemPasskey = (): boolean => browserSupportsWebAuthn()

// ── Cerimônias ───────────────────────────────────────────────────────────────

/** Os navegadores usam o mesmo erro para cancelamento e tempo esgotado. */
function explicar(err: unknown, acao: 'entrada' | 'cadastro'): string {
  const nome = err instanceof Error ? err.name : ''
  const codigo = err instanceof WebAuthnError ? err.code : ''
  if (codigo === 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED' || nome === 'InvalidStateError') return 'Este aparelho já tem uma passkey deste painel.'
  if (nome === 'NotAllowedError' || nome === 'AbortError') {
    return acao === 'entrada'
      ? 'A confirmação foi cancelada ou o tempo acabou. Tente de novo ou entre com a senha.'
      : 'O cadastro foi cancelado ou o tempo acabou. Nada foi gravado.'
  }
  if (nome === 'SecurityError') return 'A passkey só funciona no endereço principal do site, observasenado.org.'
  if (nome === 'NotSupportedError' || nome === 'ConstraintError') return 'Este aparelho não consegue criar passkey com digital, rosto ou PIN.'
  if (err instanceof TypeError) return SEM_API
  return acao === 'entrada' ? 'Não foi possível usar a passkey. Tente de novo ou entre com a senha.' : 'Não foi possível criar a passkey neste aparelho.'
}

export async function entrarComPasskey(): Promise<Resultado> {
  try {
    const o = await ler<PublicKeyCredentialRequestOptionsJSON>(await fetch(`${API}/api/acesso/entrada/opcoes`, comCookie()))
    if (!o.ok) return o
    const resposta = await startAuthentication({ optionsJSON: o.dados })
    const r = await ler(await fetch(`${API}/api/acesso/entrada`, comCookie(resposta)))
    return r.ok ? { ok: true, dados: undefined } : r
  } catch (err) {
    return { ok: false, erro: explicar(err, 'entrada') }
  }
}

export async function cadastrarPasskey(acesso: Acesso, apelido: string): Promise<Resultado<PasskeyDaLista>> {
  try {
    const o = await ler<PublicKeyCredentialCreationOptionsJSON>(await pedir(acesso, '/api/acesso/cadastro/opcoes', comCookie()))
    if (!o.ok) return o
    const resposta = await startRegistration({ optionsJSON: o.dados })
    return await ler<PasskeyDaLista>(await pedir(acesso, '/api/acesso/cadastro', comCookie({ resposta, apelido })))
  } catch (err) {
    return { ok: false, erro: explicar(err, 'cadastro') }
  }
}

/** true quando a API confirmou o encerramento (ou a sessão já não existia). */
export async function sairDaSessao(): Promise<boolean> {
  const r = await fetch(`${API}/api/acesso/sair`, comCookie()).catch(() => null)
  return !!r && (r.ok || r.status === 401)
}

// ── Lista ────────────────────────────────────────────────────────────────────

interface Lista { passkeys: PasskeyDaLista[]; rpId: string; conta: string }

export async function listarPasskeys(acesso: Acesso): Promise<{ status: number; lista: Lista | null }> {
  const r = await pedir(acesso, '/api/acesso/passkeys')
  return { status: r.status, lista: r.ok ? ((await r.json()) as Lista) : null }
}

async function mudar(acesso: Acesso, id: string, init: RequestInit): Promise<Resultado> {
  try {
    const r = await ler(await pedir(acesso, `/api/acesso/passkeys/${encodeURIComponent(id)}`, init))
    return r.ok ? { ok: true, dados: undefined } : r
  } catch {
    return { ok: false, erro: SEM_API }
  }
}
export const renomearPasskey = (acesso: Acesso, id: string, apelido: string) =>
  mudar(acesso, id, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ apelido }) })
export const removerPasskey = (acesso: Acesso, id: string) => mudar(acesso, id, { method: 'DELETE' })

/** Conta ao gerenciador de senhas quais passkeys ainda valem. Nem todo navegador tem isso; a remoção já valeu no servidor. */
export async function avisarGerenciador(lista: Lista): Promise<void> {
  await sendSignal({
    signalName: 'allAcceptedCredentials', rpID: lista.rpId, userID: lista.conta, allAcceptedCredentialIDs: lista.passkeys.map((p) => p.id),
  }).catch(() => undefined)
}
