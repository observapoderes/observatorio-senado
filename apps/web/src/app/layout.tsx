import type { Metadata, Viewport } from 'next'
import './globals.css'
import Link from 'next/link'
import SiteNav from '@/components/SiteNav'
import AvisoLegislaturaNova from '@/components/AvisoLegislaturaNova'
import Miolo from '@/components/Miolo'
import Assinatura from '@/components/marca/Assinatura'
import { Archivo } from 'next/font/google'
import { INSTAGRAM } from '@/lib/instagram'
import { legislaturaDoBuild } from '@/lib/legislatura-build'
import { rotuloLegislatura } from '@/lib/legislatura'
import { LegislaturaProvider } from '@/lib/legislatura-contexto'

// Baixada no build e servida pelo próprio site: nenhum visitante consulta o Google.
// Uma família só, variável em peso e largura (DESIGN.md seção 3).
const archivo = Archivo({ subsets: ['latin'], axes: ['wdth'], variable: '--font-archivo', display: 'swap' })

export async function generateMetadata(): Promise<Metadata> {
  const { corrente } = await legislaturaDoBuild()
  const descricao = `Nota de 0 a 100 para a atividade de cada senador da ${rotuloLegislatura(corrente)}, com dados abertos do Senado. Projeto independente.`
  return {
    title: 'Observatório do Senado | Índice de Desempenho Senatorial',
    description: descricao,
    metadataBase: new URL('https://observasenado.org'),
    applicationName: 'Observatório do Senado',
    creator: 'Observatório do Senado',
    publisher: 'Observatório do Senado',
    manifest: '/manifest.webmanifest',
    openGraph: {
      title: 'Observatório do Senado | IDS',
      description: descricao,
      type: 'website',
      url: 'https://observasenado.org',
      siteName: 'Observatório do Senado',
      images: [
        {
          url: '/og-image.png',
          width: 1200,
          height: 630,
          alt: 'Observatório do Senado: Índice de Desempenho Senatorial',
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title: 'Observatório do Senado | IDS',
      description: descricao,
      images: ['/og-image.png'],
    },
    icons: {
      icon: [
        { url: '/favicon.ico', sizes: 'any' },
        { url: '/icon-192.png', type: 'image/png', sizes: '192x192' },
        { url: '/icon-512.png', type: 'image/png', sizes: '512x512' },
      ],
      shortcut: '/favicon.ico',
      apple: [
        {
          url: '/apple-touch-icon.png',
          type: 'image/png',
          sizes: '180x180',
        },
      ],
    },
  }
}

export const viewport: Viewport = {
  colorScheme: 'light',
  themeColor: '#0047bb',
}

const GRUPOS_RODAPE: { titulo: string; itens: { href: string; rotulo: string; externo?: boolean }[] }[] = [
  {
    titulo: 'Conferir',
    itens: [
      { href: '/metodologia/', rotulo: 'Como é calculado' },
      { href: '/metodologia/historico/', rotulo: 'Histórico de correções' },
      { href: '/dados/', rotulo: 'Dados' },
      { href: '/codigo/', rotulo: 'Código' },
      { href: 'https://legis.senado.leg.br/dadosabertos', rotulo: 'Fonte: Senado, legislativo', externo: true },
      { href: 'https://adm.senado.gov.br/adm-dadosabertos', rotulo: 'Fonte: Senado, administrativo', externo: true },
    ],
  },
  {
    titulo: 'Falar',
    itens: [
      { href: '/contato/#correcoes', rotulo: 'Contestar um dado' },
      { href: '/contato/', rotulo: 'Contato' },
      { href: '/newsletter/', rotulo: 'Newsletter' },
      { href: INSTAGRAM.url, rotulo: 'Instagram', externo: true },
    ],
  },
  {
    titulo: 'Sobre',
    itens: [
      { href: '/sobre/', rotulo: 'Sobre o projeto' },
      { href: '/apoie/', rotulo: 'Apoie' },
      { href: '/transparencia/', rotulo: 'Transparência financeira' },
      { href: '/marca/', rotulo: 'Identidade visual' },
      { href: '/termos/', rotulo: 'Termos de uso' },
      { href: '/privacidade/', rotulo: 'Política de privacidade' },
      { href: '/creditos/', rotulo: 'Créditos das fotos' },
    ],
  },
]

/** "Legislaturas" entra no rodapé só quando há legislatura arquivada. */
const gruposDoRodape = (haArquivo: boolean) =>
  haArquivo
    ? GRUPOS_RODAPE.map((g) => (g.titulo === 'Conferir' ? { ...g, itens: [g.itens[0], g.itens[1], { href: '/legislatura/', rotulo: 'Legislaturas' }, ...g.itens.slice(2)] } : g))
    : GRUPOS_RODAPE

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const legislaturas = await legislaturaDoBuild()
  return (
    <html lang="pt-BR" className={archivo.variable}>
      <body className="min-h-screen flex flex-col bg-papel text-tinta">
        <LegislaturaProvider valor={legislaturas}>
          <a
            href="#conteudo"
            className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-2 focus:z-50 focus:bg-papel focus:px-4 focus:py-3 focus:text-tinta focus:outline focus:outline-2 focus:outline-tinta"
          >
            Pular para o conteúdo
          </a>

          <header className="border-b border-tinta bg-papel">
            <div className="mx-auto flex max-w-conteudo flex-col px-4 pt-2 sm:px-6 md:flex-row md:items-center md:justify-between md:gap-6 md:py-3 lg:px-10">
              <Link href="/" prefetch={false} className="inline-flex shrink-0 items-center self-start py-1" aria-label="Observatório do Senado, página inicial">
                <Assinatura className="h-9 w-auto md:h-10" />
              </Link>
              <SiteNav />
            </div>
          </header>

          <main id="conteudo" className="flex-1" style={{ containerType: 'inline-size' }}>
            <div className="mx-auto max-w-conteudo px-4 py-8 sm:px-6 sm:py-12 lg:px-10">
              <AvisoLegislaturaNova />
              <Miolo>{children}</Miolo>
            </div>
          </main>

          <footer className="tapete mt-12 sm:mt-[72px]">
            <div className="mx-auto max-w-conteudo px-4 py-12 sm:px-6 lg:px-10">
              <div className="grid grid-cols-1 gap-10 md:grid-cols-12 md:gap-6">
                <div className="md:col-span-4">
                  <Link href="/" prefetch={false} className="inline-block" style={{ textDecoration: 'none' }} aria-label="Observatório do Senado, página inicial">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src="/marca/assinatura-horizontal-branca.svg" alt="" width={215} height={60} loading="lazy" className="h-[60px] w-auto" />
                  </Link>
                  {/* Crédito do mantenedor: 40 px, dois terços da assinatura do projeto e afastado dela a própria altura. */}
                  <Link href="/sobre/#mantenedor" prefetch={false} className="mt-10 flex w-max" style={{ textDecoration: 'none' }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src="/observatorio-dos-poderes/credito-branca.svg" alt="Mantido pelo Observatório dos Poderes" width={228} height={40} loading="lazy" className="h-10 w-auto max-w-none" />
                  </Link>
                </div>
                <div className="grid grid-cols-1 gap-8 sm:grid-cols-3 md:col-span-8">
                  {gruposDoRodape(legislaturas.arquivadas.length > 0).map((g) => (
                    <nav key={g.titulo} aria-label={g.titulo}>
                      <h2 className="titulo-bloco">{g.titulo}</h2>
                      <ul className="mt-2">
                        {g.itens.map((i) => (
                          <li key={i.href}>
                            {i.externo ? (
                              <a href={i.href} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-[15px]">
                                {i.rotulo}
                              </a>
                            ) : (
                              <Link href={i.href} prefetch={false} className="inline-flex min-h-11 items-center text-[15px]">
                                {i.rotulo}
                              </Link>
                            )}
                          </li>
                        ))}
                      </ul>
                    </nav>
                  ))}
                </div>
              </div>
              <p className="apoio mt-10 border-t border-white/40 pt-6 md:max-w-[68ch]">
                Projeto independente, sem vínculo com o Senado Federal, partidos, mandatos, campanhas ou grupos de
                interesse. Os dados vêm de fontes públicas oficiais e podem ser conferidos nas bases do Senado.
                Contribuições financeiras são voluntárias, servem só à manutenção do projeto e não dão a ninguém controle
                sobre o IDS, a ordem do ranking ou a metodologia.
              </p>
            </div>
          </footer>
        </LegislaturaProvider>
      </body>
    </html>
  )
}
