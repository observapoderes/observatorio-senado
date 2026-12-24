'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { API, apagarSenha, apiComPasskey, entrarComPasskey, guardarSenha, lerEstado, lerSenha, navegadorTemPasskey, ouvirSaida, sairDaSessao, type Acesso, type EstadoAcesso } from './acesso'

/**
 * Peças comuns dos painéis: quem entrou e como, resumo do sistema, entrada,
 * cabeçalho e diálogo de confirmação. A conversa com a API fica em `acesso.ts`.
 */

/** Instante do banco ("2026-12-22 10:44:00", em UTC) ou ISO, como data e hora de Brasília. */
export function instante(s: string | null | undefined): string {
  if (!s) return '—'
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(s) ? `${s}T12:00:00-03:00` : s.includes('T') ? s : `${s.replace(' ', 'T')}Z`)
  if (Number.isNaN(d.getTime())) return s
  const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', ...o }).format(d)
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? fmt({ day: '2-digit', month: '2-digit', year: 'numeric' }) : `${fmt({ day: '2-digit', month: '2-digit', year: 'numeric' })}, ${fmt({ hour: '2-digit', minute: '2-digit' })}`
}

function idadeEmDias(s: string): number | null {
  const t = Date.parse(s.includes('T') ? s : `${s.replace(' ', 'T')}Z`)
  return Number.isNaN(t) ? null : Math.floor((Date.now() - t) / 86_400_000)
}
const haDias = (n: number | null) => (n === null ? '' : n === 0 ? ' (hoje)' : n === 1 ? ' (há 1 dia)' : ` (há ${n} dias)`)

export function plural(n: number, um: string, varios: string): string {
  return `${n.toLocaleString('pt-BR')} ${n === 1 ? um : varios}`
}

// ── Resumo do sistema ────────────────────────────────────────────────────────

interface Saude { ranking_em: string | null; consulta_publica_em: string | null; atrasado: boolean }

export function ResumoSistema() {
  const [s, setS] = useState<Saude | null>(null)
  const [falha, setFalha] = useState(false)
  useEffect(() => {
    let vivo = true
    fetch(`${API}/health`).then((r) => (r.ok ? r.json() : Promise.reject())).then((j) => vivo && setS(j as Saude)).catch(() => vivo && setFalha(true))
    return () => { vivo = false }
  }, [])
  return (
    <section className="aviso resumo" aria-labelledby="resumo-titulo">
      <h3 id="resumo-titulo">Situação dos cálculos</h3>
      {falha && <p>Não foi possível consultar a API agora. Os dados abaixo podem estar desatualizados ou a API pode estar fora do ar.</p>}
      {!s && !falha && <p>Buscando a situação dos cálculos.</p>}
      {s && (
        <dl>
          <dt>Ranking calculado em</dt>
          <dd>{s.ranking_em ? `${instante(s.ranking_em)}${haDias(idadeEmDias(s.ranking_em))}` : 'nunca'}</dd>
          <dt>Painel de voto e consulta pública</dt>
          <dd>{s.consulta_publica_em ? `${instante(s.consulta_publica_em)}${haDias(idadeEmDias(s.consulta_publica_em))}` : 'ainda não calculado'}</dd>
          <dt>Atraso</dt>
          <dd>{s.atrasado ? 'O ranking está atrasado: tem mais de 8 dias. O cálculo semanal não rodou; avise quem cuida do servidor.' : 'Não há. O ranking tem 8 dias ou menos.'}</dd>
        </dl>
      )}
    </section>
  )
}

// ── Quem entrou ──────────────────────────────────────────────────────────────

export type ResultadoEntrada = { ok: true } | { ok: false; erro: string }

export interface Painel {
  /** Nulo enquanto ninguém entrou. */
  acesso: Acesso | null
  /** Procurando uma entrada anterior (senha desta aba ou sessão aberta). */
  procurando: boolean
  /** Há passkey cadastrada, e ela funciona neste endereço e neste navegador. */
  podePasskey: boolean
  aviso: string
  entrarComSenha: (senha: string) => Promise<ResultadoEntrada>
  entrarComPasskey: () => Promise<ResultadoEntrada>
  sair: () => void
}

/**
 * Cuida da entrada de um painel. `carregar` busca os primeiros dados da tela com
 * o acesso recebido e devolve o status HTTP (0 quando a API não respondeu).
 */
