'use client'

import Link from 'next/link'
import { BarraNota, Campo, Estado, Etiqueta, Tabela, Abas, PainelAba } from '@/components/ui'
import { dataCurta, nota } from '@/lib/formato'
import { RECORTES, concorre, emExercicio, listar, noRecorte, posicaoDe, type ChaveOrdem, type Filtros, type Sentido } from '@/lib/inicial'
import type { IdsScore } from '@/lib/types'
import { ROTULO_NOTA_PARCIAL, dataOficialDoPremio, rotuloLegislatura } from '@/lib/legislatura'
import { useArquivo, useCaminhoDoSenador, useLegislatura } from '@/lib/legislatura-contexto'
import type { Situacao } from './EstadoEscolhido'

const DIMENSOES: { chave: ChaveOrdem; rotulo: string }[] = [
  { chave: 'dimProdutividade', rotulo: 'Produtividade' },
  { chave: 'dimEfetividade', rotulo: 'Efetividade' },
  { chave: 'dimParticipacao', rotulo: 'Participação' },
  { chave: 'dimFiscalizacao', rotulo: 'Fiscalização' },
  { chave: 'dimCeap', rotulo: 'Cota' },
  { chave: 'dimTransparencia', rotulo: 'Transparência' },
]

const ORDENS: { valor: string; rotulo: string }[] = [
  { valor: 'idsTotal:desc', rotulo: 'Nota, da maior para a menor' },
  { valor: 'idsTotal:asc', rotulo: 'Nota, da menor para a maior' },
  { valor: 'nome:asc', rotulo: 'Nome, de A a Z' },
  { valor: 'partido:asc', rotulo: 'Partido' },
  { valor: 'uf:asc', rotulo: 'Estado' },
  ...DIMENSOES.map((d) => ({ valor: `${d.chave}:desc`, rotulo: `${d.rotulo}, da maior para a menor` })),
]

const Seta = ({ sentido }: { sentido: Sentido }) => (
  <svg aria-hidden="true" width="10" height="10" viewBox="0 0 10 10" className="shrink-0">
    <path d={sentido === 'asc' ? 'M5 2L9 8H1Z' : 'M5 8L1 2H9Z'} fill="currentColor" />
  </svg>
)

const nomeOrdem = (chave: ChaveOrdem, sentido: Sentido) => {
  const alvo = ORDENS.find((o) => o.valor === `${chave}:${sentido}`)
  if (alvo) return alvo.rotulo
  const base = chave === 'idsTotal' ? 'Nota' : chave === 'nome' ? 'Nome' : chave === 'partido' ? 'Partido' : chave === 'uf' ? 'Estado' : (DIMENSOES.find((d) => d.chave === chave)?.rotulo ?? chave)
  return `${base}, ${sentido === 'asc' ? 'ordem crescente' : 'ordem decrescente'}`
}

const ordinal = (n: number | null) => (n === null ? '' : `${n}º`)

