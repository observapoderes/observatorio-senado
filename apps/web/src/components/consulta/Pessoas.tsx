'use client'

import { useMemo, useState } from 'react'
import type { Contagem, PainelConsulta, Voto } from '@/lib/consulta'
import { data, inteiro, ladoDoVoto, MIN_VOTOS_PERCENTUAL, NOME_VOTO, plural, resumoConsulta, semAcento } from '@/lib/consulta'
import { Campo } from '@/components/ui'
import { BarraContagem, BarraSenado, COR, Legenda, Marca, pctOuContagem } from './Barras'
import { LINK } from './Projetos'
import { useCaminhoDoSenador } from '@/lib/legislatura-contexto'

const LEGENDA: Array<[string, string]> = [[COR.conforme, 'Igual à consulta'], [COR.contrario, 'Diferente da consulta']]
const votou = (c: Contagem) => c.conforme + c.contrario
type Ordem = 'nome' | 'maior' | 'menor'

/** Quem tem poucos votos vai para o fim: 1 de 1 não é "100%". */
function comparar(ordem: Ordem, a: Contagem & { rotulo: string }, b: Contagem & { rotulo: string }): number {
  const nome = a.rotulo.localeCompare(b.rotulo, 'pt-BR')
  if (ordem === 'nome') return nome
  const [pa, pb] = [votou(a) < MIN_VOTOS_PERCENTUAL, votou(b) < MIN_VOTOS_PERCENTUAL]
  if (pa !== pb) return pa ? 1 : -1
  const d = (a.pct ?? 0) - (b.pct ?? 0)
  return (ordem === 'maior' ? -d : d) || nome
}

function Cabecalho({ painel }: { painel: PainelConsulta }) {
  return (
    <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-2">
      <Legenda itens={LEGENDA} />
      {painel.geral.pct !== null && (
        <p className="flex items-center gap-2 text-[14px] text-tinta">
          <span aria-hidden className="h-4 border-l-2 border-tinta" />
          Média do Senado: {inteiro(painel.geral.pct)}
        </p>
      )}
    </div>
  )
}

function Linha({ titulo, detalhe, c, media, onClick }: { titulo: string; detalhe: string; c: Contagem; media: number | null; onClick: () => void }) {
  return (
    <li className="border-b border-linha">
      <button
        type="button"
        onClick={onClick}
        className="grid w-full grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2 px-1 py-3 text-left hover:bg-azul-lavado focus-visible:bg-azul-lavado sm:grid-cols-[17rem_1fr_6rem]"
      >
        <span>
          <span className="font-semibold text-tinta underline decoration-linha underline-offset-4">{titulo}</span>
          <span className="apoio block text-tinta-2">{detalhe}</span>
        </span>
        <span className="order-3 col-span-2 sm:order-none sm:col-span-1"><BarraContagem c={c} media={media} /></span>
        <span className="text-right text-[16px] font-semibold tabular-nums text-tinta">{pctOuContagem(c)}</span>
      </button>
    </li>
  )
}

/** Diz de que é o percentual à direita de cada linha. */
function Colunas({ quem }: { quem: string }) {
  return (
    <p className="tabela mt-5 flex justify-between gap-4 border-b-2 border-tinta px-1 pb-2 font-semibold text-tinta">
      <span>{quem}</span>
      <span>Votos iguais à consulta</span>
    </p>
  )
}

function Ordenar({ valor, onChange }: { valor: Ordem; onChange: (o: Ordem) => void }) {
  return (
    <Campo rotulo="Ordenar por" controle="select" value={valor} onChange={(e: { target: { value: string } }) => onChange(e.target.value as Ordem)}>
      <option value="nome">Nome</option>
      <option value="maior">Mais votos iguais à consulta</option>
      <option value="menor">Mais votos diferentes da consulta</option>
    </Campo>
  )
}

