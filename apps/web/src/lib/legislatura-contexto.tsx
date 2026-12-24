'use client'

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { definirLegislaturaDoBuild } from './api'
import { caminhoArquivoSenador, comoCorrente, lerRespostaLegislatura, type LegislaturaArquivada, type LegislaturaCorrente, type RespostaLegislatura } from './legislatura'
import { caminhoSenador } from './senador'

interface Valor {
  atual: RespostaLegislatura
  /** A fase da legislatura do build mudou depois do build (a legislatura é a mesma). */
  desatualizada: boolean
  /** A API já tem outra legislatura corrente que a do build; null enquanto for a mesma (ou sem resposta). */
  nova: LegislaturaCorrente | null
}

const Contexto = createContext<Valor | null>(null)

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'https://api.observasenado.org'

/**
 * Criado no layout com o valor lido no build. Componentes de servidor chamam `legislaturaCorrenteDoBuild()`.
 * Cada build fala sempre com a legislatura em que foi gerado: todo pedido à API leva o número dela (`definirLegislaturaDoBuild`).
 * Uma leitura de /api/legislatura, depois que a página abre, diz duas coisas:
 * - a mesma legislatura em outra fase (registros, parcial, plena): a página passa a seguir a fase da API;
 * - outra legislatura corrente: o build não vira o de outra legislatura; `nova` guarda a corrente para o aviso.
 */
export function LegislaturaProvider({ valor, children }: { valor: RespostaLegislatura; children: ReactNode }) {
  definirLegislaturaDoBuild(valor.corrente.numero)
  const [atual, setAtual] = useState(valor)
  const [desatualizada, setDesatualizada] = useState(false)
  const [nova, setNova] = useState<LegislaturaCorrente | null>(null)

  useEffect(() => {
    let vivo = true
    fetch(`${API_URL}/api/legislatura`, { signal: AbortSignal.timeout(20_000) })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((corpo) => {
        if (!vivo) return
        const api = lerRespostaLegislatura(corpo)
        if (api.corrente.numero !== valor.corrente.numero) {
          setNova(api.corrente)
        } else if (api.corrente.fase !== valor.corrente.fase) {
          setAtual(api)
          setDesatualizada(true)
        }
      })
      .catch(() => undefined) // sem a resposta, a página fica como foi gerada
    return () => {
      vivo = false
    }
  }, [valor.corrente.numero, valor.corrente.fase])

  return <Contexto.Provider value={{ atual, desatualizada, nova }}>{children}</Contexto.Provider>
}

function useValor(): Valor {
  const v = useContext(Contexto)
  if (!v) throw new Error('useLegislatura fora do LegislaturaProvider')
  return v
}

/** A resposta inteira (corrente e arquivadas), para componentes de cliente. */
export const useLegislaturas = (): RespostaLegislatura => useValor().atual

const ArquivoContexto = createContext<LegislaturaArquivada | null>(null)

/**
 * Páginas do arquivo (/legislatura/<n>/...): dentro dele, `useLegislatura()` devolve a legislatura arquivada
 * (fase plena, com nota), e os componentes do ranking, do perfil e do painel mostram aquela legislatura sem mudar de código.
 */
export function ArquivoProvider({ arquivo, children }: { arquivo: LegislaturaArquivada; children: ReactNode }) {
  return <ArquivoContexto.Provider value={arquivo}>{children}</ArquivoContexto.Provider>
}

/** A legislatura arquivada da página, ou null nas páginas da legislatura corrente. */
export const useArquivo = (): LegislaturaArquivada | null => useContext(ArquivoContexto)

/** Número da legislatura a pedir à API: o do arquivo, ou `undefined` (a corrente) fora dele. */
export const useNumeroDoArquivo = (): number | undefined => useArquivo()?.numero

/** A legislatura da página: a arquivada dentro do arquivo, a corrente fora dele. */
export function useLegislatura() {
  const { corrente } = useLegislaturas()
  const arquivo = useArquivo()
  return useMemo(() => (arquivo ? comoCorrente(arquivo, corrente) : corrente), [arquivo, corrente])
}

/** Endereço da página de um senador: a do arquivo dentro dele, a de sempre fora. */
export function useCaminhoDoSenador(): (codigo: string | number) => string {
  const arquivo = useArquivo()
  return useCallback((codigo) => (arquivo ? caminhoArquivoSenador(arquivo.numero, codigo) : caminhoSenador(codigo)), [arquivo])
}

/** A fase da legislatura do build mudou depois do build: mostra o aviso de página desatualizada. Nas páginas do arquivo, nunca. */
export function useFaseMudou(): boolean {
  const { desatualizada } = useValor()
  return !useArquivo() && desatualizada
}

/** A legislatura corrente da API quando é outra que a do build (nas páginas do arquivo, nunca: elas são do arquivo). */
export function useLegislaturaNova(): LegislaturaCorrente | null {
  const { nova } = useValor()
  return useArquivo() ? null : nova
}
