'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { dataPorExtenso, diaSeguinte } from '@/lib/legislatura'
import { useLegislatura } from '@/lib/legislatura-contexto'
import { pedir, type Acesso } from '../acesso'
import { CabecalhoAdmin, Entrada, Mensagem, instante, plural, useConfirmar, usePainel } from '../comum'

const BASE = '/api/premiacao/admin'

type Status = 'rascunho' | 'apurando' | 'apurada' | 'aprovada' | 'divulgada'
type Eixo = 'grande_premio' | 'regional' | 'estadual' | 'tematico'

interface Edicao {
  id: string
  tipo: 'legislatura' | 'ano'
  titulo: string
  subtitulo: string
  periodo: { inicio: string; fim: string }
  periodoEmCurso: boolean
  status: Status
  fonte: string | null
  apuracaoSha256: string | null
  erro: string | null
  apuradoEm: string | null
  aprovadoEm: string | null
  divulgadoEm: string | null
  regua: { mesesMinReferencia: number; mesesMinVitoria: number; minLinhas: number }
}

interface Possivel {
  id: string
  tipo: 'legislatura' | 'ano'
  titulo: string
  periodo: { inicio: string; fim: string }
}

interface Premiado {
  posicao: number
  senadorCod: string
  nome: string
  partido: string
  uf: string
  valor: number
  idsTotal: number
  mesesAtivos: number
  indicador: { rotulo: string; valor: number; unidade: string; detalhe: string }
}

interface Categoria {
  id: string
  eixo: Eixo
  titulo: string
  descricao: string
  elegiveis: number
  vencedor: Premiado
  podio: Premiado[]
  houveDesempate: boolean
}

interface Apuracao {
  metodologiaVersao?: string
  snapshot: string
  apuradoEm: string
  coorte: { avaliados: number; elegiveis: number; concorrentes: number; mesesMinimos: number; mesesMinimosVitoria: number }
  categorias: Categoria[]
}

interface CertResumo {
  codigo: string
  categoria: string
  eixo: Eixo
  pdfGerado: boolean
  pdfSha256: string | null
  enviadoEm: string | null
  envios: number
  envioErro: string | null
  revogadoEm: string | null
  motivoRevogacao: string | null
}

interface SenadorPremiado {
  senadorCod: string
  nome: string
  tratamento: string
  partido: string
  uf: string
  email: string | null
  emailOficial: string | null
  certificados: CertResumo[]
}

/** O que vai no próximo e-mail, como na API: só o que ainda não saiu; se tudo já saiu, é reenvio de todos. */
function noProximoEnvio(s: SenadorPremiado): CertResumo[] {
  const validos = s.certificados.filter((c) => !c.revogadoEm)
  const pendentes = validos.filter((c) => !c.enviadoEm)
  return pendentes.length > 0 ? pendentes : validos
}

interface Snapshot {
  computedAt: string
  total: number
  apto: boolean
}

interface VencedorProntidao {
  senadorCod: string
  nome: string
  tratamento: string
  partido: string
  uf: string
  categorias: { id: string; titulo: string }[]
  email: string | null
  origemEmail: 'oficial' | 'digitado' | 'ausente'
}

interface Prontidao {
  fase: 'apuracao' | 'certificados'
  vencedores: VencedorProntidao[]
  comEmail: number
  semEmail: { senadorCod: string; nome: string }[]
  certificados: number
  pdfsGerados: number
  enviados: number
  proximoPasso: string
}

interface Detalhe {
  edicao: Edicao
  prontidao: Prontidao | null
  apuracao: Apuracao | null
  snapshots: Snapshot[]
  senadores: SenadorPremiado[]
}

const EIXOS: { id: Eixo; nome: string }[] = [
  { id: 'grande_premio', nome: 'Grande Prêmio' },
  { id: 'regional', nome: 'Regionais' },
  { id: 'estadual', nome: 'Estaduais' },
  { id: 'tematico', nome: 'Temáticos' },
]

const ROTULO_STATUS: Record<Status, string> = {
  rascunho: 'Rascunho',
  apurando: 'Apurando',
  apurada: 'Apurada, aguardando aprovação',
  aprovada: 'Aprovada, certificados emitidos',
  divulgada: 'Divulgada ao público',
}

const fmtData = instante

function fmtNum(v: number): string {
  return v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })
}

function Etiqueta({ status }: { status: Status }) {
  return <span className="etiqueta">{ROTULO_STATUS[status]}</span>
}

function Botao({
  children, onClick, tom = 'primario', disabled,
}: { children: React.ReactNode; onClick: () => void; tom?: 'primario' | 'secundario' | 'perigo'; disabled?: boolean }) {
  const cls = { primario: 'btn', secundario: 'btn sec', perigo: 'btn sec' }[tom]
  return <button type="button" onClick={onClick} disabled={disabled} className={cls}>{children}</button>
}