export function Senadores({ painel, onSenador }: { painel: PainelConsulta; onSenador: (c: number) => void }) {
  const [busca, setBusca] = useState('')
  const [uf, setUf] = useState('')
  const [partido, setPartido] = useState('')
  const [ordem, setOrdem] = useState<Ordem>('nome')
  const [antigos, setAntigos] = useState(false)
  const unicos = (f: (s: PainelConsulta['senadores'][number]) => string) =>
    [...new Set(painel.senadores.map(f))].filter(Boolean).sort((a, b) => a.localeCompare(b, 'pt-BR'))
  const lista = useMemo(() => {
    const q = semAcento(busca.trim())
    return painel.senadores
      .filter((s) => (antigos || s.emExercicio) && (!uf || s.uf === uf) && (!partido || s.partido === partido) && (!q || semAcento(s.nome).includes(q)))
      .sort((a, b) => comparar(ordem, { ...a, rotulo: a.nome }, { ...b, rotulo: b.nome }))
  }, [painel, busca, uf, partido, ordem, antigos])

  return (
    <div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_7rem_11rem_auto]">
        <Campo rotulo="Buscar senador" type="search" value={busca} onChange={(e: { target: { value: string } }) => setBusca(e.target.value)} />
        <Campo rotulo="Estado" controle="select" value={uf} onChange={(e: { target: { value: string } }) => setUf(e.target.value)}>
          <option value="">Todos</option>
          {unicos((s) => s.uf).map((x) => <option key={x}>{x}</option>)}
        </Campo>
        <Campo rotulo="Partido atual" controle="select" value={partido} onChange={(e: { target: { value: string } }) => setPartido(e.target.value)}>
          <option value="">Todos</option>
          {unicos((s) => s.partido).map((x) => <option key={x}>{x}</option>)}
        </Campo>
        <Ordenar valor={ordem} onChange={setOrdem} />
      </div>
      <label className="mt-3 flex min-h-11 items-center gap-3 text-[15px] text-tinta">
        <input type="checkbox" className="h-6 w-6 shrink-0 accent-azul" checked={antigos} onChange={(e) => setAntigos(e.target.checked)} />
        Incluir quem já deixou o exercício
      </label>
      <Cabecalho painel={painel} />
      <p className="apoio mt-2 text-tinta-2">
        <span role="status">{lista.length === 0 ? 'Nenhum senador com esses filtros' : plural(lista.length, 'senador', 'senadores')}</span>.
        {lista.length > 0 && ` Quem tem menos de ${MIN_VOTOS_PERCENTUAL} votos aparece com a contagem, sem percentual.`}
      </p>
      {lista.length === 0
        ? (
          <div className="mt-4 border-t border-linha py-6">
            <button type="button" onClick={() => { setBusca(''); setUf(''); setPartido('') }} className={`min-h-11 text-[15px] ${LINK}`}>Limpar filtros</button>
          </div>
        )
        : (
          <>
          <Colunas quem="Senador" />
          <ul className="mt-1">
            {lista.map((s) => (
              <Linha key={s.codigo} titulo={s.nome} detalhe={`${s.partido}-${s.uf}, ${plural(votou(s), 'voto', 'votos')}`} c={s} media={painel.geral.pct} onClick={() => onSenador(s.codigo)} />
            ))}
          </ul>
          </>
        )}
    </div>
  )
}

export function Partidos({ painel, onPartido }: { painel: PainelConsulta; onPartido: (p: string) => void }) {
  const [ordem, setOrdem] = useState<Ordem>('nome')
  const lista = useMemo(
    () => [...painel.partidos].sort((a, b) => comparar(ordem, { ...a, rotulo: a.partido }, { ...b, rotulo: b.partido })),
    [painel, ordem],
  )
  return (
    <div>
      <div className="sm:max-w-xs"><Ordenar valor={ordem} onChange={setOrdem} /></div>
      <Cabecalho painel={painel} />
      <p className="apoio mt-2 max-w-[70ch] text-tinta-2">Cada voto conta para o partido em que o senador estava no dia da votação.</p>
      <Colunas quem="Partido" />
      <ul className="mt-1">
        {lista.map((p) => (
          <Linha key={p.partido} titulo={p.partido} detalhe={`${plural(p.senadores, 'senador', 'senadores')}, ${plural(votou(p), 'voto', 'votos')}`} c={p} media={painel.geral.pct} onClick={() => onPartido(p.partido)} />
        ))}
      </ul>
    </div>
  )
}

