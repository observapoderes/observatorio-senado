'use client'

import { useEffect, useState } from 'react'
import {
  avisarGerenciador, cadastrarPasskey, entrarComPasskey, lerEstado, listarPasskeys, navegadorTemPasskey, removerPasskey, renomearPasskey,
  type Acesso, type PasskeyDaLista, type Resultado,
} from '../acesso'
import { CabecalhoAdmin, Entrada, Mensagem, instante, plural, useConfirmar, usePainel } from '../comum'

/** Por que não dá para cadastrar aqui; vazio quando dá. */
function impedimento(navegadorOk: boolean, origemOk: boolean): string {
  if (!origemOk) return 'As passkeys só funcionam no endereço principal do site. Abra o painel em https://observasenado.org para cadastrar.'
  if (!navegadorOk) return 'Este navegador não oferece passkey. Use uma versão atual do Chrome, Edge, Firefox ou Safari, num aparelho com digital, rosto ou PIN.'
  return ''
}

export default function AdminAcessoPage() {
  const [passkeys, setPasskeys] = useState<PasskeyDaLista[]>([])
  const [apelido, setApelido] = useState('')
  const [impede, setImpede] = useState('')
  const [ocupado, setOcupado] = useState('')
  const [log, setLog] = useState('')
  const [editando, setEditando] = useState<{ id: string; texto: string } | null>(null)
  /** Mudança que o servidor só aceita depois de uma nova confirmação de quem está usando. */
  const [pendente, setPendente] = useState<{ repetir: () => Promise<void> } | null>(null)
  const { confirmar, dialogo } = useConfirmar()

  const painel = usePainel(async (a) => {
    const { status, lista } = await listarPasskeys(a)
    if (lista) setPasskeys(lista.passkeys)
    return status
  })
  const { acesso } = painel

  useEffect(() => {
    void lerEstado().then((e) => setImpede(impedimento(navegadorTemPasskey(), e?.origemAceita === true)))
  }, [])

  async function recarregar(a: Acesso, avisar = false) {
    const { lista } = await listarPasskeys(a).catch(() => ({ lista: null }))
    if (!lista) return
    setPasskeys(lista.passkeys)
    if (avisar) void avisarGerenciador(lista)
  }

  /** Executa, mostra o resultado e, se o servidor pedir confirmação, guarda a mudança para repetir. */
  async function fazer(rotulo: string, acao: () => Promise<Resultado<unknown>>, depois: () => Promise<void>) {
    setOcupado(rotulo)
    setLog('')
    setPendente(null)
    const r = await acao()
    setOcupado('')
    if (r.ok) return depois()
    if (r.confirmar) setPendente({ repetir: () => fazer(rotulo, acao, depois) })
    else setLog(r.erro)
  }

  async function confirmarEntrada() {
    const p = pendente
    if (!p) return
    setOcupado('confirmar')
    const r = await entrarComPasskey()
    setOcupado('')
    if (r.ok) await p.repetir()
    else setLog(r.erro)
  }

  function cadastrar() {
    if (!acesso) return
    void fazer('cadastrar', () => cadastrarPasskey(acesso, apelido), async () => {
      setApelido('')
      setLog('Passkey cadastrada. Na próxima vez, escolha "Entrar com passkey".')
      await recarregar(acesso)
    })
  }

  function salvarApelido() {
    if (!acesso || !editando) return
    const { id, texto } = editando
    void fazer(id, () => renomearPasskey(acesso, id, texto), async () => {
      setEditando(null)
      setLog('Apelido salvo.')
      await recarregar(acesso)
    })
  }

  async function remover(p: PasskeyDaLista) {
    if (!acesso) return
    const ultima = passkeys.length === 1
    const r = await confirmar({
      titulo: `Remover "${p.apelido}"?`,
      texto: (
        <p>
          Quem usa essa passkey deixa de entrar com ela, e as sessões que ela abriu em outros aparelhos terminam.
          {ultima ? ' É a única cadastrada: depois disso, a entrada é só pela senha.' : ' As outras passkeys e a senha continuam valendo.'}
        </p>
      ),
      rotulo: 'Remover a passkey',
      perigo: true,
    })
    if (r === null) return
    void fazer(p.id, () => removerPasskey(acesso, p.id), async () => {
      setLog(ultima ? 'Passkey removida. A entrada agora é pela senha.' : 'Passkey removida.')
      await recarregar(acesso, true)
    })
  }

  if (!acesso) return <Entrada titulo="Acesso ao painel" painel={painel} />

  return (
    <div>
      <CabecalhoAdmin atual="acesso" titulo="Acesso" painel={painel} />
      <p>
        A passkey substitui a digitação da senha: você confirma com a digital, o rosto ou o PIN do aparelho. A senha do painel continua valendo.
      </p>

      <section className="secao" aria-labelledby="cadastrar-titulo" style={{ marginTop: 32 }}>
        <h2 id="cadastrar-titulo">Cadastrar uma passkey neste aparelho</h2>
        {impede ? <p>{impede}</p> : (
          <form className="cadastro" onSubmit={(e) => { e.preventDefault(); cadastrar() }}>
            <label className="campo">
              Apelido (opcional)
              <input type="text" value={apelido} onChange={(e) => setApelido(e.target.value)} maxLength={60} autoComplete="off" aria-describedby="apelido-apoio" />
            </label>
            <p id="apelido-apoio" className="apoio">Serve para você reconhecer a passkey na lista. Em branco, fica a data de hoje.</p>
            <button type="submit" className="btn" disabled={ocupado !== ''}>{ocupado === 'cadastrar' ? 'Aguardando o aparelho' : 'Cadastrar neste aparelho'}</button>
          </form>
        )}
      </section>

      {pendente && (
        <div className="aviso" role="alert" style={{ marginTop: 24 }}>
          <h3>Confirme que é você</h3>
          <p>Sua entrada foi há mais de 10 minutos. Para cadastrar ou remover passkey, confirme de novo. Se preferir a senha, saia do painel e entre com ela.</p>
          <div className="linha-acoes">
            <button type="button" className="btn sec" onClick={() => void confirmarEntrada()} disabled={ocupado !== ''}>Confirmar com a passkey</button>
            <button type="button" className="link" onClick={() => setPendente(null)}>Desistir da mudança</button>
          </div>
        </div>
      )}
      <Mensagem texto={log} />

      <section className="secao" aria-labelledby="lista-titulo">
        <h2 id="lista-titulo">Passkeys cadastradas</h2>
        {passkeys.length === 0 ? (
          <p>Nenhuma passkey cadastrada. Por enquanto, a entrada é só pela senha.</p>
        ) : (
          <>
            {passkeys.length > 1 && <p className="apoio">{plural(passkeys.length, 'passkey', 'passkeys')}, da mais antiga para a mais nova.</p>}
            <ul className="edicoes">
              {passkeys.map((p) => (
                <li key={p.id}>
                  {editando?.id === p.id ? (
                    <form onSubmit={(e) => { e.preventDefault(); salvarApelido() }}>
                      <label className="campo">
                        Novo apelido
                        <input type="text" value={editando.texto} onChange={(e) => setEditando({ id: p.id, texto: e.target.value })} maxLength={60} autoComplete="off" autoFocus />
                      </label>
                      <div className="linha-acoes">
                        <button type="submit" className="link" disabled={ocupado !== '' || !editando.texto.trim()}>Salvar o apelido</button>
                        <button type="button" className="link" onClick={() => setEditando(null)}>Manter como estava</button>
                      </div>
                    </form>
                  ) : (
                    <>
                      <h3>{p.apelido} {p.sincronizada && <span className="etiqueta">Sincronizada</span>}</h3>
                      <p className="apoio">Cadastrada em {instante(p.criadaEm)}. {p.usadaEm ? `Última entrada em ${instante(p.usadaEm)}.` : 'Ainda não usada para entrar.'}</p>
                      <div className="linha-acoes">
                        <button type="button" className="link" disabled={ocupado !== ''} onClick={() => setEditando({ id: p.id, texto: p.apelido })}>Mudar o apelido</button>
                        <button type="button" className="link perigo" disabled={ocupado !== ''} onClick={() => void remover(p)}>Remover</button>
                      </div>
                    </>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
      {dialogo}
    </div>
  )
}
