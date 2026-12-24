/**
 * Entrada no painel por passkey (WebAuthn) e sessão no servidor.
 *
 * A senha (X-Admin-Secret) continua valendo; aqui ficam só os dados da passkey,
 * o desafio de uso único e a sessão que nasce depois da passkey. Quem decide se
 * um pedido é do administrador é `services/admin.ts`.
 *
 * Nada do que chega do navegador define RP ID, origem ou conta: os dois primeiros
 * vêm da configuração e a conta é uma só.
 */

import type { Context } from 'hono'
import { getCookie, setCookie } from 'hono/cookie'
import type { Env } from '../types'
import { sha256Hex } from './assinatura'

type Ctx = Context<{ Bindings: Env }>

export const SESSAO_MS = 12 * 60 * 60 * 1000
export const DESAFIO_MS = 5 * 60 * 1000
/** Cadastrar e remover passkey pedem entrada feita há pouco. */
export const RECENTE_MS = 10 * 60 * 1000
export const MAX_PASSKEYS = 20

const COOKIE_SESSAO = '__Host-sessao'
const COOKIE_DESAFIO = '__Host-desafio'
const FORMATO_TOKEN = /^[A-Za-z0-9_-]{43}$/

/** Nome que aparece no gerenciador de senhas. Não identifica pessoa nem máquina. */
export const NOME_CONTA = 'Painel do Observatório do Senado'
/** Identificador opaco da única conta do painel. Não mude: os aparelhos agrupam as passkeys por ele. */
export const ID_CONTA = new Uint8Array(new TextEncoder().encode('observasenado-painel-1'))

// ─── Configuração ────────────────────────────────────────────────────────────

const RP_ID_PADRAO = 'observasenado.org'
const ORIGEM_PADRAO = 'https://observasenado.org'
const HTTPS = /^https:\/\/[a-z0-9.-]+(:\d+)?$/
const LOCALHOST = /^http:\/\/localhost(:\d+)?$/

type EnvPasskey = Pick<Env, 'ENVIRONMENT' | 'PASSKEY_RP_ID' | 'PASSKEY_ORIGENS'>

/** RP ID e origens exatas. `localhost` só é aceito quando ENVIRONMENT não é production. */
export function configPasskey(env: EnvPasskey): { rpID: string; origens: string[] } {
  const desenvolvimento = Boolean(env.ENVIRONMENT) && env.ENVIRONMENT !== 'production'
  const rp = (env.PASSKEY_RP_ID ?? '').trim()
  const rpID = rp && (rp !== 'localhost' || desenvolvimento) ? rp : RP_ID_PADRAO
  const origens = (env.PASSKEY_ORIGENS ?? '')
    .split(',')
    .map((o) => o.trim())
    .filter((o) => HTTPS.test(o) || (desenvolvimento && LOCALHOST.test(o)))
  return { rpID, origens: origens.length > 0 ? origens : [ORIGEM_PADRAO] }
}

export function origemDoPainel(env: EnvPasskey, origem: string | undefined): boolean {
  return origem !== undefined && configPasskey(env).origens.includes(origem)
}

/**
 * Pedido que se vale de cookie: o Origin, quando vem, tem de ser o do site; e em
 * tudo o que grava (não é GET nem HEAD) ele é obrigatório.
 */
export function origemConfere(c: Ctx): boolean {
  const origem = c.req.header('Origin')
  if (origem !== undefined) return origemDoPainel(c.env, origem)
  return c.req.method === 'GET' || c.req.method === 'HEAD'
}

// ─── Cookies e tokens ────────────────────────────────────────────────────────

function novoToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function gravarCookie(c: Ctx, nome: string, valor: string, maxAge: number): void {
  setCookie(c, nome, valor, { path: '/', secure: true, httpOnly: true, sameSite: 'Strict', maxAge })
}

function lerToken(c: Ctx, nome: string): string | null {
  const v = getCookie(c, nome)
  return v && FORMATO_TOKEN.test(v) ? v : null
}

// ─── Sessão ──────────────────────────────────────────────────────────────────

export interface SessaoPainel {
  tokenHash: string
  passkeyId: string | null
  criadaEm: number
  venceEm: number
}

/** Sessão válida do cookie, ou null. Vencida, encerrada ou desconhecida não entra. */
export async function sessaoDoPedido(c: Ctx): Promise<SessaoPainel | null> {
  const token = lerToken(c, COOKIE_SESSAO)
  if (!token) return null
  const tokenHash = await sha256Hex(token)
  const s = await c.env.SENADO_DB.prepare(
    `SELECT passkey_id, criada_em, vence_em FROM admin_sessoes WHERE token_hash = ? AND vence_em > ?`,
  ).bind(tokenHash, Date.now()).first<{ passkey_id: string | null; criada_em: number; vence_em: number }>()
    .catch(() => null) // banco ainda sem migração: vale só a senha
  return s ? { tokenHash, passkeyId: s.passkey_id, criadaEm: s.criada_em, venceEm: s.vence_em } : null
}

