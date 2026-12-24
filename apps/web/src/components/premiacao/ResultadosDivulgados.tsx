'use client'

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { P } from '@/components/texto'
import { Tabela } from '@/components/ui'
import { dataDoInstante } from '@/lib/formato'
import { caminhoArquivoSenador, dataPorExtenso, premioAnteriorEmApuracao, premioResultadoFechado } from '@/lib/legislatura'
import { useArquivo, useLegislatura, useLegislaturaNova } from '@/lib/legislatura-contexto'
import { distribuicaoPartidaria, edicaoDaLegislatura, edicoesDivulgadas, resultadoDoVencedor, urlPlanilhaDoResultado, type EdicaoDivulgada } from '@/lib/premio'
import { caminhoSenador } from '@/lib/senador'

const EdicoesDoBuild = createContext<Record<number, EdicaoDivulgada[]>>({})

/**
 * Edições que o build já conhecia, por legislatura. Com elas o resultado sai no HTML da página, para quem lê
 * sem script. O navegador consulta a API do mesmo jeito e fica com a resposta dela.
 */
export function EdicoesIniciais({ valor, children }: { valor: Record<number, EdicaoDivulgada[]>; children: ReactNode }) {
  return <EdicoesDoBuild.Provider value={valor}>{children}</EdicoesDoBuild.Provider>
}

function useEdicoes(legislatura?: number): { edicoes: EdicaoDivulgada[]; falhou: boolean } {
  const { numero } = useLegislatura()
  const doBuild = useContext(EdicoesDoBuild)[legislatura ?? numero]
  const [edicoes, setEdicoes] = useState<EdicaoDivulgada[]>(doBuild ?? [])
  const [falhou, setFalhou] = useState(false)
  useEffect(() => {
    let vivo = true
    edicoesDivulgadas(legislatura).then((e) => vivo && setEdicoes(e)).catch(() => vivo && setFalhou(true))
    return () => { vivo = false }
  }, [legislatura])
  return { edicoes, falhou }
}

/**
 * Texto que só vale enquanto o resultado da legislatura premiada não saiu; depois, entra `depois`.
 * A premiada é a corrente, a não ser que a página fale de outra (a anterior, depois da virada): passe `legislatura`.
 */
export function AntesDoResultado({ children, depois = null, legislatura }: { children: ReactNode; depois?: ReactNode; legislatura?: number }) {
  const leg = useLegislatura()
  const nova = useLegislaturaNova()
  const premiada = legislatura ?? leg.numero
  const { edicoes } = useEdicoes(legislatura !== undefined && legislatura !== leg.numero ? legislatura : undefined)
  if (edicoes.some((e) => e.edicao.id === edicaoDaLegislatura(premiada))) return <>{depois}</>
  // Build que ficou no ar depois da virada: "resultado parcial" seria falso. A legislatura premiada já terminou.
  if (nova && premiada < nova.numero) return <span>{premioAnteriorEmApuracao({ numero: premiada, fim: premiada === leg.numero ? leg.fim : undefined })}</span>
  return <>{children}</>
}

/** Depois da divulgação do prêmio da legislatura da página: até quando os registros contaram e o que fica de fora. */
export function ApuracaoFechada() {
  const leg = useLegislatura()
  const { edicoes } = useEdicoes()
  const fim = edicoes.find((e) => e.edicao.id === edicaoDaLegislatura(leg.numero))?.edicao.periodo?.fim
  return fim ? <P>{premioResultadoFechado(leg, fim)}</P> : null
}

/** "Contam os registros de 1º de fevereiro de 2023 a 30 de novembro de 2026." Sem o período na resposta da API, vazio. */
function periodoContado({ edicao }: EdicaoDivulgada): string {
  const p = edicao.periodo
  return p?.inicio && p.fim ? `Contam os registros de ${dataPorExtenso(p.inicio)} a ${dataPorExtenso(p.fim)}. ` : ''
}