function Voltar({ children, onClick }: { children: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={`min-h-11 text-[15px] ${LINK}`}>
      {children}
    </button>
  )
}

function Resumo({ nome, c, geral, partido = false }: { nome: string; c: Contagem; geral: number | null; partido?: boolean }) {
  const n = votou(c)
  const fora = c.semVoto + c.abstencao
  const motivos = '(ausência, licença, abstenção ou presidência da sessão)'
  return (
    <p className="corpo mt-3 max-w-[65ch] text-tinta">
      {n === 0
        ? `${nome} não votou Sim nem Não em nenhum dos projetos que entram na conta.`
        : `De ${plural(n, 'voto', 'votos')} Sim ou Não, ${c.conforme} ${c.conforme === 1 ? 'foi igual' : 'foram iguais'} ao resultado da consulta pública e ${c.contrario} ${c.contrario === 1 ? 'foi diferente' : 'foram diferentes'}.`}
      {n >= MIN_VOTOS_PERCENTUAL && c.pct !== null && geral !== null && ` São ${inteiro(c.pct)} iguais; no Senado inteiro, ${inteiro(geral)}.`}
      {fora > 0 && (partido
        ? ` Em ${plural(fora, 'caso', 'casos')}, um senador do partido não votou Sim nem Não ${motivos}. ${fora === 1 ? 'Ele fica' : 'Eles ficam'} fora do percentual.`
        : ` Em ${plural(fora, 'votação', 'votações')} não houve voto Sim nem Não ${motivos}. ${fora === 1 ? 'Ela fica' : 'Elas ficam'} fora do percentual.`)}
    </p>
  )
}

const VOTOU: Record<Voto, string> = { S: 'Votou Sim', N: 'Votou Não', A: 'Absteve-se', X: 'Não votou' }
const COMPARACAO = { conforme: 'Igual', contrario: 'Diferente', neutro: 'Fora da conta' } as const
const PONTO = <span aria-hidden className="text-tinta-3">·</span>

