import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import PerfilSenador from '@/components/perfil/PerfilSenador'
import SenadorSoNoArquivo from '@/components/perfil/SenadorSoNoArquivo'
import { senadoresDoArquivo } from '@/lib/arquivo-build'
import { caminhoArquivoSenador, rotuloLegislatura } from '@/lib/legislatura'
import { descricaoDaPagina, caminhoSenador, tituloDaPagina, urlArquivoSenador, urlSenador } from '@/lib/senador'
import { legislaturaCorrenteDoBuild, legislaturaDoBuild } from '@/lib/legislatura-build'
import { dadosDoSenador, rankingDoBuild } from '@/lib/senador-build'

// Só existem as páginas listadas no build. Um suplente empossado depois dele cai no 404, que leva à página dinâmica.
export const dynamicParams = false

const IMAGEM_PADRAO = { url: '/og-image.png', width: 1200, height: 630, alt: 'Observatório do Senado: Índice de Desempenho Senatorial' }

/** A coorte corrente e, depois dela, quem só consta de uma legislatura arquivada: nenhum endereço de senador vira 404 na virada. */
export async function generateStaticParams() {
  const r = await rankingDoBuild()
  const codigos = new Set(r.data.map((s) => s.senadorCod))
  for (const codigo of (await senadoresDoArquivo()).keys()) codigos.add(codigo)
  return [...codigos].map((codigo) => ({ codigo }))
}

export async function generateMetadata({ params }: { params: Promise<{ codigo: string }> }): Promise<Metadata> {
  const { codigo } = await params
  const { senador: s, concorrentes, computedAt } = await dadosDoSenador(codigo)
  if (!s) {
    // Só no arquivo: página curta, com o endereço canônico no perfil arquivado.
    const antigo = (await senadoresDoArquivo()).get(codigo)
    if (!antigo) return {}
    const a = antigo.score
    const titulo = `${a.nome} (${a.partido}-${a.uf}) | Observatório do Senado`
    const descricao = `${a.nome} (${a.partido}, ${a.uf}) consta do arquivo da ${rotuloLegislatura({ numero: antigo.numero })}. Os números ficam na página do arquivo.`
    return {
      title: titulo,
      description: descricao,
      alternates: { canonical: caminhoArquivoSenador(antigo.numero, codigo) },
      // O objeto da página substitui o do layout: repete a imagem padrão.
      openGraph: { title: titulo, description: descricao, type: 'profile', url: urlArquivoSenador(antigo.numero, codigo), siteName: 'Observatório do Senado', locale: 'pt_BR', images: [IMAGEM_PADRAO] },
      twitter: { card: 'summary_large_image', title: titulo, description: descricao, images: [IMAGEM_PADRAO.url] },
    }
  }
  const { mesesMinPremio, mesesMinPosicao } = await legislaturaCorrenteDoBuild()
  const titulo = `${tituloDaPagina(s)} | Observatório do Senado`
  const descricao = descricaoDaPagina(s, typeof s.posicao === 'number' ? s.posicao : null, concorrentes, computedAt, mesesMinPremio, mesesMinPosicao)
  const imagem = IMAGEM_PADRAO
  return {
    title: titulo,
    description: descricao,
    alternates: { canonical: caminhoSenador(codigo) },
    openGraph: { title: titulo, description: descricao, type: 'profile', url: urlSenador(codigo), siteName: 'Observatório do Senado', locale: 'pt_BR', images: [imagem] },
    twitter: { card: 'summary_large_image', title: titulo, description: descricao, images: [imagem.url] },
  }
}

export default async function PaginaSenador({ params }: { params: Promise<{ codigo: string }> }) {
  const { codigo } = await params
  const { senador, medias, computedAt } = await dadosDoSenador(codigo)
  if (!senador) {
    const antigo = (await senadoresDoArquivo()).get(codigo)
    const todas = await legislaturaDoBuild()
    const arquivo = antigo ? todas.arquivadas.find((a) => a.numero === antigo.numero) : undefined
    if (!antigo || !arquivo) notFound()
    return <SenadorSoNoArquivo s={antigo.score} arquivo={arquivo} corrente={todas.corrente} />
  }

  // Só dado público e oficial: nome, cargo e a foto oficial do Senado. Nada de nota ou posição aqui.
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Person',
    name: senador.nome,
    url: urlSenador(codigo),
    ...(senador.fotoUrl ? { image: senador.fotoUrl.replace(/^http:\/\//i, 'https://') } : {}),
    ...(senador.emExercicio !== false ? { jobTitle: senador.formaTratamento === 'Senadora' ? 'Senadora da República' : 'Senador da República' } : {}),
  }

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
      <PerfilSenador codigo={codigo} inicial={senador} medias={medias} computedAt={computedAt} />
    </>
  )
}
