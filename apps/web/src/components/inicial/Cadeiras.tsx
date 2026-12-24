'use client'

import { useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import Plenario, { type UfPlenario } from '@/components/Plenario'
import { Campo } from '@/components/ui'
import { buscar, porUf } from '@/lib/inicial'
import { ORDEM_UFS } from '@/lib/plenario'
import { useSemAviso } from '@/lib/aviso-aberto'
import { useEntrouNaTela } from '@/lib/use-entrou-na-tela'
import type { IdsScore } from '@/lib/types'

const MAX_RESULTADOS = 8

/** As 81 cadeiras de quem está em exercício hoje, com a busca por nome ao lado. Nunca usa a lista do prêmio. */
export default function Cadeiras({ scores, uf, aoEscolher }: { scores: IdsScore[] | null; uf: string; aoEscolher: (uf: string) => void }) {
  const [termo, setTermo] = useState('')
  // As cadeiras se preenchem uma vez: assim que o dado chega, se o gráfico já aparece na carga; senão, quando 40% dele
  // entra na tela. Cadeira vazia parada na primeira tela pareceria falta de dado. Na primeira visita, espera o aviso
  // de novidade fechar, para o movimento não acontecer atrás dele.
  const grafico = useRef<HTMLDivElement>(null)
  const entrou = useEntrouNaTela(grafico, 0.4)
  const semAviso = useSemAviso()
  const grupos = useMemo(() => porUf(scores ?? []), [scores])
  const ufs: UfPlenario[] = useMemo(
    () =>
      ORDEM_UFS.map((u) => {
        const lista = grupos.get(u) ?? []
        return {
          uf: u,
          cadeiras: lista.map((s) => ({ nome: s.nome, eleitoEm: s.eleitoEm, cor: '#0047bb' })),
          resumo: scores ? `${lista.length} em exercício` : '',
        }
      }),
    [grupos, scores],
  )
  const emExercicio = useMemo(() => Array.from(grupos.values()).flat(), [grupos])
  const achados = useMemo(() => buscar(emExercicio, termo).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')), [emExercicio, termo])
  const rotulo = scores
    ? `As 81 cadeiras do Senado, três por estado: ${emExercicio.length} com senador em exercício. Escolha um estado.`
    : 'As 81 cadeiras do Senado, três por estado. Escolha um estado.'

  return (
    <div className="mt-6 grid gap-x-6 gap-y-8 lg:grid-cols-12">
      <div className="lg:col-span-7" ref={grafico}>
        <Plenario ufs={ufs} ufEscolhida={uf || null} aoEscolher={aoEscolher} destaque="brasil" rotulo={rotulo} entrada={entrou && semAviso ? 'anima' : 'espera'} />
        <p className="legenda mt-2 max-w-[560px]">
          Cada raio é um estado, com três cadeiras. Cadeira vazia: sem senador em exercício. A fileira de dentro é a das
          cadeiras eleitas em 2022.
        </p>
      </div>
      <div className="lg:col-span-5">
        <p className="corpo max-w-texto">
          São 81 cadeiras, três por estado. Escolha um estado no gráfico para ver quem o representa hoje, ou busque um senador pelo nome.
        </p>
        <h3 className="titulo-bloco mt-8">Buscar pelo nome</h3>
        <Campo
          rotulo="Nome, partido ou estado"
          type="search"
          value={termo}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => setTermo(e.target.value)}
          autoComplete="off"
          className="mt-3"
          ajuda="Busca entre quem está em exercício."
        />
        <div role="status" aria-live="polite" className="apoio mt-3 min-h-[18px] text-tinta-2">
          {termo.trim() && scores ? (achados.length ? `${achados.length} ${achados.length === 1 ? 'senador encontrado' : 'senadores encontrados'}` : 'Nenhum senador em exercício com esse nome, partido ou estado.') : ''}
        </div>
        {achados.length > 0 && (
          <ul className="mt-1 border-t border-tinta">
            {achados.slice(0, MAX_RESULTADOS).map((s) => (
              <li key={s.senadorCod} className="border-b border-linha">
                <Link href={`/senador/${s.senadorCod}/`} prefetch={false} className="flex min-h-11 items-center justify-between gap-3 py-2 hover:bg-azul-lavado">
                  <span className="tabela font-semibold text-tinta">{s.nome}</span>
                  <span className="apoio shrink-0 text-tinta-2">
                    {s.partido}, {s.uf}
                  </span>
                </Link>
              </li>
            ))}
            {achados.length > MAX_RESULTADOS && (
              <li className="apoio py-2 text-tinta-2">
                Mais {achados.length - MAX_RESULTADOS}. Digite mais letras para reduzir a lista.
              </li>
            )}
          </ul>
        )}
      </div>
    </div>
  )
}
