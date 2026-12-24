'use client'

import { useEffect, useRef } from 'react'
import Link from 'next/link'
import FotoFundo from '@/components/FotoFundo'
import Simbolo from '@/components/marca/Simbolo'
import { Botao } from '@/components/ui'
import { marcarAviso } from '@/lib/aviso-aberto'
import { CHAVES_DO_ENDERECO } from '@/lib/inicial'

const CHAVE = 'observasenado:aviso-novo'
/** Se o aviso não abrir neste prazo (a página não terminou de carregar), o que esperava por ele segue. */
const PRAZO_PARA_ABRIR_MS = 3000
/** O aviso deixa de abrir depois de 31/03/2027. */
const FIM = Date.parse('2027-04-01T00:00:00-03:00')

/**
 * "Conheça o novo Observatório do Senado": diálogo nativo, só na inicial, uma vez por navegador.
 * Não abre com filtro no endereço, depois do prazo, nem se o navegador não guarda a marca (para não repetir a cada visita).
 * Abre depois de a página pintar; fecha com Esc, "Fechar" e clique fora, e devolve o foco a quem estava com ele.
 */
export default function AvisoNovo() {
  const dialogo = useRef<HTMLDialogElement>(null)
  const anterior = useRef<HTMLElement | null>(null)

  useEffect(() => {
    if (Date.now() >= FIM) return
    const busca = new URLSearchParams(window.location.search)
    if (CHAVES_DO_ENDERECO.some((k) => busca.has(k))) return
    try {
      if (window.localStorage.getItem(CHAVE)) return
    } catch {
      return
    }
    // Vai abrir: o que se move atrás do aviso (as cadeiras) espera ele fechar.
    marcarAviso(true)
    const prazo = setTimeout(() => {
      if (!dialogo.current?.open) marcarAviso(false)
    }, PRAZO_PARA_ABRIR_MS)
    let espera: ReturnType<typeof setTimeout> | undefined
    const abrir = () => {
      // Dois quadros depois do carregamento: a abertura já foi pintada.
      requestAnimationFrame(() => {
        espera = setTimeout(() => {
          const d = dialogo.current
          if (!d || d.open) return
          anterior.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
          d.showModal()
          // O foco inicial do navegador cairia no crédito da foto; vai para "Fechar".
          d.querySelector<HTMLElement>('[data-foco-inicial]')?.focus()
          try {
            window.localStorage.setItem(CHAVE, '1')
          } catch {
            /* sem armazenamento: o aviso só não será lembrado */
          }
        }, 500)
      })
    }
    if (document.readyState === 'complete') abrir()
    else window.addEventListener('load', abrir, { once: true })
    return () => {
      window.removeEventListener('load', abrir)
      clearTimeout(espera)
      clearTimeout(prazo)
      marcarAviso(false)
    }
  }, [])

  const fechar = () => dialogo.current?.close()
  const aoFechar = () => {
    marcarAviso(false)
    const alvo = anterior.current
    if (alvo && alvo.isConnected && alvo !== document.body) alvo.focus()
  }

  return (
    <dialog
      ref={dialogo}
      className="aviso-novo"
      aria-labelledby="aviso-novo-titulo"
      onClose={aoFechar}
      onClick={(e) => {
        if (e.target === e.currentTarget) fechar()
      }}
    >
      <div className="relative">
        <FotoFundo foto="plenario-teto" emCaixa className="!min-h-[168px] sm:!min-h-[168px]">
          <Simbolo versao="branca" className="mb-auto h-16 w-16" />
        </FotoFundo>
        <Botao className="absolute right-3 top-3 focus-visible:outline-white" onClick={fechar} data-foco-inicial>
          Fechar
        </Botao>
      </div>
      <div className="px-4 pb-5 pt-5 sm:px-6">
        <h2 id="aviso-novo-titulo" className="titulo-secao">
          Conheça o novo Observatório do Senado
        </h2>
        <ul className="corpo mt-3 border-t border-linha">
          <li className="border-b border-linha py-2">Os 81 senadores aparecem em cadeiras, três por estado. Escolha o seu e veja quem exerce o mandato hoje.</li>
          <li className="border-b border-linha py-2">Cada senador tem uma página própria, com a nota, a posição e o que entrou no cálculo.</li>
          <li className="border-b border-linha py-2">A planilha com os dados do ranking pode ser baixada.</li>
          <li className="border-b border-linha py-2">O voto de cada senador é comparado ao resultado da consulta pública.</li>
          <li className="border-b border-linha py-2">As correções feitas no cálculo ficam num histórico aberto.</li>
        </ul>
        <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-3">
          <Botao
            variante="principal"
            onClick={() => {
              anterior.current = document.getElementById('seletor-uf')
              fechar()
            }}
          >
            Ver os senadores
          </Botao>
          <Link href="/metodologia/historico/" prefetch={false} className="ligacao inline-flex min-h-11 items-center">
            O que mudou no cálculo
          </Link>
        </div>
      </div>
    </dialog>
  )
}
