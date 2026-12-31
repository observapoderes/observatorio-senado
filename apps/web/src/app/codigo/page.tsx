import type { Metadata } from 'next'
import Link from 'next/link'
import { redes } from '@/lib/meta'
import { Cod, P, Secao } from '@/components/texto'
import { estiloBotao } from '@/components/ui'
import { sourceFileHref, sourcePublication, temPaginaPropria } from '@/lib/public-source'

const TITULO = 'Código auditável | Observatório do Senado'
const DESCRICAO =
  'O código que coleta os dados, calcula o IDS e mostra os resultados, no GitHub e em pacote com SHA-256 para conferência.'

export const metadata: Metadata = {
  title: TITULO,
  description: DESCRICAO,
  alternates: { canonical: '/codigo/' },
  ...redes(TITULO, DESCRICAO, '/codigo/', 'website'),
}

/** Espelho público do pacote. É o único repositório que o gerador do pacote e a auditoria do site aceitam. */
const ESPELHO = 'github.com/observapoderes/observatorio-senado'

/** Só os documentos têm página própria no site, porque a metodologia os cita. O resto se lê no GitHub. */
const DOCUMENTOS = sourcePublication.files.filter((f) => temPaginaPropria(f.path))

function tamanho(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  return `${(bytes / 1024).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} KB`
}

function dataCurta(valor: string): string {
  const [a, m, d] = valor.split('-')
  return `${d}/${m}/${a}`
}

const PLURAL = (n: number) => `${n.toLocaleString('pt-BR')} ${n === 1 ? 'arquivo' : 'arquivos'}`

export default function CodigoPage() {
  const arquivos = sourcePublication.files
  const total = arquivos.reduce((soma, f) => soma + f.size, 0)

  return (
    <>
      <h1 className="titulo-pagina">Código-fonte do Observatório</h1>
      <p className="abertura mt-3 max-w-texto">
        O código que coleta os dados, calcula o IDS e mostra os resultados, aberto no GitHub e em um pacote com SHA-256 para conferência.
      </p>

      <Secao id="github" titulo="Ler no GitHub">
        <P>
          O código está no repositório público do Observatório dos Poderes, que mantém o projeto. Lá dá para abrir cada arquivo, buscar no código e
          ver o que mudou entre uma edição e outra: cada edição é um commit.
        </P>
        <div className="mt-5">
          <a href={`https://${ESPELHO}`} target="_blank" rel="noopener noreferrer" className={estiloBotao('principal', 'inline-flex items-center')}>
            Abrir o código no GitHub
          </a>
        </div>
      </Secao>

      <Secao id="pacote" titulo="Pacote para conferir">
        <dl className="corpo mt-3 grid gap-x-8 gap-y-1 sm:grid-cols-[max-content_1fr]">
          <dt className="font-semibold">Edição</dt>
          <dd><Cod>{sourcePublication.version}</Cod>, publicada em {dataCurta(sourcePublication.publishedAt)}</dd>
          <dt className="font-semibold">Conteúdo</dt>
          <dd>{PLURAL(arquivos.length)}, {tamanho(total)} de texto</dd>
          <dt className="font-semibold">SHA-256</dt>
          <dd className="min-w-0 break-all"><Cod>{sourcePublication.archiveSha256}</Cod></dd>
        </dl>
        <div className="mt-5">
          <a href={sourcePublication.archiveUrl} className={estiloBotao('secundario', 'inline-flex items-center')}>
            Baixar o pacote (.zip)
          </a>
        </div>
        <P>
          Cada edição sai primeiro aqui e depois vai para o GitHub. Para conferir uma cópia, calcule o SHA-256 do arquivo no seu computador e
          compare com o valor acima.
        </P>
        <p className="ressalva texto-medida mt-6">
          O pacote traz os arquivos atuais, sem histórico de autoria. Ficam fora dele as rotinas de operação, a montagem da newsletter e a arte do certificado do prêmio.
        </p>
      </Secao>

      <Secao id="documentos" titulo="Documentos">
        <P>A metodologia cita estes documentos, que também estão no repositório e no pacote.</P>
        <ul className="mt-4 border-t border-linha">
          {DOCUMENTOS.map((f) => (
            <li key={f.path} className="border-b border-linha">
              <Link href={sourceFileHref(f.path)} prefetch={false} className="ligacao inline-flex min-h-11 items-center break-all">
                {f.path}
              </Link>
            </li>
          ))}
        </ul>
      </Secao>
    </>
  )
}