export default function AdminPremiacaoPage() {
  const leg = useLegislatura()
  const [edicoes, setEdicoes] = useState<Edicao[]>([])
  const [possiveis, setPossiveis] = useState<Possivel[]>([])
  const [selecionada, setSelecionada] = useState<string | null>(null)
  const [detalhe, setDetalhe] = useState<Detalhe | null>(null)
  const [eixo, setEixo] = useState<Eixo>('grande_premio')
  const [mensagem, setMensagem] = useState('')
  const [emailTeste, setEmailTeste] = useState('')
  const [emails, setEmails] = useState<Record<string, string>>({})
  const [ocupado, setOcupado] = useState<string | null>(null)
  const [log, setLog] = useState('')
  const { confirmar, dialogo } = useConfirmar()
  const [previa, setPrevia] = useState<{ assunto: string; html: string; para: string | null; anexos: string[] } | null>(null)
  const [minutaSenador, setMinutaSenador] = useState('')
  const [msgMinuta, setMsgMinuta] = useState('')

  const painel = usePainel(entrar)
  const { acesso } = painel

  const chamar = useCallback(
    async (path: string, init: RequestInit = {}) => {
      const r = await pedir(acesso!, `${BASE}${path}`, {
        ...init,
        headers: { 'Content-Type': 'application/json', ...(init.headers ?? {}) },
      })
      const data = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error((data as { error?: string }).error ?? `HTTP ${r.status}`)
      return data
    },
    [acesso],
  )

  async function entrar(a: Acesso): Promise<number> {
    const r = await pedir(a, `${BASE}/edicoes`)
    if (r.ok) {
      const data = await r.json()
      setEdicoes(data.edicoes)
      setPossiveis(data.possiveis)
      if (data.edicoes[0]) setSelecionada((atual) => atual ?? data.edicoes[0].id)
    }
    return r.status
  }

  const carregarLista = useCallback(async () => {
    const data = await chamar('/edicoes')
    setEdicoes(data.edicoes)
    setPossiveis(data.possiveis)
  }, [chamar])

  /** E-mails como vieram da API na última leitura, para saber quais foram alterados na tela. */
  const gravados = useRef<Record<string, string>>({})
  const carregarDetalhe = useCallback(async (id: string) => {
    const data = (await chamar(`/edicoes/${id}`)) as Detalhe
    setDetalhe(data)
    // A releitura automática não apaga o e-mail que está sendo digitado: só troca o que ninguém mudou na tela.
    const lidos = gravados.current
    setEmails((atual) => Object.fromEntries(data.senadores.map((s) => {
      const antes = lidos[s.senadorCod]
      const digitado = atual[s.senadorCod]
      return [s.senadorCod, digitado !== undefined && antes !== undefined && digitado !== antes ? digitado : s.email ?? '']
    })))
    gravados.current = Object.fromEntries(data.senadores.map((s) => [s.senadorCod, s.email ?? '']))
    return data
  }, [chamar])

  useEffect(() => {
    if (acesso && selecionada) void carregarDetalhe(selecionada).catch((e) => setLog(String(e)))
  }, [acesso, selecionada, carregarDetalhe])

  // Apuração em andamento: acompanha até terminar.
  useEffect(() => {
    if (!acesso || detalhe?.edicao.status !== 'apurando') return
    const t = setInterval(async () => {
      const d = await carregarDetalhe(detalhe.edicao.id).catch(() => null)
      if (d && d.edicao.status !== 'apurando') {
        void carregarLista()
        setLog(d.edicao.erro ? `Apuração falhou: ${d.edicao.erro}` : 'Apuração concluída. Revise os vencedores antes de aprovar.')
      }
    }, 3000)
    return () => clearInterval(t)
  }, [acesso, detalhe?.edicao.status, detalhe?.edicao.id, carregarDetalhe, carregarLista])

  // Certificados acabaram de ser aprovados: os PDFs saem em segundo plano.
  const pdfsPendentes = detalhe?.senadores.some((s) => s.certificados.some((c) => !c.pdfGerado)) ?? false
  useEffect(() => {
    if (!acesso || !pdfsPendentes || !detalhe) return
    const t = setInterval(() => void carregarDetalhe(detalhe.edicao.id).catch(() => null), 5000)
    return () => clearInterval(t)
  }, [acesso, pdfsPendentes, detalhe?.edicao.id, carregarDetalhe])

  async function acao(rotulo: string, fn: () => Promise<unknown>, sucesso?: string) {
    setOcupado(rotulo)
    setLog('')
    try {
      await fn()
      if (sucesso) setLog(sucesso)
    } catch (err) {
      setLog(`Erro: ${(err as Error).message}`)
      setOcupado(null)
      return
    }
    // A ação já foi feita: falhar ao reler a tela não pode parecer que ela falhou, para ninguém repetir um envio.
    try {
      if (selecionada) await carregarDetalhe(selecionada)
      await carregarLista()
    } catch {
      setLog(`${sucesso ?? 'Feito.'} Não foi possível atualizar a tela: recarregue a página antes de continuar.`)
    } finally {
      setOcupado(null)
    }
  }

  const ed = detalhe?.edicao
  const categoriasDoEixo = useMemo(
    () => detalhe?.apuracao?.categorias.filter((c) => c.eixo === eixo) ?? [],
    [detalhe, eixo],
  )
  const totalCerts = detalhe?.senadores.reduce((a, s) => a + s.certificados.length, 0) ?? 0
  const enviados = detalhe?.senadores.reduce((a, s) => a + s.certificados.filter((c) => c.enviadoEm).length, 0) ?? 0
  const semEmail = detalhe?.senadores.filter((s) => !s.email).length ?? 0

  async function abrirPdf(codigo: string) {
    const r = await pedir(acesso!, `${BASE}/certificados/${codigo}/pdf`)
    if (!r.ok) {
      setLog(`Erro: não foi possível gerar o PDF (a API respondeu ${r.status}).`)
      return
    }
    window.open(URL.createObjectURL(await r.blob()), '_blank')
    if (selecionada) void carregarDetalhe(selecionada)
  }

  /** Folha interna: só para quem entrou, por isso fetch e blob (um link simples não leva a senha). */
  async function baixarConferencia(codigo: string) {
    const r = await pedir(acesso!, `${BASE}/certificados/${codigo}/pdf?formato=conferencia`)
    if (!r.ok) {
      setLog(`Erro: não foi possível gerar a folha de conferência (a API respondeu ${r.status}).`)
      return
    }
    const url = URL.createObjectURL(await r.blob())
    const a = document.createElement('a')
    a.href = url
    a.download = `conferencia-${codigo}.pdf`
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }

  async function verPrevia(s: SenadorPremiado) {
    try {
      const q = new URLSearchParams({ senador: s.senadorCod })
      if (mensagem.trim()) q.set('mensagem', mensagem.trim())
      if (noProximoEnvio(s).some((c) => c.enviadoEm)) q.set('reenvio', '1')
      setPrevia(await chamar(`/edicoes/${ed!.id}/email-previa?${q}`))
    } catch (err) {
      setLog(`Erro: ${(err as Error).message}`)
    }
  }

  /** Vencedor escolhido para a minuta; por padrão o do Grande Prêmio. */
  const gpCod = detalhe?.apuracao?.categorias.find((c) => c.eixo === 'grande_premio')?.vencedor.senadorCod
  const vencedoresMinuta = detalhe?.prontidao?.vencedores ?? []
  const minutaCod = minutaSenador || gpCod || vencedoresMinuta[0]?.senadorCod || ''

  async function verMinuta() {
    setMsgMinuta('')
    try {
      setPrevia(await chamar(`/edicoes/${ed!.id}/minuta?senador=${encodeURIComponent(minutaCod)}`))
    } catch (err) {
      setMsgMinuta(`Erro: ${(err as Error).message}`)
    }
  }

  async function abrirMinutaPdf(categoria: string) {
    setMsgMinuta('')
    const q = new URLSearchParams({ senador: minutaCod, categoria })
    const r = await pedir(acesso!, `${BASE}/edicoes/${ed!.id}/minuta/certificado?${q}`)
    if (!r.ok) {
      const d = await r.json().catch(() => ({})) as { error?: string }
      setMsgMinuta(`Erro: não foi possível gerar o certificado de amostra (${d.error ?? `a API respondeu ${r.status}`}).`)
      return
    }
    window.open(URL.createObjectURL(await r.blob()), '_blank')
  }

  async function enviarMinuta() {
    if (!ed) return
    const v = vencedoresMinuta.find((x) => x.senadorCod === minutaCod)
    const r = await confirmar({
      titulo: 'Enviar a minuta para você?',
      texto: <p>Sai 1 e-mail com o assunto [MINUTA] para o endereço do administrador, com {plural(v?.categorias.length ?? 1, 'certificado de amostra', 'certificados de amostra')} sem validade em anexo. O gabinete não recebe nada.</p>,
      rotulo: 'Enviar a minuta a 1 pessoa',
    })
    if (r === null) return
    setOcupado('minuta')
    setMsgMinuta('')
    try {
      await chamar(`/edicoes/${ed.id}/minuta/teste`, { method: 'POST', body: JSON.stringify({ senadorCod: minutaCod }) })
      setMsgMinuta('Minuta enviada para o seu e-mail de administrador.')
    } catch (err) {
      setMsgMinuta(`Erro: ${(err as Error).message}`)
    } finally {
      setOcupado(null)
    }
  }

  if (!acesso) return <Entrada titulo="Administração do prêmio" painel={painel} />

  const vencedoresDistintos = new Set(detalhe?.apuracao?.categorias.map((c) => c.vencedor.senadorCod)).size
  const nCategorias = detalhe?.apuracao?.categorias.length ?? 0

  async function aprovar() {
    if (!ed || !detalhe?.apuracao) return
    const r = await confirmar({
      titulo: `Aprovar o resultado de ${ed.titulo}?`,
      texto: (
        <>
          <p>O resultado fica travado e são emitidos <strong>{plural(nCategorias, 'certificado', 'certificados')}</strong>, para <strong>{plural(vencedoresDistintos, 'senador', 'senadores')}</strong>. Nenhum e-mail sai agora.</p>
          {ed.periodoEmCurso && <p><strong>Atenção:</strong> o período desta edição ainda não terminou.</p>}
        </>
      ),
      rotulo: `Aprovar e emitir ${plural(nCategorias, 'certificado', 'certificados')}`,
    })
    if (r === null) return
    void acao('aprovar', () => chamar(`/edicoes/${ed.id}/aprovar`, { method: 'POST' }), 'Resultado aprovado. Os PDFs estão sendo gerados; confira os e-mails antes de enviar.')
  }

  async function divulgar() {
    if (!ed) return
    const r = await confirmar({
      titulo: 'Divulgar o resultado ao público?',
      texto: <p>A página pública do prêmio e a API passam a mostrar os vencedores das <strong>{plural(detalhe?.apuracao?.categorias.length ?? 0, 'categoria', 'categorias')}</strong> desta edição. Dá para recolher a divulgação depois, mas quem já viu a página terá visto.</p>,
      rotulo: 'Divulgar o resultado',
      perigo: true,
    })
    if (r === null) return
    void acao('divulgar', () => chamar(`/edicoes/${ed.id}/divulgar`, { method: 'POST', body: JSON.stringify({ divulgar: true }) }))
  }

  async function recolher() {
    if (!ed) return
    const r = await confirmar({
      titulo: 'Recolher a divulgação?',
      texto: <p>A página pública e a API deixam de mostrar os vencedores das <strong>{plural(detalhe?.apuracao?.categorias.length ?? 0, 'categoria', 'categorias')}</strong> desta edição. Os certificados continuam válidos e os códigos seguem consultáveis.</p>,
      rotulo: 'Recolher a divulgação',
    })
    if (r === null) return
    void acao('recolher', () => chamar(`/edicoes/${ed.id}/divulgar`, { method: 'POST', body: JSON.stringify({ divulgar: false }) }))
  }

  async function cancelarAprovacao() {
    if (!ed) return
    const r = await confirmar({
      titulo: 'Cancelar a aprovação?',
      texto: <p>Os <strong>{plural(totalCerts, 'certificado emitido', 'certificados emitidos')}</strong> serão apagados e o resultado volta a poder ser reapurado. Só é possível porque nenhum foi enviado.</p>,
      rotulo: `Apagar ${plural(totalCerts, 'certificado', 'certificados')}`,
      perigo: true,
    })
    if (r === null) return
    void acao('cancelar', () => chamar(`/edicoes/${ed.id}/cancelar-aprovacao`, { method: 'POST' }))
  }

  async function enviarPendentes() {
    if (!ed || !detalhe) return
    const alvo = detalhe.senadores.filter((s) => s.email && s.certificados.some((c) => !c.enviadoEm && !c.revogadoEm))
    if (alvo.length === 0) {
      setLog('Nenhum senador tem e-mail e certificado pendente.')
      return
    }
    const nCerts = alvo.reduce((a, s) => a + s.certificados.filter((c) => !c.enviadoEm && !c.revogadoEm).length, 0)
    const r = await confirmar({
      titulo: 'Enviar os certificados que faltam?',
      texto: <p>Saem e-mails para <strong>{plural(alvo.length, 'gabinete', 'gabinetes')}</strong>, com <strong>{plural(nCerts, 'certificado', 'certificados')}</strong> em anexo. Quem já recebeu não recebe de novo.</p>,
      rotulo: `Enviar a ${plural(alvo.length, 'gabinete', 'gabinetes')}`,
      perigo: true,
    })
    if (r === null) return
    void acao('enviar-todos', async () => {
      const res = await chamar(`/edicoes/${ed.id}/enviar-pendentes`, { method: 'POST', body: JSON.stringify({ mensagem: mensagem.trim() || undefined }) })
      setLog(`${plural(res.enviados, 'gabinete recebeu', 'gabinetes receberam')} os certificados; ${plural(res.falhas, 'falha', 'falhas')}.${res.falhas ? '\n' + JSON.stringify(res.resultados.filter((x: { ok: boolean }) => !x.ok), null, 2) : ''}`)
    })
  }

  async function enviarUm(s: SenadorPremiado, reenvio: boolean) {
    if (!ed) return
    const n = noProximoEnvio(s).length
    const r = await confirmar({
      titulo: `${reenvio ? 'Reenviar' : 'Enviar'} ${plural(n, 'certificado', 'certificados')}?`,
      texto: <p>Sai 1 e-mail para <strong>{s.email}</strong> (gabinete de {s.nome}), com <strong>{plural(n, 'certificado', 'certificados')}</strong> em anexo.</p>,
      rotulo: `${reenvio ? 'Reenviar' : 'Enviar'} a 1 gabinete`,
      perigo: true,
    })
    if (r === null) return
    void acao(`enviar-${s.senadorCod}`, () => chamar(`/edicoes/${ed.id}/enviar`, { method: 'POST', body: JSON.stringify({ senadorCod: s.senadorCod, mensagem: mensagem.trim() || undefined }) }), `Enviado para ${s.email}.`)
  }

  async function enviarTeste(s: SenadorPremiado) {
    if (!ed) return
    const n = noProximoEnvio(s).length
    const r = await confirmar({
      titulo: 'Enviar o e-mail de teste?',
      texto: <p>Sai 1 e-mail para <strong>{emailTeste.trim()}</strong>, com {plural(n, 'certificado', 'certificados')} de {s.nome} em anexo. O gabinete não recebe nada e o certificado não conta como enviado.</p>,
      rotulo: 'Enviar o teste a 1 pessoa',
    })
    if (r === null) return
    void acao(`teste-${s.senadorCod}`, () => chamar(`/edicoes/${ed.id}/enviar`, { method: 'POST', body: JSON.stringify({ senadorCod: s.senadorCod, mensagem: mensagem.trim() || undefined, paraTeste: emailTeste.trim() }) }), `Teste enviado para ${emailTeste.trim()}.`)
  }

  async function revogar(c: CertResumo) {
    const motivo = await confirmar({
      titulo: `Revogar o certificado ${c.codigo}?`,
      texto: <p>O certificado <strong>{c.categoria}</strong> passa a constar como revogado na consulta pública, com o motivo abaixo. É 1 certificado; os outros do mesmo senador não mudam.</p>,
      rotulo: 'Revogar 1 certificado',
      perigo: true,
      campo: { rotulo: 'Motivo (aparece na consulta pública)', obrigatorio: true },
    })
    if (motivo === null) return
    void acao(`revogar-${c.codigo}`, () => chamar(`/certificados/${c.codigo}/revogar`, { method: 'POST', body: JSON.stringify({ motivo }) }), `Certificado ${c.codigo} revogado.`)
  }

  return (
    <div>
      <CabecalhoAdmin atual="premiacao" titulo="Prêmio Observatório do Senado" painel={painel} />

      <div className="lateral">
        <aside aria-label="Edições do prêmio">
          <h2 style={{ fontSize: 18, lineHeight: '24px' }}>Edições</h2>
          {edicoes.length === 0 && <p>Nenhuma edição foi criada.</p>}
          <ul className="lista-edicoes">
            {edicoes.map((e) => (
              <li key={e.id}>
                <button type="button" onClick={() => setSelecionada(e.id)} aria-current={selecionada === e.id ? 'true' : undefined}>
                  <span style={{ display: 'block' }}>{e.titulo}</span>
                  <span className="apoio">{ROTULO_STATUS[e.status]}{e.periodoEmCurso ? ', período em curso' : ''}</span>
                </button>
              </li>
            ))}
          </ul>
          {possiveis.length > 0 && (
            <>
              <h3 style={{ marginTop: 24 }}>Criar uma edição</h3>
              <ul className="lista-edicoes">
                {possiveis.map((p) => (
                  <li key={p.id}>
                    <button type="button" onClick={() => void acao(`criar-${p.id}`, async () => {
                      await chamar('/edicoes', { method: 'POST', body: JSON.stringify({ id: p.id }) })
                      setSelecionada(p.id)
                    })}>
                      Criar: {p.titulo}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </aside>

        <div style={{ minWidth: 0 }}>
          {!ed && <p>Crie ou selecione uma edição.</p>}
          {ed && (
            <div>
              <section aria-labelledby="ed-titulo">
                <h2 id="ed-titulo">{ed.titulo}</h2>
                <p>{ed.subtitulo}. <Etiqueta status={ed.status} /></p>
                <p className="apoio">
                  Período de {fmtData(ed.periodo.inicio)} a {fmtData(ed.periodo.fim)}. Entram na comparação os senadores com {ed.regua.mesesMinReferencia} meses ou mais de exercício; só disputam o prêmio os que têm {ed.regua.mesesMinVitoria} meses ou mais.
                </p>

                {ed.periodoEmCurso && (
                  <div className="aviso"><h3>Período em curso</h3><p>O período desta edição termina em {fmtData(ed.periodo.fim)}. Uma apuração agora mede um período incompleto.</p></div>
                )}
                {ed.erro && <div className="aviso"><h3>A apuração falhou</h3><p>{ed.erro}</p></div>}

                <div className="resumo"><dl style={{ margin: 0 }}>
                  <dt>Apurada em</dt><dd>{fmtData(ed.apuradoEm)}</dd>
                  <dt>Aprovada em</dt><dd>{fmtData(ed.aprovadoEm)}</dd>
                  <dt>Divulgada em</dt><dd>{fmtData(ed.divulgadoEm)}</dd>
                  <dt>Base do cálculo</dt><dd className="mono">{ed.fonte ?? '—'}</dd>
                  {detalhe?.apuracao && (<><dt>Metodologia</dt><dd>IDS {detalhe.apuracao.metodologiaVersao ?? 'v4'}</dd></>)}
                  {ed.apuracaoSha256 && (<><dt>Código SHA-256 do resultado</dt><dd className="mono">{ed.apuracaoSha256}</dd></>)}
                </dl></div>

                <div className="linha-acoes" style={{ marginTop: 20 }}>
                  {(ed.status === 'rascunho' || ed.status === 'apurada') && (
                    <>
                      <Botao
                        tom={ed.status === 'apurada' ? 'secundario' : 'primario'}
                        disabled={ocupado !== null}
                        onClick={() => void acao('apurar', () => chamar(`/edicoes/${ed.id}/apurar`, { method: 'POST' }),
                          'Apuração iniciada. Passada a data oficial, o IDS é recalculado só com os registros do período e pode levar alguns minutos.')}
                      >
                        {ed.status === 'apurada' ? 'Apurar de novo' : 'Apurar o resultado'}
                      </Botao>
                    </>
                  )}
                  {ed.status === 'apurando' && <p role="status" style={{ margin: 0 }}>Apurando. A página se atualiza sozinha.</p>}
                  {ed.status === 'apurada' && <Botao disabled={ocupado !== null} onClick={() => void aprovar()}>Aprovar o resultado</Botao>}
                  {ed.status === 'aprovada' && (
                    <>
                      <Botao disabled={ocupado !== null} onClick={() => void divulgar()}>Divulgar o resultado</Botao>
                      <Botao tom="secundario" disabled={ocupado !== null || enviados > 0} onClick={() => void cancelarAprovacao()}>Cancelar a aprovação</Botao>
                    </>
                  )}
                  {ed.status === 'divulgada' && <Botao tom="secundario" disabled={ocupado !== null} onClick={() => void recolher()}>Recolher a divulgação</Botao>}
                </div>
                <Mensagem texto={log} />
              </section>

              {detalhe!.apuracao && (
                <section className="secao" aria-labelledby="res-titulo">
                  <h2 id="res-titulo">Resultado{ed.status === 'apurada' ? ' para revisão' : ''}</h2>
                  <p className="apoio">
                    {plural(detalhe!.apuracao.coorte.avaliados, 'avaliado', 'avaliados')}, {detalhe!.apuracao.coorte.elegiveis} na comparação, {detalhe!.apuracao.coorte.concorrentes} concorrentes, {plural(nCategorias, 'categoria', 'categorias')}.
                  </p>
                  <div className="abas" role="tablist" aria-label="Tipos de prêmio">
                    {EIXOS.map((e) => (
                      <button key={e.id} role="tab" aria-selected={eixo === e.id} onClick={() => setEixo(e.id)}>{e.nome}</button>
                    ))}
                  </div>
                  <div className="tabela-rolagem">
                    <table>
                      <caption className="apoio" style={{ textAlign: 'left', paddingBottom: 8 }}>Vencedores de {EIXOS.find((e) => e.id === eixo)?.nome}</caption>
                      <thead>
                        <tr>
                          <th scope="col">Categoria</th>
                          <th scope="col">Vencedor</th>
                          <th scope="col" className="num">Nota</th>
                          <th scope="col">Evidência</th>
                          <th scope="col">2º e 3º lugares</th>
                        </tr>
                      </thead>
                      <tbody>
                        {categoriasDoEixo.map((c) => (
                          <tr key={c.id}>
                            <td><strong>{c.titulo}</strong><span className="apoio" style={{ display: 'block' }}>{plural(c.elegiveis, 'concorrente', 'concorrentes')}</span></td>
                            <td><strong>{c.vencedor.nome}</strong><span className="apoio" style={{ display: 'block' }}>{c.vencedor.partido}, {c.vencedor.uf}, {c.vencedor.mesesAtivos} meses</span></td>
                            <td className="num">{fmtNum(c.vencedor.valor)}{c.houveDesempate && <span className="apoio" style={{ display: 'block' }}>desempate pelo indicador da dimensão</span>}</td>
                            <td className="apoio">{fmtNum(c.vencedor.indicador.valor)} {c.vencedor.indicador.unidade}<span style={{ display: 'block' }}>{c.vencedor.indicador.detalhe}</span></td>
                            <td className="apoio">{c.podio.slice(1).map((p) => <span key={p.senadorCod} style={{ display: 'block' }}>{p.posicao}º {p.nome} ({p.partido}, {p.uf}), {fmtNum(p.valor)}</span>)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}

              {detalhe!.prontidao && (
                <section className="secao" aria-labelledby="pronto-titulo">
                  <h2 id="pronto-titulo">Pronto para enviar?</h2>
                  <p>
                    <strong>{detalhe!.prontidao.comEmail} de {plural(detalhe!.prontidao.vencedores.length, 'vencedor', 'vencedores')}</strong> com e-mail de destino.
                    {detalhe!.prontidao.certificados > 0
                      ? ` PDFs gerados: ${detalhe!.prontidao.pdfsGerados} de ${detalhe!.prontidao.certificados}. Enviados: ${detalhe!.prontidao.enviados}.`
                      : ' Os certificados e os PDFs nascem ao aprovar a edição.'}
                  </p>
                  {detalhe!.prontidao.semEmail.length > 0 && (
                    <div className="aviso" style={{ maxWidth: 'none' }}>
                      <h3>Sem e-mail</h3>
                      <p>{detalhe!.prontidao.semEmail.map((v) => v.nome).join(', ')}. {ed.status === 'apurada' ? 'Depois de aprovar, digite o endereço no bloco de cada senador.' : 'Digite o endereço no bloco de cada senador abaixo.'}</p>
                    </div>
                  )}
                  <div className="tabela-rolagem">
                    <table>
                      <caption className="apoio" style={{ textAlign: 'left', paddingBottom: 8 }}>Destino do e-mail de cada vencedor</caption>
                      <thead>
                        <tr>
                          <th scope="col">Vencedor</th>
                          <th scope="col">Categorias</th>
                          <th scope="col">E-mail</th>
                          <th scope="col">Origem</th>
                        </tr>
                      </thead>
                      <tbody>
                        {detalhe!.prontidao.vencedores.map((v) => (
                          <tr key={v.senadorCod}>
                            <td><strong>{v.nome}</strong><span className="apoio" style={{ display: 'block' }}>{v.partido}, {v.uf}</span></td>
                            <td className="num">{v.categorias.length}</td>
                            <td>{v.email ?? 'sem e-mail'}</td>
                            <td className="apoio">{{ oficial: 'Oficial do Senado', digitado: 'Digitado no painel', ausente: 'Nenhuma' }[v.origemEmail]}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <p><strong>Próximo passo:</strong> {detalhe!.prontidao.proximoPasso}</p>
                </section>
              )}

              {ed.status === 'apurada' && vencedoresMinuta.length > 0 && (
                <section className="secao" aria-labelledby="minuta-titulo">
                  <h2 id="minuta-titulo">Minuta do e-mail</h2>
                  <p className="apoio">Veja e teste o e-mail antes de aprovar. Usa a apuração atual e a arte real do certificado, com a marca MINUTA, SEM VALIDADE e um código que não existe. Nada é gravado e o gabinete não recebe nada.</p>
                  <label className="campo" style={{ maxWidth: 420 }}>
                    Vencedor
                    <select value={minutaCod} onChange={(e) => { setMinutaSenador(e.target.value); setMsgMinuta('') }}>
                      {vencedoresMinuta.map((v) => (
                        <option key={v.senadorCod} value={v.senadorCod}>{v.nome} ({v.partido}, {v.uf}), {plural(v.categorias.length, 'categoria', 'categorias')}</option>
                      ))}
                    </select>
                  </label>
                  <div className="linha-acoes">
                    <Botao tom="secundario" disabled={ocupado !== null} onClick={() => void verMinuta()}>Ver o e-mail</Botao>
                    <Botao disabled={ocupado !== null} onClick={() => void enviarMinuta()}>Enviar a minuta para mim</Botao>
                  </div>
                  <article className="certificado" aria-label="Certificados de amostra">
                  <ul style={{ marginTop: 0, borderTop: 0 }}>
                    {(vencedoresMinuta.find((v) => v.senadorCod === minutaCod)?.categorias ?? []).map((c) => (
                      <li key={c.id}>
                        <span><strong>{c.titulo}</strong></span>
                        <span className="acoes"><button type="button" className="link" onClick={() => void abrirMinutaPdf(c.id)}>Abrir o certificado de amostra</button></span>
                      </li>
                    ))}
                  </ul>
                  </article>
                  <Mensagem texto={msgMinuta} />
                </section>
              )}

              {detalhe!.senadores.length > 0 && (
                <section className="secao" aria-labelledby="cert-titulo">
                  <h2 id="cert-titulo">Certificados e envio</h2>
                  <p>
                    {plural(totalCerts, 'certificado', 'certificados')} para {plural(detalhe!.senadores.length, 'senador', 'senadores')}; {plural(enviados, 'enviado', 'enviados')};{' '}
                    {semEmail > 0 ? `${plural(semEmail, 'senador sem e-mail', 'senadores sem e-mail')}` : 'todos com e-mail'}.{pdfsPendentes ? ' Gerando os PDFs.' : ''}
                  </p>
                  <p className="apoio">O e-mail vem preenchido com o endereço institucional publicado pelo Senado. Troque se quiser enviar a outro endereço do gabinete. O certificado é entregue em PDF, por e-mail.</p>

                  <div className="aviso" style={{ maxWidth: 'none' }}>
                    <label className="campo">
                      Parágrafo a mais no e-mail (opcional)
                      <textarea value={mensagem} onChange={(e) => setMensagem(e.target.value)} rows={3} placeholder={`Ex.: O resultado será divulgado ao público em ${dataPorExtenso(diaSeguinte(leg.fim))}.`} />
                    </label>
                    <label className="campo">
                      Endereço para e-mails de teste
                      <input type="email" value={emailTeste} onChange={(e) => setEmailTeste(e.target.value)} placeholder="endereço de e-mail" />
                    </label>
                    <Botao disabled={ocupado !== null} onClick={() => void enviarPendentes()}>Enviar a todos os que faltam</Botao>
                  </div>

                  {detalhe!.senadores.map((s) => {
                    const algumEnviado = noProximoEnvio(s).some((c) => c.enviadoEm)
                    const alterado = (emails[s.senadorCod] ?? '') !== (s.email ?? '')
                    return (
                      <article key={s.senadorCod} className="certificado" aria-label={`Certificados de ${s.nome}`}>
                        <h3 style={{ marginBottom: 0 }}>{s.tratamento} {s.nome}</h3>
                        <p className="apoio">{s.partido}, {s.uf}. {plural(s.certificados.length, 'certificado', 'certificados')}.</p>
                        <label className="campo" style={{ maxWidth: 420 }}>
                          E-mail do gabinete
                          <input type="email" value={emails[s.senadorCod] ?? ''} onChange={(e) => setEmails({ ...emails, [s.senadorCod]: e.target.value })} />
                        </label>
                        {s.emailOficial && s.email !== s.emailOficial && <p className="apoio">Endereço oficial no Senado: {s.emailOficial}</p>}
                        <div className="linha-acoes">
                          {alterado && (
                            <Botao tom="secundario" disabled={ocupado !== null} onClick={() => void acao(`email-${s.senadorCod}`, () => chamar(`/edicoes/${ed.id}/email`, { method: 'POST', body: JSON.stringify({ senadorCod: s.senadorCod, email: emails[s.senadorCod] }) }), 'E-mail salvo.')}>Salvar o e-mail</Botao>
                          )}
                          <Botao tom="secundario" onClick={() => void verPrevia(s)}>Ver o e-mail</Botao>
                          <Botao tom="secundario" disabled={ocupado !== null || !emailTeste.trim()} onClick={() => void enviarTeste(s)}>Enviar teste</Botao>
                          <Botao disabled={ocupado !== null || !s.email || alterado} onClick={() => void enviarUm(s, algumEnviado)}>{algumEnviado ? 'Reenviar ao gabinete' : 'Enviar ao gabinete'}</Botao>
                        </div>
                        <ul>
                          {s.certificados.map((c) => (
                            <li key={c.codigo}>
                              <span>
                                <strong>{c.categoria}</strong> <span className="mono">{c.codigo}</span>
                                <span className="apoio" style={{ display: 'block' }}>
                                  {c.revogadoEm ? `Revogado em ${fmtData(c.revogadoEm)}${c.motivoRevogacao ? `: ${c.motivoRevogacao}` : ''}`
                                    : c.enviadoEm ? `Enviado em ${fmtData(c.enviadoEm)}${c.envios > 1 ? ` (${c.envios} vezes)` : ''}`
                                    : c.envioErro ? `O envio falhou: ${c.envioErro}` : 'Ainda não enviado'}
                                </span>
                              </span>
                              <span className="acoes">
                                <button type="button" className="link" onClick={() => void abrirPdf(c.codigo)}>{c.pdfGerado ? 'Abrir o PDF' : 'Gerar e abrir o PDF'}</button>
                                <button type="button" className="link" onClick={() => void baixarConferencia(c.codigo)}>Folha de conferência (interna)</button>
                                <a href={`/premiacao/verificar/?codigo=${c.codigo}`} target="_blank" rel="noreferrer">Consulta pública do código</a>
                                {!c.revogadoEm && <button type="button" className="link perigo" onClick={() => void revogar(c)}>Revogar</button>}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </article>
                    )
                  })}
                </section>
              )}
            </div>
          )}
        </div>
      </div>

      {previa && (
        <dialog open aria-label="Prévia do e-mail" style={{ position: 'fixed', inset: 0, margin: 'auto', zIndex: 50, maxWidth: 720, width: 'calc(100vw - 32px)', maxHeight: '90vh', display: 'flex', flexDirection: 'column', padding: 0 }}>
          <div style={{ padding: 16, borderBottom: '1px solid #c9d1dc' }}>
            <p className="apoio" style={{ margin: 0 }}>Para: {previa.para ?? '(sem e-mail)'}</p>
            <p className="apoio" style={{ margin: 0 }}>Assunto: {previa.assunto}</p>
            <p className="apoio">Anexos: {previa.anexos.join(', ')}</p>
            <button type="button" className="btn sec" onClick={() => setPrevia(null)} autoFocus>Fechar a prévia</button>
          </div>
          <iframe title="Prévia do e-mail" srcDoc={previa.html} sandbox="" style={{ flex: 1, minHeight: '55vh' }} />
        </dialog>
      )}
      {dialogo}
    </div>
  )
}
