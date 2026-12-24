/**
 * Entrada no painel por passkey: estado, entrada, saída e cuidado das passkeys.
 * A senha não passa por aqui; ela segue no cabeçalho X-Admin-Secret de cada pedido.
 */

import { Hono } from 'hono'
import { createMiddleware } from 'hono/factory'
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from '@simplewebauthn/server'
import { isoBase64URL } from '@simplewebauthn/server/helpers'
import type { Env } from '../types'
import {
  ID_CONTA, MAX_PASSKEYS, NOME_CONTA,
  abrirSessao, acharPasskey, apelidoPadrao, configPasskey, consumirDesafio, encerrarSessao, guardarDesafio,
  haPasskey, limparApelido, listarPasskeys, origemConfere, origemDoPainel, sessaoDoPedido, type PasskeyGuardada,
} from '../services/acesso'
import { entradaBloqueada, exigirAdmin, exigirEntradaRecente, registrarFalhaDeEntrada, respostaBloqueio, respostaOrigem, type MeioAdmin } from '../services/admin'
import { esc } from '../services/email-base'
import { enviarEmail } from '../services/newsletter'
import { criarLimitePorJanela, ipDoPedido } from '../services/rate-limit'

export const acesso = new Hono<{ Bindings: Env }>()

/** Pedir desafio não exige senha: limita quantos cada IP cria por minuto. */
const permitirDesafio = criarLimitePorJanela(20, 60_000)

/** As cerimônias só existem no navegador: sem o Origin do painel, nada feito. */
const exigirOrigem = createMiddleware<{ Bindings: Env }>(async (c, next) => {
  if (!origemConfere(c)) return respostaOrigem(c)
  await next()
})

