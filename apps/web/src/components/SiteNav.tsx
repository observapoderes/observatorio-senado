'use client'

import { useEffect, useRef } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useLegislaturas } from '@/lib/legislatura-contexto'

// Ordem e destinos: seção "Navegação" do BACKLOG. `mais: true` = só dentro de "Mais" no celular.
const NAV = [
  { href: '/', rotulo: 'Senadores', mais: false },
  { href: '/comparar/', rotulo: 'Comparar', mais: false },
  { href: '/voto-e-consulta/', rotulo: 'Voto e consulta', mais: false },
  { href: '/metodologia/', rotulo: 'Como é calculado', mais: true },
  { href: '/dados/', rotulo: 'Dados', mais: true },
  { href: '/premiacao/', rotulo: 'Prêmio', mais: true },
]

// Sempre dentro de "Mais", em qualquer largura.
const MAIS = [
  { href: '/sobre/', rotulo: 'Sobre o projeto' },
  { href: '/newsletter/', rotulo: 'Newsletter' },
  { href: '/contato/#correcoes', rotulo: 'Contestar um dado' },
]

const semBarra = (p: string) => (p.length > 1 ? p.replace(/\/+$/, '') : p)

const itemBase =
  'inline-flex min-h-11 items-center whitespace-nowrap px-2 text-[15px] leading-5 [font-stretch:88%] md:px-3 hover:text-azul hover:underline hover:underline-offset-4'

export default function SiteNav() {
  const atual = semBarra(usePathname() ?? '/')
  const mais = useRef<HTMLDetailsElement>(null)
  // "Legislaturas" só aparece quando há alguma arquivada.
  const haArquivo = useLegislaturas().arquivadas.length > 0
  const itensMais = haArquivo ? [{ href: '/legislatura/', rotulo: 'Legislaturas' }, ...MAIS] : MAIS

  // Fecha ao navegar.
  useEffect(() => {
    if (mais.current) mais.current.open = false
  }, [atual])

  // Fecha com Esc (devolvendo o foco ao botão) e ao clicar fora.
  useEffect(() => {
    const aoTecla = (e: KeyboardEvent) => {
      const d = mais.current
      if (e.key === 'Escape' && d?.open) {
        d.open = false
        d.querySelector('summary')?.focus()
      }
    }
    const aoClicar = (e: MouseEvent) => {
      const d = mais.current
      if (d?.open && e.target instanceof Node && !d.contains(e.target)) d.open = false
    }
    document.addEventListener('keydown', aoTecla)
    document.addEventListener('click', aoClicar)
    return () => {
      document.removeEventListener('keydown', aoTecla)
      document.removeEventListener('click', aoClicar)
    }
  }, [])

  const ativoEm = (href: string) => {
    const alvo = semBarra(href.split('#')[0])
    return alvo === '/' ? atual === '/' || atual.startsWith('/senador') : atual.startsWith(alvo)
  }

  return (
    <nav aria-label="Principal" className="-mx-2 flex items-center sm:-mx-3 md:mx-0">
      <ul className="flex flex-wrap items-center">
        {NAV.map((item) => {
          const ativo = ativoEm(item.href)
          return (
            <li key={item.href} className={item.mais ? 'hidden md:block' : undefined}>
              <Link
                href={item.href}
                prefetch={false}
                aria-current={ativo ? 'page' : undefined}
                className={`${itemBase} ${ativo ? 'font-semibold text-tinta underline decoration-azul decoration-4 underline-offset-[10px]' : 'text-tinta-2'}`}
              >
                {item.rotulo}
              </Link>
            </li>
          )
        })}
        <li className="relative">
          <details ref={mais}>
            <summary
              className={`${itemBase} cursor-pointer list-none text-tinta-2 [&::-webkit-details-marker]:hidden`}
            >
              Mais
            </summary>
            <ul className="absolute right-0 top-full z-40 mt-1 min-w-[220px] border border-tinta bg-papel py-1">
              {NAV.filter((i) => i.mais).map((item) => (
                <li key={item.href} className="md:hidden">
                  <Link
                    href={item.href}
                    aria-current={ativoEm(item.href) ? 'page' : undefined}
                    className="flex min-h-11 items-center px-4 text-[15px] text-tinta hover:bg-azul-lavado aria-[current=page]:font-semibold"
                  >
                    {item.rotulo}
                  </Link>
                </li>
              ))}
              {itensMais.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className="flex min-h-11 items-center px-4 text-[15px] text-tinta hover:bg-azul-lavado"
                  >
                    {item.rotulo}
                  </Link>
                </li>
              ))}
            </ul>
          </details>
        </li>
      </ul>
    </nav>
  )
}