export function usePainel(carregar: (a: Acesso) => Promise<number>): Painel {
  const [acesso, setAcesso] = useState<Acesso | null>(null)
  const [procurando, setProcurando] = useState(true)
  const [estado, setEstado] = useState<EstadoAcesso | null>(null)
  const [navegadorOk, setNavegadorOk] = useState(false)
  const [aviso, setAviso] = useState('')
  const carregarRef = useRef(carregar)
  carregarRef.current = carregar

  const abrir = useCallback(async (a: Acesso): Promise<number> => {
    const status = await carregarRef.current(a).catch(() => 0)
    if (status >= 200 && status < 300) {
      if (a.tipo === 'senha') guardarSenha(a.senha)
      setAviso('')
      setAcesso(a)
    }
    return status
  }, [])

  useEffect(() => {
    let vivo = true
    void (async () => {
      const senha = lerSenha()
      setNavegadorOk(navegadorTemPasskey())
      const e = await lerEstado()
      if (!vivo) return
      setEstado(e)
      const entrada: Acesso | null = senha ? { tipo: 'senha', senha } : e?.autenticado ? { tipo: 'sessao' } : null
      const status = entrada ? await abrir(entrada) : 200
      if (!vivo) return
      // Quem já tinha entrado precisa saber que o problema é a API, e não a senha ou a sessão.
      if (status === 0 || status >= 500) setAviso('A API não respondeu e o painel não abriu. Recarregue a página em instantes.')
      setProcurando(false)
    })()
    return () => { vivo = false }
  }, [abrir])

  /** Volta à tela de entrada e relê o estado: as passkeys podem ter mudado desde a abertura. */
  const voltarAEntrada = useCallback(async (motivo: string) => {
    setAcesso(null)
    setAviso(motivo)
    setProcurando(true)
    setEstado(await lerEstado())
    setProcurando(false)
  }, [])

  // A sessão venceu ou foi encerrada em outro aparelho: volta à entrada, com o motivo.
  useEffect(() => ouvirSaida(() => void voltarAEntrada('Sua sessão terminou. Entre de novo para continuar.')), [voltarAEntrada])

  return {
    acesso,
    procurando,
    podePasskey: navegadorOk && apiComPasskey(estado) && estado!.temPasskey,
    aviso,
    entrarComSenha: async (senha) => {
      const status = await abrir({ tipo: 'senha', senha })
      if (status >= 200 && status < 300) return { ok: true }
      if (status === 429) return { ok: false, erro: 'muitas tentativas. Tente de novo em 15 minutos.' }
      if (status === 401) return { ok: false, erro: 'a senha não foi aceita.' }
      return { ok: false, erro: status ? `a API respondeu ${status}. Tente de novo em instantes.` : 'a API não respondeu. Tente de novo em instantes.' }
    },
    entrarComPasskey: async () => {
      const r = await entrarComPasskey()
      if (!r.ok) return r
      const status = await abrir({ tipo: 'sessao' })
      return status >= 200 && status < 300 ? { ok: true } : { ok: false, erro: 'a passkey foi aceita, mas o painel não abriu. Tente de novo ou entre com a senha.' }
    },
    sair: () => {
      apagarSenha()
      void (acesso?.tipo === 'sessao' ? sairDaSessao() : Promise.resolve(true)).then((ok) =>
        voltarAEntrada(ok ? '' : 'A API não respondeu e a sessão continua aberta neste aparelho. Recarregue a página e saia de novo.'))
    },
  }
}

// ── Cabeçalho e entrada ──────────────────────────────────────────────────────

const PAINEIS = [
  ['newsletter', '/admin/newsletter/', 'Newsletter'],
  ['premiacao', '/admin/premiacao/', 'Prêmio'],
  ['acesso', '/admin/acesso/', 'Acesso'],
] as const

export function CabecalhoAdmin({ atual, titulo, painel }: { atual: (typeof PAINEIS)[number][0]; titulo: string; painel: Painel }) {
  return (
    <>
      <div className="topo">
        <nav aria-label="Painéis">
          {PAINEIS.map(([id, href, nome]) => (
            <a key={id} href={href} aria-current={atual === id ? 'page' : undefined}>{nome}</a>
          ))}
        </nav>
        <button type="button" className="link" onClick={painel.sair}>{painel.acesso?.tipo === 'senha' ? 'Sair e esquecer a senha' : 'Sair do painel'}</button>
      </div>
      <h1>{titulo}</h1>
      {atual !== 'acesso' && <ResumoSistema />}
    </>
  )
}