const vinculoDe = (meio: MeioAdmin | undefined) => (meio?.tipo === 'sessao' ? meio.sessao.tokenHash : 'senha')
const instanteIso = (ms: number | null) => (ms === null ? null : new Date(ms).toISOString())
const paraTela = (p: PasskeyGuardada) => ({
  id: p.id, apelido: p.apelido, criadaEm: instanteIso(p.criada_em), usadaEm: instanteIso(p.usada_em), sincronizada: p.sincronizada === 1,
})
function transportesDe(p: PasskeyGuardada): string[] {
  try {
    const t: unknown = JSON.parse(p.transportes)
    return Array.isArray(t) ? t.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

/** Só o motivo, nunca o corpo da resposta do aparelho. */
function motivo(err: unknown): string {
  const m = err instanceof Error ? err.message : ''
  if (/counter/i.test(m)) return 'contador não avançou (possível cópia da passkey)'
  if (/origin/i.test(m)) return 'origem inesperada'
  if (/challenge/i.test(m)) return 'desafio diferente'
  if (/RP ID/i.test(m)) return 'domínio inesperado'
  if (/user verif|user presen/i.test(m)) return 'pessoa não confirmada no aparelho'
  return 'resposta inválida'
}

/** Avisa quem administra que as passkeys mudaram. Falha de e-mail não desfaz a mudança. */
async function avisar(env: Env, acao: 'cadastrada' | 'removida', apelido: string): Promise<void> {
  if (!env.ADMIN_PREVIEW_EMAIL || !env.RESEND_API_KEY) return
  const texto = `A passkey "${apelido}" foi ${acao} no painel do Observatório do Senado. Se não foi você, troque a senha do painel e remova as passkeys que não reconhece em ${configPasskey(env).origens[0]}/admin/acesso/.`
  const r = await enviarEmail(env, env.ADMIN_PREVIEW_EMAIL, `Passkey ${acao} no painel`, `<p>${esc(texto)}</p>`, texto)
  if (!r.ok) console.warn('[acesso] aviso por e-mail não saiu')
}

// ─── Estado, entrada e saída ─────────────────────────────────────────────────

acesso.get('/estado', async (c) => {
  const sessao = origemConfere(c) ? await sessaoDoPedido(c) : null
  return c.json({
    autenticado: sessao !== null,
    venceEm: instanteIso(sessao?.venceEm ?? null),
    temPasskey: await haPasskey(c.env),
    // Passkey só funciona no endereço configurado; em outro, a tela mostra só a senha.
    origemAceita: origemDoPainel(c.env, c.req.header('Origin')),
  })
})

acesso.post('/entrada/opcoes', exigirOrigem, async (c) => {
  if (await entradaBloqueada(c) || !permitirDesafio(ipDoPedido(c))) return respostaBloqueio(c)
  if (!(await haPasskey(c.env))) return c.json({ error: 'Não há passkey cadastrada. Entre com a senha.' }, 404)
  // Lista de credenciais vazia de propósito: o aparelho mostra as que tem para este site.
  const opcoes = await generateAuthenticationOptions({ rpID: configPasskey(c.env).rpID, userVerification: 'required' })
  await guardarDesafio(c, 'entrada', opcoes.challenge)
  return c.json(opcoes)
})

acesso.post('/entrada', exigirOrigem, async (c) => {
  if (await entradaBloqueada(c)) return respostaBloqueio(c)
  const recusar = async (porque: string) => {
    console.warn(`[acesso] entrada por passkey recusada: ${porque}`)
    await registrarFalhaDeEntrada(c)
    return c.json({ error: 'A passkey não foi aceita. Tente de novo ou entre com a senha.' }, 401)
  }
  const resposta = await c.req.json<AuthenticationResponseJSON>().catch(() => null)
  const desafio = await consumirDesafio(c, 'entrada')
  if (!desafio) return recusar('desafio vencido, repetido ou de outro pedido')
  const guardada = typeof resposta?.id === 'string' ? await acharPasskey(c.env, resposta.id) : null
  if (!resposta || !guardada) return recusar('passkey desconhecida')
  const { rpID, origens } = configPasskey(c.env)
  try {
    const conta = resposta.response?.userHandle
    if (conta && conta !== isoBase64URL.fromBuffer(ID_CONTA)) return await recusar('passkey de outra conta')
    const r = await verifyAuthenticationResponse({
      response: resposta,
      expectedChallenge: desafio,
      expectedOrigin: origens,
      expectedRPID: rpID,
      requireUserVerification: true,
      credential: {
        id: guardada.id,
        publicKey: new Uint8Array(isoBase64URL.toBuffer(guardada.chave_publica)),
        counter: guardada.contador,
      },
    })
    if (!r.verified) return await recusar('assinatura não confere')
    // Contador lido e gravado em instruções separadas: se outro pedido avançou no meio, este não vale.
    const gravou = await c.env.SENADO_DB.prepare(
      `UPDATE admin_passkeys SET contador = ?, sincronizada = ?, usada_em = ? WHERE id = ? AND contador = ?`,
    ).bind(r.authenticationInfo.newCounter, r.authenticationInfo.credentialBackedUp ? 1 : 0, Date.now(), guardada.id, guardada.contador).run()
    if (gravou.meta.changes !== 1) return await recusar('contador mudou durante a conferência')
  } catch (err) {
    return recusar(motivo(err))
  }
  const venceEm = await abrirSessao(c, guardada.id)
  return c.json({ status: 'ok', venceEm: instanteIso(venceEm) })
})

acesso.post('/sair', exigirOrigem, async (c) => {
  await encerrarSessao(c)
  return c.json({ status: 'ok' })
})

// ─── Cadastro e cuidado das passkeys (só para quem já entrou) ────────────────

acesso.post('/cadastro/opcoes', exigirOrigem, exigirAdmin, exigirEntradaRecente, async (c) => {
  const existentes = await listarPasskeys(c.env)
  if (existentes.length >= MAX_PASSKEYS) return c.json({ error: `O limite é de ${MAX_PASSKEYS} passkeys. Remova uma antes de cadastrar outra.` }, 409)
  const opcoes = await generateRegistrationOptions({
    rpName: 'Observatório do Senado',
    rpID: configPasskey(c.env).rpID,
    userID: ID_CONTA,
    userName: NOME_CONTA,
    userDisplayName: NOME_CONTA,
    attestationType: 'none',
    excludeCredentials: existentes.map((p) => ({ id: p.id, transports: transportesDe(p) })),
    authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
  })
  await guardarDesafio(c, 'cadastro', opcoes.challenge, vinculoDe(c.get('meioAdmin')))
  return c.json(opcoes)
})

acesso.post('/cadastro', exigirOrigem, exigirAdmin, exigirEntradaRecente, async (c) => {
  const corpo = await c.req.json<{ resposta?: RegistrationResponseJSON; apelido?: unknown }>().catch(() => null)
  const recusar = (porque: string, error = 'O cadastro não foi aceito. Tente de novo.') => {
    console.warn(`[acesso] cadastro de passkey recusado: ${porque}`)
    return c.json({ error }, 400)
  }
  const desafio = await consumirDesafio(c, 'cadastro', vinculoDe(c.get('meioAdmin')))
  if (!desafio) return recusar('desafio vencido, repetido ou de outro pedido', 'O pedido de cadastro venceu ou já foi usado. Comece de novo.')
  if (!corpo?.resposta) return recusar('corpo sem resposta')
  const { rpID, origens } = configPasskey(c.env)
  let info
  try {
    const r = await verifyRegistrationResponse({
      response: corpo.resposta,
      expectedChallenge: desafio,
      expectedOrigin: origens,
      expectedRPID: rpID,
      requireUserVerification: true,
    })
    if (!r.verified) return recusar('resposta não confere')
    info = r.registrationInfo
  } catch (err) {
    return recusar(motivo(err))
  }
  const { credential, credentialDeviceType, credentialBackedUp } = info
  const apelido = limparApelido(corpo.apelido) || apelidoPadrao()
  const nova: PasskeyGuardada = {
    id: credential.id,
    chave_publica: isoBase64URL.fromBuffer(new Uint8Array(credential.publicKey)),
    contador: credential.counter,
    transportes: JSON.stringify(credential.transports ?? []),
    sincronizavel: credentialDeviceType === 'multiDevice' ? 1 : 0,
    sincronizada: credentialBackedUp ? 1 : 0,
    apelido,
    criada_em: Date.now(),
    usada_em: null,
  }
  const gravou = await c.env.SENADO_DB.prepare(
    `INSERT INTO admin_passkeys (id, chave_publica, contador, transportes, sincronizavel, sincronizada, apelido, criada_em)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING`,
  ).bind(nova.id, nova.chave_publica, nova.contador, nova.transportes, nova.sincronizavel, nova.sincronizada, nova.apelido, nova.criada_em).run()
  if (gravou.meta.changes !== 1) return c.json({ error: 'Esta passkey já está cadastrada.' }, 409)
  void avisar(c.env, 'cadastrada', apelido)
  return c.json(paraTela(nova), 201)
})

acesso.get('/passkeys', exigirAdmin, async (c) => {
  const lista = await listarPasskeys(c.env)
  return c.json({
    passkeys: lista.map(paraTela),
    // Para o navegador avisar o gerenciador de senhas de quais passkeys ainda valem.
    rpId: configPasskey(c.env).rpID,
    conta: isoBase64URL.fromBuffer(ID_CONTA),
  })
})

acesso.patch('/passkeys/:id', exigirAdmin, async (c) => {
  const corpo = await c.req.json<{ apelido?: unknown }>().catch(() => null)
  const apelido = limparApelido(corpo?.apelido)
  if (!apelido) return c.json({ error: 'Escreva um apelido.' }, 400)
  const r = await c.env.SENADO_DB.prepare(`UPDATE admin_passkeys SET apelido = ? WHERE id = ?`).bind(apelido, c.req.param('id')).run()
  if (r.meta.changes !== 1) return c.json({ error: 'Passkey não encontrada.' }, 404)
  return c.json({ status: 'ok', apelido })
})

/** Remover também encerra as sessões abertas por ela em outros aparelhos. A senha continua valendo. */
acesso.delete('/passkeys/:id', exigirAdmin, exigirEntradaRecente, async (c) => {
  const id = c.req.param('id')
  const p = await acharPasskey(c.env, id)
  if (!p) return c.json({ error: 'Passkey não encontrada.' }, 404)
  const meio = c.get('meioAdmin')
  const atual = meio?.tipo === 'sessao' ? meio.sessao.tokenHash : ''
  await c.env.SENADO_DB.batch([
    c.env.SENADO_DB.prepare(`DELETE FROM admin_passkeys WHERE id = ?`).bind(id),
    c.env.SENADO_DB.prepare(`DELETE FROM admin_sessoes WHERE passkey_id = ? AND token_hash <> ?`).bind(id, atual),
  ])
  void avisar(c.env, 'removida', p.apelido)
  return c.json({ status: 'ok', restantes: (await listarPasskeys(c.env)).length })
})
