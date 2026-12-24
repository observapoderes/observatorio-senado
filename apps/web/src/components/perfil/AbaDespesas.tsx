'use client'

import { useEffect, useState } from 'react'
import { Campo, Tabela } from '@/components/ui'
import { getDespesasDetalhadas } from '@/lib/api'
import { anoInicial } from '@/lib/anos'
import { useLegislatura, useNumeroDoArquivo } from '@/lib/legislatura-contexto'
import { dataCurta, inteiro, nota as formatarNota, reais } from '@/lib/formato'
import { mediaMensal } from '@/lib/senador'
import type { IdsScore } from '@/lib/types'
import Paginacao from './Paginacao'
import { Carga, SeletorAno } from './Compartilhado'
import { useCarga } from './useCarga'

const MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez']
/** No ano corrente, só até o mês de hoje: mês que ainda não chegou não é mês sem despesa. */
const mesesJaPassados = (ano: number, hoje = new Date()): number => (ano < hoje.getFullYear() ? 12 : hoje.getMonth() + 1)

/** Espera a pessoa parar de digitar antes de buscar. */
function useAtraso(valor: string, ms = 400): string {
  const [v, setV] = useState(valor)
  useEffect(() => {
    const t = setTimeout(() => setV(valor), ms)
    return () => clearTimeout(t)
  }, [valor, ms])
  return v
}

/** Composição da cota na legislatura inteira: vem do cálculo do ranking, sem nova consulta. */
function Composicao({ s }: { s: IdsScore }) {
  const itens: [string, number | undefined][] = [
    ['Divulgação da atividade', s.ceapDivulgacao],
    ['Escritório (aluguel e material)', s.ceapEscritorio],
    ['Locomoção (passagens e combustível)', s.ceapLocomocao],
    ['Consultoria e assessoria', s.ceapConsultoria],
    ['Outros', s.ceapOutros],
  ]
  const lista = itens.filter(([, v]) => (v ?? 0) > 0) as [string, number][]
  if (!lista.length) return null
  return (
    <div className="max-w-[760px]">
      <h3 className="titulo-bloco">Composição da cota na legislatura</h3>
      <dl className="mt-2 border-t border-tinta">
        {lista.map(([rotulo, v]) => (
          <div key={rotulo} className="flex items-baseline justify-between gap-4 border-b border-linha py-2">
            <dt className="tabela">{rotulo}</dt>
            <dd className="num tabela font-semibold">{reais(v)}</dd>
          </div>
        ))}
      </dl>
      <p className="ressalva mt-3">Quando o gasto em divulgação pesa muito no total, a dimensão da cota perde pontos. A regra está na metodologia.</p>
    </div>
  )
}