/** Lista de todos os senadores: tabela no computador, lista no celular, quatro recortes, partido e ordem. */
export default function Lista({
  situacao,
  scores,
  filtros,
  posicoes,
  concorrentes,
  dataRanking,
  semNota = false,
  aoMudar,
  aoTentar,
}: {
  situacao: Situacao
  scores: IdsScore[]
  filtros: Filtros
  posicoes: Map<string, number>
  concorrentes: number
  dataRanking: string
  /** Começo de legislatura: sem coluna de nota nem de posição, por nome. */
  semNota?: boolean
  aoMudar: (parcial: Partial<Filtros>, empurrar?: boolean) => void
  aoTentar: () => void
}) {
  const leg = useLegislatura()
  const caminho = useCaminhoDoSenador()
  const arquivo = useArquivo()
  const partidos = Array.from(new Set(scores.map((s) => s.partido))).sort((a, b) => a.localeCompare(b, 'pt-BR'))
  const linhas = listar(scores, filtros, leg.mesesMinPremio)
  const contagem = (id: Filtros['ver']) => (situacao === 'ok' ? scores.filter((s) => noRecorte(s, id, leg.mesesMinPremio)).length : null)
  // Sem nota nem disputa do prêmio (do 7º ao 24º mês há posição, mas ninguém concorre), o recorte "Concorrem ao prêmio" ficaria sempre vazio.
  // No arquivo, "em exercício hoje" não tem sentido (a lista é a de uma legislatura que acabou): o recorte sai e o do prêmio fala no passado.
  const recortes = RECORTES.filter((r) => !(r.id === 'premio' && (semNota || (situacao === 'ok' && !scores.some((x) => concorre(x, leg.mesesMinPremio))))) && !(arquivo && r.id === 'exercicio')).map((r) =>
    arquivo && r.id === 'premio' ? { ...r, rotulo: 'Concorreram ao prêmio' } : r,
  )
  const ordens = semNota ? ORDENS.filter((o) => ['nome', 'partido', 'uf'].includes(o.valor.split(':')[0])) : ORDENS
  const opcoes = recortes.map((r) => {
    const n = contagem(r.id)
    return { id: r.id, rotulo: n === null ? r.rotulo : `${r.rotulo} (${n})` }
  })
  // Fase em que a posição segue a régua da nota (menos de 24 meses): a legenda diz isso, não "concorrem ao prêmio".
  const regraDaPosicao = leg.mesesMinPosicao !== null && leg.mesesMinPosicao < leg.mesesMinPremio
  const ordenarPor = (chave: ChaveOrdem, padrao: Sentido) =>
    aoMudar(filtros.ordenar === chave ? { sentido: filtros.sentido === 'asc' ? 'desc' : 'asc' } : { ordenar: chave, sentido: padrao })
  const sentidoAria = (chave: ChaveOrdem) => (filtros.ordenar === chave ? (filtros.sentido === 'asc' ? 'ascending' : 'descending') : undefined)

  // Função e não componente: se fosse componente, o botão seria recriado a cada ordenação e perderia o foco do teclado.
  const cab = ({ chave, rotulo, padrao = 'desc', num = false }: { chave: ChaveOrdem; rotulo: string; padrao?: Sentido; num?: boolean }) => (
    <th key={chave} scope="col" aria-sort={sentidoAria(chave)} className={num ? 'num' : undefined} style={{ padding: 0 }}>
      <button
        type="button"
        onClick={() => ordenarPor(chave, padrao)}
        className={`inline-flex min-h-11 w-full items-center gap-1.5 px-3 font-semibold hover:text-azul ${num ? 'justify-end' : ''}`}
        style={{ font: 'inherit', fontWeight: 600 }}
      >
        {rotulo}
        {filtros.ordenar === chave && <Seta sentido={filtros.sentido} />}
      </button>
    </th>
  )

  return (
    <div>
      <Abas
        opcoes={opcoes}
        valor={filtros.ver}
        aoMudar={(id) => aoMudar({ ver: id as Filtros['ver'] }, true)}
        rotulo="Quem aparece na lista"
        idBase="lista"
        selectNoCelular
        className="mt-4"
      />
      <PainelAba idBase="lista" id={filtros.ver}>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,260px)_minmax(0,320px)]">
          <Campo controle="select" rotulo="Partido" value={filtros.partido} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => aoMudar({ partido: e.target.value })}>
            <option value="">Todos os partidos</option>
            {partidos.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </Campo>
          <Campo
            controle="select"
            rotulo="Ordenar por"
            className="md:hidden"
            value={`${filtros.ordenar}:${filtros.sentido}`}
            onChange={(e: React.ChangeEvent<HTMLSelectElement>) => {
              const [chave, sentido] = e.target.value.split(':')
              aoMudar({ ordenar: chave as ChaveOrdem, sentido: sentido as Sentido })
            }}
          >
            {!ordens.some((o) => o.valor === `${filtros.ordenar}:${filtros.sentido}`) && (
              <option value={`${filtros.ordenar}:${filtros.sentido}`}>{nomeOrdem(filtros.ordenar, filtros.sentido)}</option>
            )}
            {ordens.map((o) => (
              <option key={o.valor} value={o.valor}>
                {o.rotulo}
              </option>
            ))}
          </Campo>
        </div>

        <div role="status" aria-live="polite" className="apoio mt-4 min-h-[18px] text-tinta-2">
          {situacao === 'ok' && `${linhas.length} ${linhas.length === 1 ? 'senador' : 'senadores'}. Ordem: ${nomeOrdem(filtros.ordenar, filtros.sentido).toLowerCase()}.`}
        </div>

        <div className="mt-2">
          {situacao === 'carregando' && <Estado tipo="carregando" texto={semNota ? 'Buscando os senadores' : 'Buscando a nota e a posição de cada senador'} altura={320} />}
          {situacao === 'falhou' && <Estado tipo="falhou" texto="Não foi possível carregar o ranking dos senadores." aoTentar={aoTentar} altura={320} />}
          {situacao === 'ok' && linhas.length === 0 && (
            <Estado
              tipo="vazio"
              altura={160}
              motivo={
                filtros.partido
                  ? `Nenhum senador do ${filtros.partido} nesta lista. Escolha outro partido ou outra opção acima.`
                  : arquivo ? 'Ninguém se enquadra nesta opção neste ranking.' : 'Ninguém se enquadra nesta opção nos dados de hoje.'
              }
            />
          )}
          {situacao === 'ok' && linhas.length > 0 && (
            semNota ? (
              <>
                <Tabela className="hidden md:block" legenda={`Senadores da ${rotuloLegislatura(leg)}, em ordem de nome. Ainda sem nota nem posição.${dataRanking ? ` Lista de ${dataRanking}.` : ''}`}>
                  <thead>
                    <tr>
                      {cab({ chave: 'nome', rotulo: 'Senador', padrao: 'asc' })}
                      {cab({ chave: 'partido', rotulo: 'Partido, UF', padrao: 'asc' })}
                      <th scope="col">Em exercício desde</th>
                    </tr>
                  </thead>
                  <tbody>
                    {linhas.map((s) => (
                      <tr key={s.senadorCod}>
                        <th scope="row" className="prende">
                          <Link href={caminho(s.senadorCod)} prefetch={false} className="ligacao-sutil">
                            {s.nome}
                          </Link>
                          {!emExercicio(s) && <Etiqueta className="ml-2">Fora de exercício</Etiqueta>}
                        </th>
                        <td className="whitespace-nowrap">
                          {s.partido}, {s.uf}
                        </td>
                        <td className="whitespace-nowrap">{dataCurta(s.dataInicioExercicio) || 'sem data'}</td>
                      </tr>
                    ))}
                  </tbody>
                </Tabela>
                <ul className="border-t border-tinta md:hidden" aria-label="Senadores">
                  {linhas.map((s) => (
                    <li key={s.senadorCod} className="border-b border-linha py-3">
                      <Link href={caminho(s.senadorCod)} prefetch={false} className="ligacao-sutil font-semibold">
                        {s.nome}
                      </Link>
                      <p className="apoio mt-0.5 flex flex-wrap items-center gap-2 text-tinta-2">
                        <span>
                          {s.partido}, {s.uf}
                        </span>
                        {!emExercicio(s) && <Etiqueta>Fora de exercício</Etiqueta>}
                      </p>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
            <>
              <Tabela
                className="hidden md:block"
                legenda={`${regraDaPosicao ? `Posição entre os ${concorrentes} com ao menos ${leg.mesesMinPosicao} meses de exercício` : `Posição entre os ${concorrentes ? `${concorrentes} ` : ''}que concorrem ao prêmio da legislatura (${leg.mesesMinPremio} meses de exercício até ${dataCurta(dataOficialDoPremio(leg))}, data oficial do prêmio)`}; traço para quem não concorre.${dataRanking ? ` Ranking de ${dataRanking}.` : ''} Notas de 0 a 100.`}
              >
                <thead>
                  <tr>
                    {cab({ chave: 'nome', rotulo: 'Senador', padrao: 'asc' })}
                    <th scope="col" className="num">Pos.</th>
                    {cab({ chave: 'partido', rotulo: 'Partido, UF', padrao: 'asc' })}
                    {cab({ chave: 'idsTotal', rotulo: leg.fase === 'parcial' ? ROTULO_NOTA_PARCIAL : 'Nota', num: true })}
                    {DIMENSOES.map((d) => cab({ chave: d.chave, rotulo: d.rotulo, num: true }))}
                  </tr>
                </thead>
                <tbody>
                  {linhas.map((s) => {
                    const pos = posicaoDe(s, posicoes)
                    return (
                      <tr key={s.senadorCod}>
                        <th scope="row" className="prende">
                          <Link href={caminho(s.senadorCod)} prefetch={false} className="ligacao-sutil">
                            {s.nome}
                          </Link>
                          {!emExercicio(s) && <Etiqueta className="ml-2">Fora de exercício</Etiqueta>}
                        </th>
                        <td className="num">{pos === null ? <span aria-label="Fora da disputa do prêmio" className="text-tinta-3">&ndash;</span> : ordinal(pos)}</td>
                        <td className="whitespace-nowrap">
                          {s.partido}, {s.uf}
                        </td>
                        <td className="num" style={{ minWidth: 150 }}>
                          <BarraNota nota={s.idsTotal} rotulo={`Nota de ${s.nome}`} />
                        </td>
                        {DIMENSOES.map((d) => (
                          <td key={d.chave} className="num">
                            {nota(s[d.chave as 'dimProdutividade'] as number)}
                          </td>
                        ))}
                      </tr>
                    )
                  })}
                </tbody>
              </Tabela>

              <ul className="border-t border-tinta md:hidden" aria-label="Senadores">
                {linhas.map((s) => {
                  const pos = posicaoDe(s, posicoes)
                  return (
                    <li key={s.senadorCod} className="border-b border-linha py-3">
                      <div className="flex items-baseline justify-between gap-3">
                        <Link href={caminho(s.senadorCod)} prefetch={false} className="ligacao-sutil font-semibold">
                          {s.nome}
                        </Link>
                        <span className="tabela num shrink-0 text-tinta-2">{pos === null ? <span aria-label="Fora da disputa do prêmio">sem posição</span> : `${ordinal(pos)} de ${concorrentes}`}</span>
                      </div>
                      <p className="apoio mt-0.5 flex flex-wrap items-center gap-2 text-tinta-2">
                        <span>
                          {s.partido}, {s.uf}
                        </span>
                        {!emExercicio(s) && <Etiqueta>Fora de exercício</Etiqueta>}
                      </p>
                      <BarraNota nota={s.idsTotal} rotulo={`Nota de ${s.nome}`} className="mt-2" />
                    </li>
                  )
                })}
              </ul>
              <p className="ressalva mt-4 md:hidden">
                {regraDaPosicao ? `Posição entre os ${concorrentes} com ao menos ${leg.mesesMinPosicao} meses de exercício.` : `Posição entre os ${concorrentes} que concorrem ao prêmio.`} &ldquo;Sem posição&rdquo;: menos de {regraDaPosicao ? `${leg.mesesMinPosicao} meses de exercício` : `${leg.mesesMinPremio} meses de exercício até ${dataCurta(dataOficialDoPremio(leg))}, data oficial do prêmio`}.
              </p>
            </>
            )
          )}
        </div>
      </PainelAba>
    </div>
  )
}
