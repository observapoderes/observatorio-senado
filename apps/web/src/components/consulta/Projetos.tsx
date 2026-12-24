'use client'

import { useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import type { PainelConsulta, ProjetoConsulta, SenadorConsulta, Voto } from '@/lib/consulta'
import { data, desfecho, ladoDoVoto, NOME_VOTO, numero, plural, resumoConsulta, semAcento, votosConsulta } from '@/lib/consulta'
import { Botao, Campo } from '@/components/ui'
import { BarraConsulta, BarraSenado, COR, corDoLado, Legenda, Marca } from './Barras'

type Ordem = 'participacao' | 'data' | 'divergencia'
const PAGINA = 15
function divergencia(p: ProjetoConsulta): number {
  const n = p.placar.sim + p.placar.nao
  if (!p.ladoConsulta || !n) return -1
  return (p.ladoConsulta === 'S' ? p.placar.nao : p.placar.sim) / n
}

export const LINK = 'ligacao'

export default function Projetos({ painel, aberto, onAbrir, onSenador }: {
  painel: PainelConsulta
  aberto: number | null
  onAbrir: (codigo: number | null) => void
  onSenador: (codigo: number) => void
}) {
  const [busca, setBusca] = useState('')
  const [ordem, setOrdem] = useState<Ordem>('participacao')
  const alvo = painel.projetos.find((p) => p.codigo === aberto)
  const [todos, setTodos] = useState(Boolean(alvo && !alvo.ladoConsulta))
  const [limite, setLimite] = useState(PAGINA)

  const lista = useMemo(() => {
    const q = semAcento(busca.trim())
    return painel.projetos
      .filter((p) => (todos || p.ladoConsulta) && (!q || semAcento(`${p.identificacao} ${p.ementa}`).includes(q)))
      .sort((a, b) =>
        ordem === 'data' ? b.data.localeCompare(a.data)
          : ordem === 'divergencia' ? divergencia(b) - divergencia(a)
            : votosConsulta(b) - votosConsulta(a))
  }, [painel, busca, ordem, todos])

  // Link direto para um projeto fora da primeira página precisa mostrá-lo.
  const visiveis = lista.slice(0, Math.max(limite, lista.findIndex((p) => p.codigo === aberto) + 1))
  const senadores = useMemo(() => new Map(painel.senadores.map((s) => [s.codigo, s])), [painel])
  const { cobertura } = painel
  const fora = painel.projetos.length - cobertura.projetosNaConta
  const motivos = [
    cobertura.poucosVotos > 0 && `consulta com menos de ${numero(painel.minVotosConsulta)} votos`,
    cobertura.empates > 0 && 'consulta empatada',
    cobertura.semConsulta > 0 && 'sem consulta',
  ].filter(Boolean).join(', ')
  const mostrarTodos = (sim: boolean) => { setTodos(sim); setLimite(PAGINA) }

  return (
    <div>
      <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
        <Campo rotulo="Buscar projeto" type="search" value={busca} placeholder="Número ou assunto" onChange={(e: { target: { value: string } }) => { setBusca(e.target.value); setLimite(PAGINA) }} />
        <Campo rotulo="Ordenar por" controle="select" value={ordem} onChange={(e: { target: { value: string } }) => setOrdem(e.target.value as Ordem)}>
          <option value="participacao">Mais votos na consulta</option>
          <option value="divergencia">Senado votou mais diferente da consulta</option>
          <option value="data">Votação mais recente</option>
        </Campo>
      </div>
      <div className="mt-4">
        <Legenda itens={[[COR.sim, 'Sim'], [COR.nao, 'Não']]} />
      </div>
      <p role="status" className="apoio mt-3 text-tinta-2">
        {lista.length > 0
          ? plural(lista.length, 'projeto', 'projetos')
          : busca.trim() ? `Nenhum projeto encontrado com “${busca.trim()}”.` : 'Nenhum projeto nesta lista.'}
      </p>
      {lista.length === 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-x-6 gap-y-2">
          {busca.trim() && <button type="button" onClick={() => setBusca('')} className={`min-h-11 text-[15px] ${LINK}`}>Limpar a busca</button>}
          {!todos && fora > 0 && (
            <button type="button" onClick={() => mostrarTodos(true)} className={`min-h-11 text-left text-[15px] ${LINK}`}>
              Procurar também nos {numero(fora)} projetos fora da conta
            </button>
          )}
        </div>
      )}

      {lista.length > 0 && (
        <ul className="mt-3 border-t border-tinta">
          {visiveis.map((p) => (
            <Projeto key={p.codigo} p={p} aberto={p.codigo === aberto} onAbrir={onAbrir} senadores={senadores} onSenador={onSenador} />
          ))}
        </ul>
      )}
      <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-2">
        {visiveis.length < lista.length && (
          <Botao onClick={() => setLimite(visiveis.length + PAGINA)}>
            Mostrar mais {Math.min(PAGINA, lista.length - visiveis.length)} de {lista.length - visiveis.length}
          </Botao>
        )}
        {fora > 0 && (
          <label className="flex min-h-11 items-center gap-3 text-[15px] text-tinta">
            <input type="checkbox" className="h-6 w-6 shrink-0 accent-azul" checked={todos} onChange={(e) => mostrarTodos(e.target.checked)} />
            <span>Mostrar também os {numero(fora)} projetos fora da conta ({motivos})</span>
          </label>
        )}
      </div>
    </div>
  )
}

