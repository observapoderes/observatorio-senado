'use client'

import { useId, useState } from 'react'
import { RotuloDeEnvio } from '@/components/ui'

const API = process.env.NEXT_PUBLIC_API_URL ?? 'https://api.observasenado.org'

type Situacao = 'parado' | 'enviando' | 'ok' | 'erro'

/** Frase do problema para o leitor. A da API vale quando existe; sem ela, a do código de resposta. */
function frase(status: number, doServidor?: string): string {
  if (status === 429) return doServidor ?? 'Muitas tentativas a partir desta conexão. Tente novamente em uma hora.'
  if (status === 503) return doServidor ?? 'Não conseguimos enviar o e-mail de confirmação agora. Tente de novo mais tarde; nada foi gravado.'
  if (status === 400) return doServidor ?? 'Confira o e-mail: o endereço parece incompleto.'
  return doServidor ?? 'Não foi possível processar a inscrição agora. Tente de novo em alguns minutos.'
}

/**
 * Formulário de inscrição. O campo `website` é um honeypot: pessoas não o veem,
 * e a API ignora quem o preenche. A resposta é anunciada por `role="status"`.
 */
export default function NewsletterForm({
  variant = 'block',
  semCabecalho = false,
}: {
  variant?: 'block' | 'inline'
  /** Na página da newsletter o título e a chamada já estão acima do formulário. */
  semCabecalho?: boolean
}) {
  const id = useId()
  const [email, setEmail] = useState('')
  const [website, setWebsite] = useState('')
  const [situacao, setSituacao] = useState<Situacao>('parado')
  const [msg, setMsg] = useState('')

  async function enviar(e: React.FormEvent) {
    e.preventDefault()
    if (!email.trim() || situacao === 'enviando') return
    setSituacao('enviando')
    setMsg('')
    try {
      const r = await fetch(`${API}/api/newsletter/subscribe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), website }),
      })
      const dados = (await r.json().catch(() => ({}))) as { error?: string; message?: string }
      if (!r.ok) {
        setSituacao('erro')
        setMsg(frase(r.status, dados.error))
        return
      }
      setSituacao('ok')
      setMsg(dados.message ?? 'Verifique seu e-mail para confirmar a inscrição.')
      setEmail('')
    } catch {
      setSituacao('erro')
      setMsg('Sem conexão com o servidor. Confira a sua internet e tente de novo.')
    }
  }

  const inline = variant === 'inline'
  const erro = situacao === 'erro'

  const formulario = (
    <form onSubmit={enviar} noValidate={false} className="relative" aria-describedby={`${id}-resposta`}>
      <input
        type="text"
        name="website"
        value={website}
        onChange={(e) => setWebsite(e.target.value)}
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
        className="absolute -left-[9999px] h-px w-px overflow-hidden"
      />
      <label htmlFor={`${id}-email`} className="campo-rotulo">
        Seu e-mail
      </label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          id={`${id}-email`}
          type="email"
          name="email"
          required
          autoComplete="email"
          inputMode="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="seu@email.com"
          aria-invalid={erro ? true : undefined}
          className="campo-controle sm:max-w-sm sm:flex-1"
        />
        <button type="submit" disabled={situacao === 'enviando'} className="botao botao-principal">
          <RotuloDeEnvio parado="Receber a newsletter" enviando="Enviando a confirmação…" ocupado={situacao === 'enviando'} />
        </button>
      </div>
      <div id={`${id}-resposta`} role="status" aria-live="polite" className="mt-3">
        {situacao === 'ok' && (
          <div className="aviso texto-medida">
            <p className="titulo-bloco">{msg}</p>
            <p className="corpo mt-2">
              Abra a mensagem e clique no botão da página que vai abrir. Só depois desse clique a inscrição vale. O link dura 7 dias.
            </p>
            <p className="apoio mt-2 text-tinta-2">
              Não chegou em alguns minutos? Olhe a caixa de spam. Quem já está inscrito não recebe outra confirmação, e o mesmo e-mail só pode pedir uma
              nova a cada 10 minutos.
            </p>
          </div>
        )}
        {erro && <p className="campo-erro">Erro: {msg}</p>}
      </div>
    </form>
  )

  if (inline) return formulario

  return (
    <div className="border border-linha p-4 sm:p-6">
      {!semCabecalho && (
        <>
          <h2 className="titulo-bloco">Receba a newsletter</h2>
          <p className="corpo mb-4 mt-2 texto-medida">
            Uma edição por semana, na segunda-feira, com os votos do Plenário e as mudanças do ranking. Você cancela quando quiser.
          </p>
        </>
      )}
      {formulario}
      <p className="apoio mt-4 text-tinta-2">
        Ao se inscrever, você concorda com a{' '}
        <a href="/privacidade/" className="ligacao">
          política de privacidade
        </a>
        .
      </p>
    </div>
  )
}
