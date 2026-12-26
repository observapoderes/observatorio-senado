'use client'

import { Suspense, useCallback, useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { Aviso, Botao, Campo, Estado } from '@/components/ui'
import { dataCurta, dataDoInstante } from '@/lib/formato'

const API = process.env.NEXT_PUBLIC_API_URL ?? 'https://api.observasenado.org'

interface Verificacao {
  codigo: string
  situacao: 'valido' | 'revogado' | 'adulterado'
  motivoRevogacao?: string
  revogadoEm?: string
  emitidoEm: string
  edicao: { metodologiaVersao?: string; titulo: string; subtitulo: string; periodo: { inicio: string; fim: string }; apuracaoSha256: string; divulgada: boolean }
  categoria: { titulo: string; descricao: string; ambito: string; concorrentes: number }
  /** 2 ou 3 no pódio do Grande Prêmio; ausente para quem venceu a categoria. */
  posicao?: number
  senador: { nome: string; tratamento: string; partido: string; uf: string }
  idsTotal: number
  indicador: { rotulo: string; valor: number; unidade: string; detalhe: string }
  pdfSha256: string | null
}

type Fase = 'ocioso' | 'buscando' | 'achou' | 'nao_achou' | 'limite' | 'erro'

const MONO = { fontFamily: 'ui-monospace, Menlo, Consolas, monospace' }

const SITUACAO = {
  valido: { titulo: 'Certificado válido', texto: 'O código existe, o registro confere e o certificado foi emitido pelo Observatório do Senado.' },
  revogado: { titulo: 'Certificado revogado', texto: 'O certificado foi emitido, mas deixou de valer.' },
  adulterado: { titulo: 'Registro adulterado', texto: 'O registro deste código não confere com o selo de integridade. Não considere este certificado.' },
} as const

function Verificador() {
  const params = useSearchParams()
  const router = useRouter()
  const codigoUrl = (params.get('codigo') ?? '').trim().toUpperCase()
  const [codigo, setCodigo] = useState(codigoUrl)
  const [estado, setEstado] = useState<Fase>('ocioso')
  const [v, setV] = useState<Verificacao | null>(null)
  const [tentativa, setTentativa] = useState(0)

  useEffect(() => {
    setCodigo(codigoUrl)
    setV(null)
    if (!codigoUrl) {
      setEstado('ocioso')
      return
    }
    const ctl = new AbortController()
    setEstado('buscando')
    fetch(`${API}/api/premiacao/verificar/${encodeURIComponent(codigoUrl)}`, { signal: ctl.signal })
      .then(async (r) => {
        if (r.status === 404) return setEstado('nao_achou')
        if (r.status === 429) return setEstado('limite')
        if (!r.ok) return setEstado('erro')
        setV((await r.json()) as Verificacao)
        setEstado('achou')
      })
      .catch((e) => {
        if (e?.name !== 'AbortError') setEstado('erro')
      })
    return () => ctl.abort()
  }, [codigoUrl, tentativa])

  const enviar = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault()
      const c = codigo.trim().toUpperCase()
      if (!c) return
      if (c === codigoUrl) setTentativa((n) => n + 1)
      else router.replace(`/premiacao/verificar/?codigo=${encodeURIComponent(c)}`)
    },
    [codigo, codigoUrl, router],
  )

  const sit = v ? SITUACAO[v.situacao] : null

  return (
    <div className="max-w-texto">
      <h1 className="titulo-pagina">Verificar certificado</h1>
      <p className="abertura mt-3">
        Todo certificado do <Link href="/premiacao/" className="ligacao">Prêmio Observatório do Senado</Link> traz um código e um QR. Digite o
        código para conferir se o documento foi emitido pelo Observatório.
      </p>

      <form className="mt-6 flex flex-wrap items-end gap-3" onSubmit={enviar} noValidate>
        <Campo
          rotulo="Código do certificado"
          ajuda="Formato: OS-XXX-XXXX-XXXX"
          className="min-w-[16rem] flex-1"
          value={codigo}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => setCodigo(e.target.value)}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          style={MONO}
        />
        <Botao type="submit" variante="principal" className="mb-[22px]">
          Verificar certificado
        </Botao>
      </form>

      <div className="mt-8" aria-live="polite">
        {estado === 'buscando' && <Estado tipo="carregando" texto={`Consultando o código ${codigoUrl}`} altura={96} />}

        {estado === 'nao_achou' && (
          <Aviso titulo="Código não encontrado">
            <p>
              Nenhum certificado tem o código <span style={MONO}>{codigoUrl}</span>. Confira se ele foi digitado como está no documento. Um
              documento com código inexistente não foi emitido pelo Observatório do Senado.
            </p>
          </Aviso>
        )}

        {estado === 'limite' && (
          <Aviso titulo="Muitas tentativas">
            <p>Este endereço de rede fez consultas demais em pouco tempo. Tente de novo daqui a uma hora.</p>
          </Aviso>
        )}

        {estado === 'erro' && <Estado tipo="falhou" texto="Não foi possível consultar agora." aoTentar={() => setTentativa((n) => n + 1)} altura={96} />}

        {estado === 'achou' && v && sit && (
          <div>
            <Aviso titulo={sit.titulo}>
              <p>{sit.texto}</p>
              {v.situacao === 'revogado' && (
                <p className="mt-2">
                  Revogado em {dataDoInstante(v.revogadoEm)}. Motivo: {v.motivoRevogacao}
                </p>
              )}
            </Aviso>

            <h2 className="titulo-secao mt-8">
              {v.senador.tratamento} {v.senador.nome}
            </h2>
            <p className="corpo mt-1 text-tinta-2">
              {v.senador.partido}, {v.senador.uf}
            </p>

            <dl className="corpo mt-5 border-t border-tinta">
              {[
                v.posicao
                  ? [`${v.posicao}º lugar em`, v.categoria.titulo]
                  : ['Primeiro lugar em', `${v.categoria.titulo}. ${v.categoria.descricao}`],
                ['Edição', `${v.edicao.titulo}. ${v.edicao.subtitulo}`],
                ['Emitido em', dataCurta(v.emitidoEm)],
                ['Concorrentes na categoria', String(v.categoria.concorrentes)],
                [v.indicador.rotulo, `${v.indicador.valor.toLocaleString('pt-BR')} ${v.indicador.unidade}. ${v.indicador.detalhe}`],
              ].map(([rotulo, valor]) => (
                <div key={rotulo} className="grid gap-x-6 border-b border-linha py-3 sm:grid-cols-[13rem_minmax(0,1fr)]">
                  <dt className="font-semibold">{rotulo}</dt>
                  <dd>{valor}</dd>
                </div>
              ))}
            </dl>

            <div className="mt-8 space-y-2 border-t border-linha pt-3 apoio text-tinta-2">
              <p className="break-all">
                Código: <span style={MONO}>{v.codigo}</span>
              </p>
              {v.pdfSha256 && (
                <p className="break-all">
                  SHA-256 do PDF original: <span style={MONO}>{v.pdfSha256}</span>
                </p>
              )}
              <p className="break-all">
                SHA-256 do resultado da edição: <span style={MONO}>{v.edicao.apuracaoSha256}</span>
              </p>
              {v.pdfSha256 && (
                <p>
                  <a href={`${API}/api/premiacao/certificado/${encodeURIComponent(v.codigo)}/pdf`} className="ligacao">
                    Baixar o certificado (PDF)
                  </a>
                </p>
              )}
            </div>

            <p className="ressalva mt-6">
              O prêmio não tem inscrição, indicação nem votação: o resultado decorre dos dados abertos do Senado Federal aplicados ao Índice de
              Desempenho Senatorial{v.edicao.metodologiaVersao ? ` (${v.edicao.metodologiaVersao})` : ''}. Veja a{' '}
              <Link href="/metodologia/" className="ligacao">metodologia</Link> e as{' '}
              <Link href="/premiacao/" className="ligacao">categorias do prêmio</Link>.
              {!v.edicao.divulgada && ' O resultado completo desta edição ainda não foi divulgado.'}
            </p>
          </div>
        )}
      </div>
    </div>
  )
}

export default function VerificarPage() {
  return (
    <Suspense fallback={<Estado tipo="carregando" texto="Carregando o verificador" altura={160} />}>
      <Verificador />
    </Suspense>
  )
}