function Numero({ cor, children }: { cor: string; children: ReactNode }) {
  return <span className="inline-flex items-center gap-1.5 whitespace-nowrap"><Marca cor={cor} />{children}</span>
}

const LINHA = 'grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1.5 sm:grid-cols-[4.5rem_1fr_9.5rem]'
const BARRA = 'order-3 col-span-2 sm:order-none sm:col-span-1'
const NUMEROS = 'flex flex-wrap items-center justify-end gap-x-3 tabular-nums text-tinta sm:justify-start'

function Projeto({ p, aberto, onAbrir, senadores, onSenador }: {
  p: ProjetoConsulta
  aberto: boolean
  onAbrir: (codigo: number | null) => void
  senadores: Map<number, SenadorConsulta>
  onSenador: (codigo: number) => void
}) {
  const idPainel = `projeto-${p.codigo}`
  return (
    <li className="border-b border-linha py-5">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_30rem] lg:gap-10">
        <div>
          <h3 tabIndex={-1} className="titulo-bloco focus:outline-none">
            {p.identificacao}
            <span className="apoio ml-2 font-normal text-tinta-2">votado em {data(p.data)}</span>
          </h3>
          <p className="corpo mt-1 max-w-[60ch] font-semibold text-tinta">{desfecho(p)}</p>
          <p className={`apoio mt-1 max-w-[70ch] text-tinta-2 ${aberto ? '' : 'line-clamp-2'}`}>{p.ementa}</p>
        </div>
        <div>
          <dl className="grid gap-y-3 text-[14px]">
            <div className={LINHA}>
              <dt className="text-tinta-2">Consulta</dt>
              <dd className={BARRA}><BarraConsulta p={p} /></dd>
              <dd className={NUMEROS}>
                {p.ladoConsulta
                  ? <Numero cor={corDoLado(p.ladoConsulta)}>{resumoConsulta(p)}</Numero>
                  : p.consulta && votosConsulta(p) > 0
                    ? <><Numero cor={COR.sim}>{numero(p.consulta.sim)} Sim</Numero><Numero cor={COR.nao}>{numero(p.consulta.nao)} Não</Numero></>
                    : resumoConsulta(p)}
              </dd>
            </div>
            <div className={LINHA}>
              <dt className="text-tinta-2">Senado</dt>
              <dd className={BARRA}><BarraSenado sim={p.placar.sim} nao={p.placar.nao} /></dd>
              <dd className={NUMEROS}>
                <Numero cor={COR.sim}>{p.placar.sim} Sim</Numero>
                <Numero cor={COR.nao}>{p.placar.nao} Não</Numero>
              </dd>
            </div>
          </dl>
          <button
            type="button"
            aria-expanded={aberto}
            aria-controls={idPainel}
            onClick={() => onAbrir(aberto ? null : p.codigo)}
            className={`mt-2 min-h-11 text-left text-[15px] ${LINK}`}
          >
            {aberto ? 'Fechar votos' : 'Ver como cada partido e senador votou'}
          </button>
        </div>
      </div>
      {aberto && (
        <div id={idPainel} className="mt-4">
          <VotosPorPartido p={p} senadores={senadores} onSenador={onSenador} />
          <p className="ressalva mt-5 max-w-[80ch]">
            Consulta: {p.consulta ? `${plural(p.consulta.sim, 'voto', 'votos')} Sim e ${numero(p.consulta.nao)} Não` : 'sem dados'}.
            Votação considerada: {p.descricao}{' '}
            <a className="ligacao" href={p.urlConsulta} target="_blank" rel="noopener noreferrer">Consulta no e-Cidadania</a>
            {' · '}
            <a className="ligacao" href={p.urlMateria} target="_blank" rel="noopener noreferrer">Tramitação no Senado</a>
          </p>
        </div>
      )}
    </li>
  )
}