export function DetalheSenador({ painel, codigo, onVoltar, onProjeto }: { painel: PainelConsulta; codigo: number; onVoltar: () => void; onProjeto: (c: number) => void }) {
  const caminho = useCaminhoDoSenador()
  const s = painel.senadores.find((x) => x.codigo === codigo)
  if (!s) return <div><p className="text-tinta-2">Senador não encontrado neste painel.</p><Voltar onClick={onVoltar}>Ver todos os senadores</Voltar></div>
  const linhas = painel.projetos.flatMap((p) => {
    const v = p.ladoConsulta ? p.votos.find((x) => x.senador === codigo) : undefined
    return v ? [{ p, voto: v.voto, lado: ladoDoVoto(v.voto, p.ladoConsulta) }] : []
  })
  return (
    <div>
      <Voltar onClick={onVoltar}>Ver todos os senadores</Voltar>
      <h2 tabIndex={-1} className="titulo-secao mt-2 focus:outline-none">{s.nome}</h2>
      <p className="text-tinta-2">{s.partido}-{s.uf}{s.emExercicio ? '' : ', fora do exercício'}</p>
      <Resumo nome={s.nome} c={s} geral={painel.geral.pct} />
      <div className="mt-4 max-w-xl"><BarraContagem c={s} media={painel.geral.pct} /></div>
      <Cabecalho painel={painel} />
      <ul className="mt-6 border-t border-tinta sm:hidden">
        {linhas.map(({ p, voto, lado }) => (
          <li key={p.codigo} className="border-b border-linha py-3 text-[14px]">
            <button type="button" onClick={() => onProjeto(p.codigo)} className={`-my-2 min-h-11 ${LINK}`}>{p.identificacao}</button>
            <span className="ml-2 text-tinta-2">{data(p.data)}</span>
            <p className="mt-1 line-clamp-2 text-tinta-2">{p.ementa}</p>
            <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-tinta">
              <span>{VOTOU[voto]}</span>
              {PONTO}
              <span className="tabular-nums">consulta: {resumoConsulta(p)}</span>
              {PONTO}
              <span className="inline-flex items-center gap-1.5 font-medium">
                {lado !== 'neutro' && <Marca cor={COR[lado]} />}
                {COMPARACAO[lado]}
              </span>
            </p>
          </li>
        ))}
      </ul>
      <div className="mt-6 hidden sm:block">
        <table className="tabela-dados">
          <thead>
            <tr><th scope="col">Projeto</th><th scope="col">Consulta</th><th scope="col">Voto</th><th scope="col">Comparação</th></tr>
          </thead>
          <tbody>
            {linhas.map(({ p, voto, lado }) => (
              <tr key={p.codigo} className="align-top">
                <th scope="row" className="max-w-md">
                  <button type="button" onClick={() => onProjeto(p.codigo)} className={LINK}>{p.identificacao}</button>
                  <span className="ml-2 text-tinta-2">{data(p.data)}</span>
                  <span className="apoio mt-1 line-clamp-2 block text-tinta-2">{p.ementa}</span>
                </th>
                <td className="whitespace-nowrap tabular-nums">{resumoConsulta(p)}</td>
                <td className="whitespace-nowrap">{NOME_VOTO[voto]}</td>
                <td className="whitespace-nowrap">
                  <span className="flex items-center gap-2">
                    {lado !== 'neutro' && <Marca cor={COR[lado]} />}
                    {COMPARACAO[lado]}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-6"><a className="ligacao" href={caminho(s.codigo)}>Ver o desempenho completo de {s.nome} no IDS</a></p>
    </div>
  )
}

function veredito(iguais: number, diferentes: number): string {
  if (iguais + diferentes === 1) return iguais ? 'Voto igual à consulta' : 'Voto diferente da consulta'
  if (iguais === diferentes) return 'Partido dividido ao meio'
  return iguais > diferentes ? 'Maioria igual à consulta' : 'Maioria diferente da consulta'
}

export function DetalhePartido({ painel, partido, onVoltar, onProjeto }: { painel: PainelConsulta; partido: string; onVoltar: () => void; onProjeto: (c: number) => void }) {
  const c = painel.partidos.find((x) => x.partido === partido)
  if (!c) return <div><p className="text-tinta-2">Partido não encontrado neste painel.</p><Voltar onClick={onVoltar}>Ver todos os partidos</Voltar></div>
  const linhas = painel.projetos.flatMap((p) => {
    const votos = p.ladoConsulta ? p.votos.filter((v) => v.partido === partido) : []
    const sim = votos.filter((v) => v.voto === 'S').length
    const nao = votos.filter((v) => v.voto === 'N').length
    return sim + nao ? [{ p, sim, nao }] : []
  })
  return (
    <div>
      <Voltar onClick={onVoltar}>Ver todos os partidos</Voltar>
      <h2 tabIndex={-1} className="titulo-secao mt-2 focus:outline-none">{partido}</h2>
      <Resumo nome={partido} c={c} geral={painel.geral.pct} partido />
      <Cabecalho painel={painel} />
      <ul className="mt-6 border-t border-tinta">
        {linhas.map(({ p, sim, nao }) => (
          <li key={p.codigo} className="grid gap-x-8 gap-y-3 border-b border-linha py-4 sm:grid-cols-[minmax(0,1fr)_19rem]">
            <div className="text-[14px]">
              <button type="button" onClick={() => onProjeto(p.codigo)} className={`-my-2 min-h-11 sm:my-0 sm:min-h-0 ${LINK}`}>{p.identificacao}</button>
              <span className="ml-2 text-tinta-2">{data(p.data)}</span>
              <p className="mt-1 line-clamp-2 text-tinta-2">{p.ementa}</p>
            </div>
            <div className="text-[14px]">
              <p className="font-semibold text-tinta">{veredito(p.ladoConsulta === 'S' ? sim : nao, p.ladoConsulta === 'S' ? nao : sim)}</p>
              <div className="mt-2"><BarraSenado sim={sim} nao={nao} quem={partido} /></div>
              <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 tabular-nums text-tinta">
                <span className="inline-flex items-center gap-1.5"><Marca cor={COR.sim} />{sim} Sim</span>
                <span className="inline-flex items-center gap-1.5"><Marca cor={COR.nao} />{nao} Não</span>
                {PONTO}
                <span>consulta: {resumoConsulta(p)}</span>
              </p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}
