import type { Metadata } from 'next'
import Link from 'next/link'
import { redes } from '@/lib/meta'
import { Cod, Externa, Secao } from '@/components/texto'
import { estiloBotao } from '@/components/ui'
import { sourceFileHref, sourcePublication, type PublicSourceFile } from '@/lib/public-source'

const TITULO = 'Código auditável | Observatório do Senado'
const DESCRICAO =
  'Baixe o código que coleta os dados, calcula o IDS e mostra os resultados, com o hash SHA-256 de cada arquivo e do pacote.'

export const metadata: Metadata = {
  title: TITULO,
  description: DESCRICAO,
  alternates: { canonical: '/codigo/' },
  ...redes(TITULO, DESCRICAO, '/codigo/', 'website'),
}

/** Espelho público do pacote. É o único repositório que o gerador do pacote e a auditoria do site aceitam. */
const ESPELHO = 'github.com/observapoderes/observatorio-senado'

const GRUPOS = [
  {
    id: 'calculo',
    titulo: 'Coleta, API e cálculo do IDS',
    descricao: 'Serviços, rotas, normalização, banco de dados e testes do backend.',
    pertence: (f: PublicSourceFile) => f.path.startsWith('apps/worker/'),
  },
  {
    id: 'interface',
    titulo: 'Interface pública',
    descricao: 'Páginas, componentes e integrações que apresentam os resultados.',
    pertence: (f: PublicSourceFile) => f.path.startsWith('apps/web/'),
  },
  {
    id: 'metodologia',
    titulo: 'Metodologia e reprodução',
    descricao: 'Documentação, dependências e arquivos necessários para conferir a publicação.',
    pertence: (f: PublicSourceFile) => !f.path.startsWith('apps/worker/') && !f.path.startsWith('apps/web/'),
  },
]

function tamanho(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  return `${(bytes / 1024).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} KB`
}

function dataCurta(valor: string): string {
  const [a, m, d] = valor.split('-')
  return `${d}/${m}/${a}`
}

/** Agrupa os arquivos pela pasta em que estão, mantendo a ordem alfabética. */
function porPasta(arquivos: PublicSourceFile[]): { pasta: string; arquivos: PublicSourceFile[] }[] {
  const mapa = new Map<string, PublicSourceFile[]>()
  for (const f of arquivos) {
    const i = f.path.lastIndexOf('/')
    const pasta = i < 0 ? '(raiz)' : f.path.slice(0, i)
    mapa.set(pasta, [...(mapa.get(pasta) ?? []), f])
  }
  return [...mapa.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([pasta, lista]) => ({ pasta, arquivos: lista.sort((x, y) => x.path.localeCompare(y.path)) }))
}

const PLURAL = (n: number) => `${n.toLocaleString('pt-BR')} ${n === 1 ? 'arquivo' : 'arquivos'}`

export default function CodigoPage() {
  const arquivos = sourcePublication.files
  const total = arquivos.reduce((soma, f) => soma + f.size, 0)

  return (
    <>
      <h1 className="titulo-pagina">Código-fonte do Observatório</h1>
      <p className="abertura mt-3 max-w-texto">
        O código que coleta os dados, calcula o IDS e mostra os resultados. Cada arquivo e o pacote inteiro têm hash SHA-256 para conferência.
      </p>

      <Secao id="pacote" titulo="Pacote para baixar">
        <dl className="corpo mt-3 grid gap-x-8 gap-y-1 sm:grid-cols-[max-content_1fr]">
          <dt className="font-semibold">Edição</dt>
          <dd><Cod>{sourcePublication.version}</Cod>, publicada em {dataCurta(sourcePublication.publishedAt)}</dd>
          <dt className="font-semibold">Conteúdo</dt>
          <dd>{PLURAL(arquivos.length)}, {tamanho(total)} de texto</dd>
          <dt className="font-semibold">SHA-256</dt>
          <dd className="min-w-0 break-all"><Cod>{sourcePublication.archiveSha256}</Cod></dd>
        </dl>
        <div className="mt-5">
          <a href={sourcePublication.archiveUrl} className={estiloBotao('principal', 'inline-flex items-center')}>
            Baixar o pacote (.zip)
          </a>
        </div>
        <p className="corpo texto-medida mt-5 break-words">
          O mesmo pacote tem espelho público no GitHub, com um commit por edição: <Externa href={`https://${ESPELHO}`}>{ESPELHO}</Externa>.
        </p>
        <p className="ressalva texto-medida mt-6">
          O pacote traz os arquivos atuais, sem histórico de autoria. Ficam fora dele as rotinas de operação, a montagem da newsletter e a arte do certificado do prêmio.
        </p>
      </Secao>

      <Secao id="arquivos" titulo="Arquivos, por assunto e pasta">
        <p className="corpo texto-medida mt-3">Abra um assunto e depois a pasta. Cada arquivo abre em uma página própria, só para leitura.</p>
        <div className="mt-4 border-t border-linha">
          {GRUPOS.map((g) => {
            const lista = arquivos.filter(g.pertence)
            return (
              <details key={g.id} id={g.id} className="grupo-codigo border-b border-linha">
                <summary className="flex min-h-11 cursor-pointer flex-wrap items-baseline justify-between gap-x-4 py-3">
                  <span className="titulo-bloco">{g.titulo}</span>
                  <span className="apoio num text-tinta-2">{PLURAL(lista.length)}</span>
                </summary>
                <p className="apoio mb-3 text-tinta-2">{g.descricao}</p>
                <div className="mb-4">
                  {porPasta(lista).map(({ pasta, arquivos: fs }) => (
                    <details key={pasta} className="grupo-codigo ml-0 border-t border-linha sm:ml-4">
                      <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3 py-2">
                        <Cod><span className="break-all">{pasta}</span></Cod>
                        <span className="apoio num shrink-0 text-tinta-2">{fs.length}</span>
                      </summary>
                      <ul className="pb-2">
                        {fs.map((f) => (
                          <li key={f.path} className="grid gap-x-4 gap-y-0.5 border-t border-linha py-2 sm:grid-cols-[minmax(0,1fr)_auto_9rem] sm:items-baseline">
                            <Link
                              href={sourceFileHref(f.path)}
                              prefetch={false}
                              className="ligacao min-w-0 break-all text-[14px]"
                              style={{ fontFamily: 'ui-monospace, Menlo, Consolas, monospace' }}
                            >
                              {f.path.slice(f.path.lastIndexOf('/') + 1)}
                            </Link>
                            <span className="apoio num text-tinta-2 sm:text-right">{tamanho(f.size)}</span>
                            <span
                              className="apoio num text-tinta-2"
                              style={{ fontFamily: 'ui-monospace, Menlo, Consolas, monospace' }}
                              aria-label={`SHA-256 começa com ${f.sha256.slice(0, 12)}`}
                            >
                              {f.sha256.slice(0, 12)}…
                            </span>
                          </li>
                        ))}
                      </ul>
                    </details>
                  ))}
                </div>
              </details>
            )
          })}
        </div>
        <p className="apoio mt-3 text-tinta-2">O hash completo de cada arquivo aparece na página dele.</p>
      </Secao>
    </>
  )
}