export function Entrada({ titulo, painel }: { titulo: string; painel: Painel }) {
  const [senha, setSenha] = useState('')
  const [erro, setErro] = useState('')
  const [erroPasskey, setErroPasskey] = useState('')
  const [ocupado, setOcupado] = useState<'' | 'senha' | 'passkey'>('')
  const { podePasskey } = painel

  async function comPasskey() {
    setOcupado('passkey')
    setErro('')
    setErroPasskey('')
    const r = await painel.entrarComPasskey()
    setOcupado('')
    if (!r.ok) setErroPasskey(r.erro)
  }

  return (
    <div className="entrada">
      <h1>{titulo}</h1>
      {painel.procurando ? <p role="status">Verificando se você já entrou.</p> : (
        <>
          <p>Área restrita a quem administra o Observatório.</p>
          {painel.aviso && <p className="mensagem" role="status">{painel.aviso}</p>}
          {podePasskey && (
            <div className="com-passkey">
              <button type="button" className="btn" onClick={() => void comPasskey()} disabled={ocupado !== ''} aria-describedby="passkey-apoio">
                {ocupado === 'passkey' ? 'Aguardando o aparelho' : 'Entrar com passkey'}
              </button>
              <p id="passkey-apoio" className="apoio">Confirme com a digital, o rosto ou o PIN do aparelho.</p>
              {erroPasskey && <p className="mensagem" role="alert">{erroPasskey}</p>}
            </div>
          )}
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              setOcupado('senha')
              setErro('')
              setErroPasskey('')
              const r = await painel.entrarComSenha(senha)
              setOcupado('')
              if (!r.ok) setErro(`Erro: ${r.erro}`)
            }}
          >
            {podePasskey && <h2>Ou entre com a senha</h2>}
            <label className="campo">
              Senha do painel
              <input type="password" value={senha} onChange={(e) => setSenha(e.target.value)} autoComplete="current-password" autoFocus={!podePasskey} required
                className={erro ? 'erro-campo' : ''} aria-invalid={erro ? true : undefined} aria-describedby={erro ? 'erro-senha senha-apoio' : 'senha-apoio'} />
              {erro && <span id="erro-senha" className="erro-texto" role="alert">{erro}</span>}
            </label>
            <button type="submit" className={podePasskey ? 'btn sec' : 'btn'} disabled={ocupado !== '' || !senha}>{ocupado === 'senha' ? 'Verificando a senha' : 'Entrar com a senha'}</button>
            <p id="senha-apoio" className="apoio" style={{ marginTop: 12 }}>A senha fica guardada só nesta aba e é apagada quando você a fecha.</p>
          </form>
        </>
      )}
    </div>
  )
}

// ── Confirmação ──────────────────────────────────────────────────────────────

export interface PedidoConfirmacao {
  titulo: string
  /** O que acontece e quantas pessoas ou certificados são atingidos. */
  texto: React.ReactNode
  rotulo: string
  /** Ação que não se desfaz: botão em `brasil`. */
  perigo?: boolean
  /** Campo de texto pedido junto (por exemplo o motivo de uma revogação). */
  campo?: { rotulo: string; obrigatorio?: boolean }
}
/** `null` = a pessoa desistiu; senão, o texto do campo (vazio quando não houve campo). */
type Resposta = string | null

export function useConfirmar() {
  const [pedido, setPedido] = useState<PedidoConfirmacao | null>(null)
  const resolver = useRef<((r: Resposta) => void) | null>(null)
  const confirmar = useCallback(
    (p: PedidoConfirmacao) => new Promise<Resposta>((res) => { resolver.current = res; setPedido(p) }),
    [],
  )
  const fechar = (r: Resposta) => {
    resolver.current?.(r)
    resolver.current = null
    setPedido(null)
  }
  return { confirmar, dialogo: pedido ? <Dialogo pedido={pedido} onFechar={fechar} /> : null }
}

function Dialogo({ pedido, onFechar }: { pedido: PedidoConfirmacao; onFechar: (r: Resposta) => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [texto, setTexto] = useState('')
  const [erro, setErro] = useState(false)
  useEffect(() => {
    const d = ref.current
    if (d && !d.open) d.showModal()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-labelledby="dlg-titulo"
      onCancel={(e) => { e.preventDefault(); onFechar(null) }}
      onClick={(e) => { if (e.target === ref.current) onFechar(null) }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (pedido.campo?.obrigatorio && !texto.trim()) { setErro(true); return }
          onFechar(texto.trim())
        }}
      >
        <h2 id="dlg-titulo" style={{ fontSize: 22, lineHeight: '26px' }}>{pedido.titulo}</h2>
        <div style={{ marginBottom: 16 }}>{pedido.texto}</div>
        {pedido.campo && (
          <label className="campo">
            {pedido.campo.rotulo}
            <input type="text" value={texto} onChange={(e) => { setTexto(e.target.value); setErro(false) }} className={erro ? 'erro-campo' : ''} autoFocus />
            {erro && <span className="erro-texto" role="alert">Erro: preencha este campo.</span>}
          </label>
        )}
        <div className="linha-acoes">
          <button type="button" className="btn sec" onClick={() => onFechar(null)} autoFocus={!pedido.campo}>Voltar sem fazer nada</button>
          <button type="submit" className={`btn${pedido.perigo ? ' perigo' : ''}`}>{pedido.rotulo}</button>
        </div>
      </form>
    </dialog>
  )
}

export function Mensagem({ texto }: { texto: string }) {
  if (!texto) return null
  return <p className="mensagem" role="status">{texto}</p>
}