export default function AbaDespesas({ codigo, score }: { codigo: string; score: IdsScore | null }) {
  const { anos } = useLegislatura()
  const legislatura = useNumeroDoArquivo()
  const [ano, setAno] = useState(() => anoInicial(anos))
  const [pagina, setPagina] = useState(1)
  const [tipo, setTipo] = useState('')
  const [fornecedor, setFornecedor] = useState('')
  const tipoBusca = useAtraso(tipo)
  const fornBusca = useAtraso(fornecedor)
  const { estado, dados, tentar } = useCarga(
    () => getDespesasDetalhadas(codigo, { legislatura, ano, pagina, porPagina: 30, tipo: tipoBusca || undefined, fornecedor: fornBusca || undefined }),
    `${codigo}|${ano}|${pagina}|${tipoBusca}|${fornBusca}`,
  )
  const r = dados?.resumo
  const media = r ? mediaMensal(r.porMes) : null
  const maxMes = r ? Math.max(1, ...r.porMes.map((m) => m.total)) : 1
  const filtrando = !!(tipoBusca || fornBusca)

  return (
    <div className="space-y-10">
      <div>
        <p className="apoio max-w-texto text-tinta-2">
          A cota parlamentar (CEAP) reembolsa despesas do mandato, como passagens, aluguel de escritório e divulgação. Os valores abaixo são reembolsos efetivamente pagos, segundo o Senado.
        </p>
        <div className="mt-4 grid gap-4 sm:grid-cols-[160px_minmax(0,1fr)_minmax(0,1fr)]">
          <SeletorAno valor={ano} aoMudar={(a) => { setAno(a ?? anoInicial(anos)); setPagina(1) }} />
          <Campo rotulo="Filtrar por tipo de despesa" value={tipo} onChange={(e: { target: { value: string } }) => { setTipo(e.target.value); setPagina(1) }} />
          <Campo rotulo="Filtrar por fornecedor" value={fornecedor} onChange={(e: { target: { value: string } }) => { setFornecedor(e.target.value); setPagina(1) }} />
        </div>
      </div>

      <Carga estado={estado} carregando={`Buscando as despesas de ${ano}`} falha={`Não foi possível carregar as despesas de ${ano}.`} aoTentar={tentar} mostrarVazio={!!r && r.totalTransacoes === 0 && !filtrando && dados!.total === 0} vazio={`Nenhuma despesa registrada em ${ano}.`}>
        {dados && r && (
          <>
            <dl className="grid grid-cols-1 border-t border-tinta sm:grid-cols-3">
              {[
                [`Total em ${ano}`, reais(r.totalAno), 'reembolsado no ano'],
                ['Notas e recibos', inteiro(r.totalTransacoes), 'registros no ano'],
                ['Média mensal', media ? reais(media.media) : 'sem registro', media ? `em ${media.meses} ${media.meses === 1 ? 'mês' : 'meses'} com gasto` : ''],
              ].map(([rotulo, valor, apoio]) => (
                <div key={rotulo} className="border-b border-linha py-3 sm:pr-4">
                  <dt className="apoio text-tinta-2">{rotulo}</dt>
                  <dd className="num mt-1 text-[24px] font-semibold leading-7">{valor}</dd>
                  <dd className="apoio text-tinta-3">{apoio}</dd>
                </div>
              ))}
            </dl>

            <section aria-labelledby="h-mes" className="mt-10">
              <h3 id="h-mes" className="titulo-bloco">Gasto por mês em {ano}</h3>
              <ul className="mt-2 max-w-[760px] border-t border-tinta">
                {MESES.slice(0, mesesJaPassados(ano)).map((nome, i) => {
                  const total = r.porMes.find((m) => m.mes === i + 1)?.total ?? 0
                  return (
                    <li key={nome} className="grid grid-cols-[40px_minmax(0,1fr)_104px] items-center gap-3 border-b border-linha py-1.5">
                      <span className="tabela">{nome}</span>
                      <div className="trilho" aria-hidden="true"><span style={{ width: `${(total / maxMes) * 100}%`, background: 'var(--azul)' }} /></div>
                      <span className="num tabela text-right">{total > 0 ? reais(total) : 'sem registro'}</span>
                    </li>
                  )
                })}
              </ul>
            </section>

            {r.porTipo.length > 0 && (
              <section aria-labelledby="h-tipo" className="mt-10">
                <h3 id="h-tipo" className="titulo-bloco">Por tipo de despesa</h3>
                <Tabela legenda={`Despesas de ${ano} por tipo`} className="mt-2 max-w-[760px]">
                  <thead><tr><th scope="col" className="prende text-left">Tipo</th><th scope="col" className="num">Valor</th><th scope="col" className="num">Parte</th></tr></thead>
                  <tbody>
                    {r.porTipo.map((t) => (
                      <tr key={t.tipo}>
                        <th scope="row" className="prende min-w-[200px] text-left">{t.tipo}</th>
                        <td className="num whitespace-nowrap">{reais(t.total)}</td>
                        <td className="num whitespace-nowrap">{formatarNota(r.totalAno > 0 ? (t.total / r.totalAno) * 100 : 0)}%</td>
                      </tr>
                    ))}
                  </tbody>
                </Tabela>
              </section>
            )}

            {r.topFornecedores.length > 0 && (
              <section aria-labelledby="h-forn" className="mt-10">
                <h3 id="h-forn" className="titulo-bloco">Maiores fornecedores</h3>
                <Tabela legenda={`Maiores fornecedores em ${ano}`} className="mt-2 max-w-[760px]">
                  <thead><tr><th scope="col" className="prende text-left">Fornecedor</th><th scope="col" className="num">Notas</th><th scope="col" className="num">Valor</th></tr></thead>
                  <tbody>
                    {r.topFornecedores.slice(0, 10).map((f) => (
                      <tr key={f.cpfCnpj || f.nome}>
                        <th scope="row" className="prende min-w-[200px] text-left">{f.nome}</th>
                        <td className="num">{inteiro(f.transacoes)}</td>
                        <td className="num whitespace-nowrap">{reais(f.total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </Tabela>
              </section>
            )}

            <section aria-labelledby="h-trans" className="mt-10">
              <h3 id="h-trans" className="titulo-bloco">Notas e recibos{filtrando ? ' do filtro' : ''} ({inteiro(dados.total)})</h3>
              {dados.data.length === 0 ? (
                <p className="corpo mt-2 text-tinta-2">Nenhum registro com esse filtro em {ano}.</p>
              ) : (
                <>
                  <Tabela legenda={`Notas e recibos de ${ano}`} className="mt-2">
                    <thead><tr><th scope="col" className="prende text-left">Data</th><th scope="col" className="text-left">Tipo</th><th scope="col" className="text-left">Fornecedor</th><th scope="col" className="num">Valor</th></tr></thead>
                    <tbody>
                      {dados.data.map((d) => (
                        <tr key={d.id}>
                          <th scope="row" className="prende whitespace-nowrap text-left">{d.data ? dataCurta(d.data) : `${MESES[d.mes - 1]}/${d.ano}`}</th>
                          <td className="min-w-[220px]">{d.tipoDespesa}</td>
                          <td className="min-w-[200px]">{d.fornecedor}</td>
                          <td className="num whitespace-nowrap">{reais(d.valor, 2)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </Tabela>
                  <Paginacao pagina={dados.pagina} porPagina={dados.porPagina} total={dados.total} aoMudar={setPagina} />
                </>
              )}
            </section>
          </>
        )}
      </Carga>

      {score && <Composicao s={score} />}
    </div>
  )
}