/** Quantos senadores premiados e quantas categorias cada partido teve. Publicada junto com o resultado, como a regra do prêmio promete. */
function Partidos({ edicao, apuracao }: EdicaoDivulgada) {
  const linhas = distribuicaoPartidaria(apuracao.categorias)
  const premiados = linhas.reduce((n, l) => n + l.premiados, 0)
  return (
    <>
      <h3 className="titulo-bloco mt-8">Premiados por partido</h3>
      <p className="corpo mt-2 max-w-texto">
        {premiados} {premiados === 1 ? 'senador premiado' : 'senadores premiados'} em {apuracao.categorias.length}{' '}
        {apuracao.categorias.length === 1 ? 'categoria' : 'categorias'}. O partido não entra em nenhum critério de cálculo.
      </p>
      <Tabela legenda={`Premiados por partido: ${edicao.titulo}`} className="mt-4 max-w-texto">
        <thead>
          <tr>
            <th scope="col" className="text-left">Partido</th>
            <th scope="col" className="num">Senadores premiados</th>
            <th scope="col" className="num">Categorias</th>
          </tr>
        </thead>
        <tbody>
          {linhas.map((l) => (
            <tr key={l.partido}>
              <th scope="row" className="text-left">{l.partido}</th>
              <td className="num">{l.premiados}</td>
              <td className="num">{l.categorias}</td>
            </tr>
          ))}
        </tbody>
      </Tabela>
    </>
  )
}

/** Vencedores das edições já divulgadas, uma tabela por edição. Sem nenhuma, não ocupa espaço. */
export default function ResultadosDivulgados({ legislatura }: { legislatura?: number } = {}) {
  const { numero } = useLegislatura()
  // Vencedores de uma legislatura que já passou: os links levam à página do senador no arquivo dela.
  const dentroDoArquivo = useArquivo() !== null
  const daAnterior = legislatura !== undefined && (dentroDoArquivo || legislatura !== numero)
  const { edicoes, falhou } = useEdicoes(daAnterior ? legislatura : undefined)
  // Com o resultado que veio no HTML, a falha da consulta não tira nada da tela.
  if (falhou && !edicoes.length) return <p role="status" className="corpo mt-6 max-w-texto">Não foi possível buscar os resultados já divulgados. Recarregue a página para tentar de novo.</p>
  if (!edicoes.length) return null
  return (
    <>
      {edicoes.map(({ edicao, apuracao }) => (
        <section key={edicao.id} className="secao" aria-labelledby={`resultado-${edicao.id}`}>
          <h2 id={`resultado-${edicao.id}`} className="titulo-secao">Vencedores: {edicao.titulo}</h2>
          <p className="corpo mt-3 max-w-texto">
            {periodoContado({ edicao, apuracao })}Calculado com os dados abertos do Senado coletados em {dataDoInstante(apuracao.apuradoEm)}
            {apuracao.metodologiaVersao ? `, pelo método IDS ${apuracao.metodologiaVersao}` : ''}. O prêmio mede atividade registrada, não mérito.
          </p>
          <p className="corpo mt-2 max-w-texto">
            <a className="ligacao" href={urlPlanilhaDoResultado(edicao.id)} download={`premio-${edicao.id}.csv`}>Baixar a planilha do resultado</a>, com a nota
            de cada senador avaliado no período. O ranking do site segue atualizado e pode mostrar outros números.
          </p>
          <Tabela legenda={`Vencedores por categoria: ${edicao.titulo}`} className="mt-4">
            <thead>
              <tr>
                <th scope="col" className="prende text-left">Categoria</th>
                <th scope="col" className="text-left">Vencedor</th>
                <th scope="col" className="text-left">Resultado</th>
                <th scope="col" className="num hidden sm:table-cell">Concorrentes</th>
              </tr>
            </thead>
            <tbody>
              {apuracao.categorias.map((c) => (
                <tr key={c.id}>
                  <th scope="row" className="prende text-left">{c.titulo}</th>
                  <td>
                    <Link className="ligacao" href={daAnterior ? caminhoArquivoSenador(legislatura, c.vencedor.senadorCod) : caminhoSenador(c.vencedor.senadorCod)}>{c.vencedor.nome}</Link>{' '}
                    <span className="text-tinta-2">({c.vencedor.partido}, {c.vencedor.uf})</span>
                  </td>
                  <td>{resultadoDoVencedor(c, c.vencedor)}</td>
                  <td className="num hidden sm:table-cell">{c.elegiveis}</td>
                </tr>
              ))}
            </tbody>
          </Tabela>
          <Partidos edicao={edicao} apuracao={apuracao} />
        </section>
      ))}
    </>
  )
}