/** Abre uma sessão nova (a anterior deste navegador é encerrada) e apaga as vencidas. */
export async function abrirSessao(c: Ctx, passkeyId: string): Promise<number> {
  await encerrarSessao(c)
  const agora = Date.now()
  const venceEm = agora + SESSAO_MS
  const token = novoToken()
  await c.env.SENADO_DB.prepare(`DELETE FROM admin_sessoes WHERE vence_em <= ?`).bind(agora).run()
  await c.env.SENADO_DB.prepare(
    `INSERT INTO admin_sessoes (token_hash, passkey_id, criada_em, vence_em) VALUES (?, ?, ?, ?)`,
  ).bind(await sha256Hex(token), passkeyId, agora, venceEm).run()
  gravarCookie(c, COOKIE_SESSAO, token, SESSAO_MS / 1000)
  return venceEm
}

/** Saída: apaga a sessão no servidor e o cookie. */
export async function encerrarSessao(c: Ctx): Promise<void> {
  const token = lerToken(c, COOKIE_SESSAO)
  if (token) {
    await c.env.SENADO_DB.prepare(`DELETE FROM admin_sessoes WHERE token_hash = ?`).bind(await sha256Hex(token)).run()
  }
  gravarCookie(c, COOKIE_SESSAO, '', 0)
}

// ─── Desafio ─────────────────────────────────────────────────────────────────

export type TipoDesafio = 'cadastro' | 'entrada'

/**
 * Guarda o desafio e prende-o a este navegador por um cookie próprio. `vinculo`
 * amarra o cadastro a quem já entrou (hash da sessão, ou "senha").
 */
export async function guardarDesafio(c: Ctx, tipo: TipoDesafio, desafio: string, vinculo = ''): Promise<void> {
  const agora = Date.now()
  const id = novoToken()
  await c.env.SENADO_DB.prepare(`DELETE FROM admin_desafios WHERE vence_em <= ?`).bind(agora).run()
  await c.env.SENADO_DB.prepare(
    `INSERT INTO admin_desafios (id_hash, tipo, vinculo, desafio, vence_em) VALUES (?, ?, ?, ?, ?)`,
  ).bind(await sha256Hex(id), tipo, vinculo, desafio, agora + DESAFIO_MS).run()
  gravarCookie(c, COOKIE_DESAFIO, id, DESAFIO_MS / 1000)
}

/** Lê e apaga na mesma instrução: o desafio não serve duas vezes, nem quando a conferência falha. */
export async function consumirDesafio(c: Ctx, tipo: TipoDesafio, vinculo = ''): Promise<string | null> {
  const id = lerToken(c, COOKIE_DESAFIO)
  if (!id) return null
  gravarCookie(c, COOKIE_DESAFIO, '', 0)
  const d = await c.env.SENADO_DB.prepare(
    `DELETE FROM admin_desafios WHERE id_hash = ? RETURNING tipo, vinculo, desafio, vence_em`,
  ).bind(await sha256Hex(id)).first<{ tipo: string; vinculo: string; desafio: string; vence_em: number }>()
  if (!d || d.tipo !== tipo || d.vinculo !== vinculo || d.vence_em <= Date.now()) return null
  return d.desafio
}

// ─── Passkeys ────────────────────────────────────────────────────────────────

export interface PasskeyGuardada {
  id: string
  chave_publica: string
  contador: number
  transportes: string
  sincronizavel: number
  sincronizada: number
  apelido: string
  criada_em: number
  usada_em: number | null
}

export async function listarPasskeys(env: Env): Promise<PasskeyGuardada[]> {
  const r = await env.SENADO_DB.prepare(`SELECT * FROM admin_passkeys ORDER BY criada_em, id`).all<PasskeyGuardada>()
  return r.results ?? []
}

export async function acharPasskey(env: Env, id: string): Promise<PasskeyGuardada | null> {
  return env.SENADO_DB.prepare(`SELECT * FROM admin_passkeys WHERE id = ?`).bind(id).first<PasskeyGuardada>()
}

/** Sem a tabela (banco ainda sem migração) não há passkey: a entrada fica só com a senha. */
export async function haPasskey(env: Env): Promise<boolean> {
  const r = await env.SENADO_DB.prepare(`SELECT 1 AS n FROM admin_passkeys LIMIT 1`).first<{ n: number }>().catch(() => null)
  return r !== null
}

/** Apelido digitado, sem caractere de controle e com até 60 letras. */
export function limparApelido(v: unknown): string {
  return typeof v === 'string' ? v.replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) : ''
}

/** Apelido padrão: só a data. Nome de pessoa ou de aparelho nunca é sugerido. */
export function apelidoPadrao(agora = new Date()): string {
  const data = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric' }).format(agora)
  return `Passkey de ${data}`
}