const ORDEM_VOTO: Voto[] = ['S', 'N', 'A', 'X']

function VotosPorPartido({ p, senadores, onSenador }: {
  p: ProjetoConsulta
  senadores: Map<number, SenadorConsulta>
  onSenador: (codigo: number) => void
}) {
  const grupos = useMemo(() => {
    const m = new Map<string, ProjetoConsulta['votos']>()
    for (const v of p.votos) m.set(v.partido, [...(m.get(v.partido) ?? []), v])
    const nome = (codigo: number) => senadores.get(codigo)?.nome ?? ''
    return [...m.entries()]
      .map(([partido, votos]) => ({
        partido,
        total: votos.length,
        porVoto: ORDEM_VOTO
          .map((voto) => ({ voto, votos: votos.filter((v) => v.voto === voto).sort((a, b) => nome(a.senador).localeCompare(nome(b.senador), 'pt-BR')) }))
          .filter((g) => g.votos.length > 0),
      }))
      .sort((a, b) => b.total - a.total || a.partido.localeCompare(b.partido))
  }, [p, senadores])

  const cor = (voto: Voto) => (voto === 'S' ? COR.sim : voto === 'N' ? COR.nao : voto === 'A' ? COR.abstencao : null)
  const comparacao = (voto: Voto) => {
    const lado = ladoDoVoto(voto, p.ladoConsulta)
    return lado === 'conforme' ? ', igual à consulta' : lado === 'contrario' ? ', diferente da consulta' : ''
  }

  return (
    <div className="bg-gelo p-4 sm:p-6">
      <Legenda itens={[[COR.sim, 'Votou Sim'], [COR.nao, 'Votou Não'], [COR.abstencao, 'Absteve-se']]} />
      <p className="apoio mt-2 text-tinta-2">
        {p.ladoConsulta ? `O lado mais votado na consulta foi o ${NOME_VOTO[p.ladoConsulta]}. ` : ''}Toque em um nome para ver todos os votos do senador.
      </p>
      <dl className="mt-4 divide-y divide-linha">
        {grupos.map((g) => (
          <div key={g.partido} className="grid gap-2 py-3 sm:grid-cols-[7.5rem_1fr]">
            <dt className="tabela font-semibold text-tinta sm:pt-1.5">{g.partido}</dt>
            <dd className="grid gap-2">
              {g.porVoto.map(({ voto, votos }) => (
                <div key={voto} role="group" aria-label={`${NOME_VOTO[voto]}: ${plural(votos.length, 'senador', 'senadores')}`} className="grid gap-1.5 sm:grid-cols-[7rem_1fr]">
                  <span className="tabela tabular-nums text-tinta-2 sm:pt-1.5">{NOME_VOTO[voto]} ({votos.length}){comparacao(voto)}</span>
                  <div className="flex flex-wrap gap-2">
                    {votos.map((v) => {
                      const s = senadores.get(v.senador)
                      const c = cor(v.voto)
                      return (
                        <button
                          key={v.senador}
                          type="button"
                          onClick={() => onSenador(v.senador)}
                          title={`${s?.nome} (${g.partido}-${s?.uf}): ${NOME_VOTO[v.voto]}`}
                          className="flex min-h-10 items-center gap-1.5 border border-linha bg-papel px-2.5 text-[13px] text-tinta hover:border-tinta focus-visible:border-tinta sm:min-h-8"
                        >
                          {c ? <Marca cor={c} /> : <span aria-hidden className="inline-block h-[11px] w-[11px] shrink-0 border-[1.5px] border-contorno bg-papel" />}
                          {s?.nome}
                          <span className="sr-only">: {NOME_VOTO[v.voto]}</span>
                        </button>
                      )
                    })}
                  </div>
                </div>
              ))}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
