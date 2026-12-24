import type { MetadataRoute } from 'next'
import { arquivadasDoBuild, rankingArquivadoDoBuild } from '@/lib/arquivo-build'
import { CAMINHO_LEGISLATURAS, caminhoArquivo, caminhoArquivoDados, caminhoArquivoPremiacao, caminhoArquivoSenador, caminhoArquivoVoto } from '@/lib/legislatura'
import { rankingDoBuild } from '@/lib/senador-build'

// Exportação estática: o sitemap é gerado uma vez, no build.
export const dynamic = 'force-static'

const BASE = 'https://observasenado.org'

/** Rotas públicas fixas. `/admin/` fica de fora (e fechado em robots.txt). */
const ROTAS = [
  '/',
  '/comparar/',
  '/voto-e-consulta/',
  '/premiacao/',
  '/premiacao/verificar/',
  '/metodologia/',
  '/metodologia/historico/',
  '/dados/',
  '/codigo/',
  '/newsletter/',
  '/contato/',
  '/sobre/',
  '/marca/',
  '/apoie/',
  '/transparencia/',
  '/termos/',
  '/privacidade/',
  '/creditos/',
]

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const ranking = await rankingDoBuild()
  const lastModified = ranking.computedAt ? new Date(ranking.computedAt) : undefined
  // Arquivo: as páginas novas só entram quando há legislatura arquivada (sem nenhuma, a lista fica de fora).
  const arquivadas = await arquivadasDoBuild()
  const rankingsArquivados = await Promise.all(arquivadas.map(async (a) => ({ a, r: await rankingArquivadoDoBuild(a.numero) })))
  const arquivo = rankingsArquivados.flatMap(({ a, r }) => [
    { url: `${BASE}${caminhoArquivo(a.numero)}` },
    { url: `${BASE}${caminhoArquivoPremiacao(a.numero)}` },
    { url: `${BASE}${caminhoArquivoVoto(a.numero)}` },
    { url: `${BASE}${caminhoArquivoDados(a.numero)}` },
    ...r.data.map((s) => ({ url: `${BASE}${caminhoArquivoSenador(a.numero, s.senadorCod)}` })),
  ])
  return [
    ...ROTAS.map((r) => ({ url: `${BASE}${r}`, lastModified: r === '/' ? lastModified : undefined })),
    ...(arquivadas.length ? [{ url: `${BASE}${CAMINHO_LEGISLATURAS}` }] : []),
    ...ranking.data.map((s) => ({ url: `${BASE}/senador/${s.senadorCod}/`, lastModified })),
    // Quem só está no arquivo tem página curta em /senador/<código>/, mas o canonical dela aponta para o perfil arquivado: só este entra.
    ...arquivo,
  ]
}
