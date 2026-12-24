import Link from 'next/link'
import { BarraNota, CopiarLink, Estado, Etiqueta, FotoSenador, estiloBotao } from '@/components/ui'
import { dataCurta } from '@/lib/formato'
import { emExercicio, posicaoDe, vinculo } from '@/lib/inicial'
import { fraseDaPosicao } from '@/lib/senador'
import { NOME_UF, deUf } from '@/lib/ufs'
import { useLegislatura } from '@/lib/legislatura-contexto'
import type { IdsScore } from '@/lib/types'

export type Situacao = 'carregando' | 'falhou' | 'ok'

/** Texto da posição: "3º entre os 81 que concorrem", ou por que o senador está fora da disputa. */
export function textoPosicao(s: IdsScore, pos: number | null, concorrentes: number, mesesMinPremio: number, mesesMinPosicao: number | null = null): string {
  return fraseDaPosicao(s, pos, concorrentes, mesesMinPremio, mesesMinPosicao)
}

/** Os três em exercício no estado escolhido e, abaixo, quem já saiu nesta legislatura. */
export default function EstadoEscolhido({
  uf,
  situacao,
  scores,
  posicoes,
  concorrentes,
  semNota = false,
  aoTentar,
  aoLimpar,
}: {
  uf: string
  situacao: Situacao
  scores: IdsScore[]
  posicoes: Map<string, number>
  concorrentes: number
  /** Começo de legislatura: sem nota nem posição; a ordem é por nome. */
  semNota?: boolean
  aoTentar: () => void
  aoLimpar: () => void
}) {
  const leg = useLegislatura()
  const nome = NOME_UF[uf] ?? uf
  const doEstado = scores.filter((s) => s.uf === uf)
  const porNome = (a: IdsScore, b: IdsScore) => a.nome.localeCompare(b.nome, 'pt-BR')
  const em = doEstado.filter(emExercicio).sort(semNota ? porNome : (a, b) => (b.idsTotal ?? 0) - (a.idsTotal ?? 0))
  const fora = doEstado.filter((s) => !emExercicio(s)).sort((a, b) => (b.dataFimExercicio ?? '').localeCompare(a.dataFimExercicio ?? ''))

  return (
    <div className="mt-12">
      <h2 id="estado" tabIndex={-1} className="titulo-secao scroll-mt-4 outline-offset-4">
        {nome}: quem exerce o mandato hoje
      </h2>

      {situacao === 'carregando' && <Estado tipo="carregando" texto={`Buscando os senadores de ${nome}`} altura={240} />}
      {situacao === 'falhou' && <Estado tipo="falhou" texto={`Não foi possível carregar os senadores de ${nome}.`} aoTentar={aoTentar} altura={240} />}
      {situacao === 'ok' && (
        <>
          {em.length === 0 ? (
            <Estado tipo="vazio" motivo={`Nenhum senador de ${nome} aparece em exercício nos dados de hoje.`} altura={96} />
          ) : (
            <ul className="mt-4 border-t border-tinta">
              {em.map((s) => (
                <li key={s.senadorCod} className="grid grid-cols-[56px_minmax(0,1fr)] items-center gap-x-4 gap-y-2 border-b border-linha py-4 sm:grid-cols-[56px_minmax(0,1fr)_minmax(180px,240px)_200px]">
                  <FotoSenador src={s.fotoUrl} nome={s.nome} tamanho={56} />
                  <div className="min-w-0">
                    <Link href={`/senador/${s.senadorCod}/`} className="ligacao-sutil text-[18px] font-semibold leading-6">
                      {s.nome}
                    </Link>
                    <p className="apoio mt-0.5 flex flex-wrap items-center gap-2 text-tinta-2">
                      <span>
                        {s.partido}, {s.uf}
                      </span>
                      {vinculo(s) && <Etiqueta>{vinculo(s)}</Etiqueta>}
                    </p>
                  </div>
                  {!semNota && (
                    <div className="col-start-2 sm:col-start-auto">
                      <BarraNota nota={s.idsTotal} rotulo={`Nota de ${s.nome}`} />
                    </div>
                  )}
                  {!semNota && <p className="tabela col-start-2 text-tinta-2 sm:col-start-auto">{textoPosicao(s, posicaoDe(s, posicoes), concorrentes, leg.mesesMinPremio, leg.mesesMinPosicao)}</p>}
                </li>
              ))}
            </ul>
          )}

          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-3">
            {em.length > 1 && (
              <Link href={`/comparar/?s=${em.map((s) => s.senadorCod).join(',')}`} className={estiloBotao('secundario')}>
                {em.length === 3 ? 'Comparar os três' : `Comparar os ${em.length}`}
              </Link>
            )}
            <CopiarLink titulo={`Senadores ${deUf(uf)} | Observatório do Senado`} />
            <button type="button" className="ligacao min-h-11 px-1" onClick={aoLimpar}>
              Tirar a escolha do estado
            </button>
          </div>

          {fora.length > 0 && (
            <div className="mt-10">
              <h3 className="titulo-bloco">Também exerceram o mandato nesta legislatura</h3>
              <ul className="mt-3 border-t border-tinta">
                {fora.map((s) => (
                  <li key={s.senadorCod} className="grid grid-cols-[40px_minmax(0,1fr)] items-center gap-x-4 gap-y-1 border-b border-linha py-3 sm:grid-cols-[40px_minmax(0,1fr)_minmax(180px,240px)]">
                    <FotoSenador src={s.fotoUrl} nome={s.nome} tamanho={40} />
                    <div className="min-w-0">
                      <Link href={`/senador/${s.senadorCod}/`} className="ligacao-sutil font-semibold">
                        {s.nome}
                      </Link>
                      <p className="apoio text-tinta-2">
                        {s.partido}, {s.uf}
                        {s.dataFimExercicio ? `. Deixou o exercício em ${dataCurta(s.dataFimExercicio)}.` : '. Fora de exercício.'}
                      </p>
                    </div>
                    {!semNota && (
                      <div className="col-start-2 sm:col-start-auto">
                        <BarraNota nota={s.idsTotal} rotulo={`Nota de ${s.nome}`} />
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </div>
  )
}
