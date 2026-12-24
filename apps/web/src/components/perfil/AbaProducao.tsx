'use client'

import { useState } from 'react'
import { Abas, Etiqueta, PainelAba } from '@/components/ui'
import { getApartes, getAutorias, getDiscursos, getRelatorias } from '@/lib/api'
import { anoInicial } from '@/lib/anos'
import { useLegislatura, useNumeroDoArquivo } from '@/lib/legislatura-contexto'
import { dataCurta, inteiro } from '@/lib/formato'
import type { IdsScore, ResumoTramitacao } from '@/lib/types'
import Paginacao from './Paginacao'
import { Carga, Ligacao, SeletorAno } from './Compartilhado'
import { useCarga } from './useCarga'

const ETAPAS = [
  ['sem_avanco', 'Sem avanço comprovado', 0],
  ['instrucao', 'Avanço deliberativo', 1],
  ['aprovado_senado', 'Aprovadas no Senado', 2],
  ['camara', 'Destinadas à Câmara', 2],
  ['sancao', 'À sanção ou promulgação', 3],
  ['norma', 'Transformadas em norma', 4],
] as const

function Tramitacao({ resumo }: { resumo: ResumoTramitacao }) {
  return (
    <div className="mb-8 max-w-[760px]">
      <h3 className="titulo-bloco">Até onde avançaram as proposições normativas</h3>
      <p className="apoio mt-1 text-tinta-2">
        {inteiro(resumo.normativas)} proposições normativas na janela avaliada. Cada projeto conta uma vez, no maior avanço comprovado até {dataCurta(resumo.dataCorte)}.
      </p>
      <dl className="mt-3 border-t border-tinta">
        {ETAPAS.map(([etapa, rotulo, pontos]) => (
          <div key={etapa} className="flex items-baseline justify-between gap-4 border-b border-linha py-2">
            <dt className="tabela">
              {rotulo} <span className="text-tinta-3">({pontos} {pontos === 1 ? 'ponto' : 'pontos'})</span>
            </dt>
            <dd className="num tabela font-semibold">{inteiro(resumo.porEtapa[etapa])}</dd>
          </div>
        ))}
      </dl>
      <p className="ressalva mt-3">
        Avanço ponderado de {(100 * resumo.proporcao).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}% do máximo possível, antes do ajuste pelo tamanho da amostra. Não é o percentual de projetos que viraram lei. Requerimentos e indicações contam na produtividade, não na efetividade.
      </p>
      {resumo.evidenciasSemData > 0 && <p className="apoio mt-2 text-tinta-2">Há registros de avanço sem data verificável; eles não acrescentam pontos.</p>}
    </div>
  )
}

export function AbaAutorias({ codigo, score }: { codigo: string; score: IdsScore | null }) {
  const legislatura = useNumeroDoArquivo()
  const [ano, setAno] = useState<number | undefined>(undefined)
  const [pagina, setPagina] = useState(1)
  const { estado, dados, tentar } = useCarga(() => getAutorias(codigo, { ano, pagina, porPagina: 25, legislatura }), `${codigo}|${ano}|${pagina}`)
  return (
    <div>
      {score?.tramitacao && <Tramitacao resumo={score.tramitacao} />}
      <SeletorAno todos valor={ano} aoMudar={(a) => { setAno(a); setPagina(1) }} className="max-w-[200px]" />
      <Carga estado={estado} carregando="Buscando as autorias" falha="Não foi possível carregar as autorias." aoTentar={tentar} mostrarVazio={!!dados && dados.total === 0} vazio="Nenhuma autoria registrada neste recorte.">
        {dados && (
          <>
            <p className="apoio mt-4 text-tinta-2">{inteiro(dados.total)} {dados.total === 1 ? 'autoria' : 'autorias'}</p>
            <ul className="mt-2 border-t border-tinta">
              {dados.data.map((a) => (
                <li key={a.idProcesso} className="border-b border-linha py-3">
                  <p className="tabela">
                    <span className="font-semibold">{a.identificacao}</span>
                    {a.dataApresentacao && <span className="ml-2 text-tinta-2">{dataCurta(a.dataApresentacao)}</span>}
                    {a.autoriaTexto?.includes(',') && <Etiqueta className="ml-2">Coautoria</Etiqueta>}
                  </p>
                  <p className="apoio mt-1 line-clamp-3 text-tinta-2">{a.ementa}</p>
                  {a.situacao && <p className="apoio mt-1">Situação: {a.situacao}</p>}
                  {a.tramitacao &&
                    (a.tramitacao.normativa ? (
                      <details className="apoio mt-1 text-tinta-2">
                        <summary className="cursor-pointer">
                          {a.tramitacao.rotulo}: {a.tramitacao.pontos} de 4 pontos de avanço
                        </summary>
                        <ul className="mt-1 list-none">
                          {a.tramitacao.evidencias.map((e, i) => (
                            <li key={i}>
                              {dataCurta(e.data)}: {e.descricao}
                            </li>
                          ))}
                        </ul>
                      </details>
                    ) : (
                      <p className="apoio mt-1 text-tinta-2">Conta na produtividade; não entra na efetividade.</p>
                    ))}
                  {a.url && (
                    <p className="apoio mt-1">
                      <Ligacao href={a.url}>Ver no Senado</Ligacao>
                    </p>
                  )}
                </li>
              ))}
            </ul>
            <Paginacao pagina={dados.pagina} porPagina={dados.porPagina} total={dados.total} aoMudar={setPagina} />
          </>
        )}
      </Carga>
    </div>
  )
}

export function AbaRelatorias({ codigo }: { codigo: string }) {
  const legislatura = useNumeroDoArquivo()
  const [ano, setAno] = useState<number | undefined>(undefined)
  const [pagina, setPagina] = useState(1)
  const { estado, dados, tentar } = useCarga(() => getRelatorias(codigo, { ano, pagina, porPagina: 25, legislatura }), `${codigo}|${ano}|${pagina}`)
  return (
    <div>
      <SeletorAno todos valor={ano} aoMudar={(a) => { setAno(a); setPagina(1) }} className="max-w-[200px]" />
      <Carga estado={estado} carregando="Buscando as relatorias" falha="Não foi possível carregar as relatorias." aoTentar={tentar} mostrarVazio={!!dados && dados.total === 0} vazio="Nenhuma relatoria registrada neste recorte.">
        {dados && (
          <>
            <p className="apoio mt-4 text-tinta-2">{inteiro(dados.total)} {dados.total === 1 ? 'relatoria' : 'relatorias'}</p>
            <ul className="mt-2 border-t border-tinta">
              {dados.data.map((r) => (
                <li key={`${r.idProcesso}-${r.dataDesignacao}`} className="border-b border-linha py-3">
                  <p className="tabela">
                    <span className="font-semibold">{r.identificacao || `Processo ${r.idProcesso}`}</span>
                    <span className="ml-2 text-tinta-2">{r.papel}</span>
                    {r.comissaoSigla && <span className="ml-2 text-tinta-2" title={r.comissaoNome}>{r.comissaoSigla}</span>}
                  </p>
                  <p className="apoio mt-1 line-clamp-3 text-tinta-2">{r.ementa}</p>
                  <p className="apoio mt-1">
                    Designado em {dataCurta(r.dataDesignacao)}
                    {r.dataDestituicao && `. Encerrada em ${dataCurta(r.dataDestituicao)}${r.encerramento ? ` (${r.encerramento})` : ''}`}
                  </p>
                  {r.url && (
                    <p className="apoio mt-1">
                      <Ligacao href={r.url}>Ver no Senado</Ligacao>
                    </p>
                  )}
                </li>
              ))}
            </ul>
            <Paginacao pagina={dados.pagina} porPagina={dados.porPagina} total={dados.total} aoMudar={setPagina} />
          </>
        )}
      </Carga>
    </div>
  )
}

function ListaPronunciamentos({ codigo, tipo }: { codigo: string; tipo: 'discursos' | 'apartes' }) {
  const { anos } = useLegislatura()
  const legislatura = useNumeroDoArquivo()
  const [ano, setAno] = useState(() => anoInicial(anos))
  const [pagina, setPagina] = useState(1)
  const nome = tipo === 'discursos' ? 'discurso' : 'aparte'
  const buscar = tipo === 'discursos' ? getDiscursos : getApartes
  const { estado, dados, tentar } = useCarga(() => buscar(codigo, { ano, pagina, porPagina: 20, legislatura }), `${codigo}|${tipo}|${ano}|${pagina}`)
  return (
    <div>
      <SeletorAno valor={ano} aoMudar={(a) => { setAno(a ?? anoInicial(anos)); setPagina(1) }} className="max-w-[160px]" />
      <Carga estado={estado} carregando={`Buscando os ${nome}s de ${ano}`} falha={`Não foi possível carregar os ${nome}s de ${ano}.`} aoTentar={tentar} mostrarVazio={!!dados && dados.total === 0} vazio={`Nenhum ${nome} registrado em ${ano}.`}>
        {dados && (
          <>
            <p className="apoio mt-4 text-tinta-2">{inteiro(dados.total)} {dados.total === 1 ? nome : `${nome}s`} em {ano}</p>
            <ul className="mt-2 border-t border-tinta">
              {dados.data.map((d) => (
                <li key={d.codigoPronunciamento} className="border-b border-linha py-3">
                  <p className="tabela">
                    <span className="font-semibold">{dataCurta(d.data)}</span>
                    <span className="ml-2 text-tinta-2">{d.tipoUsoPalavra}</span>
                    {d.casa && <span className="ml-2 text-tinta-3">{d.casa}</span>}
                  </p>
                  <p className="apoio mt-1 line-clamp-3 text-tinta-2">{d.resumo}</p>
                  {d.urlTextoIntegral && (
                    <p className="apoio mt-1">
                      <Ligacao href={d.urlTextoIntegral}>Ler o texto integral</Ligacao>
                    </p>
                  )}
                </li>
              ))}
            </ul>
            <Paginacao pagina={dados.pagina} porPagina={dados.porPagina} total={dados.total} aoMudar={setPagina} />
          </>
        )}
      </Carga>
    </div>
  )
}

/** Discursos e apartes ficam juntos: dois recortes do que o senador disse em plenário. */
export function AbaDiscursos({ codigo }: { codigo: string }) {
  const [tipo, setTipo] = useState<'discursos' | 'apartes'>('discursos')
  return (
    <div>
      <Abas
        idBase="pron"
        rotulo="Tipo de pronunciamento"
        valor={tipo}
        aoMudar={(id) => setTipo(id as 'discursos' | 'apartes')}
        opcoes={[
          { id: 'discursos', rotulo: 'Discursos' },
          { id: 'apartes', rotulo: 'Apartes' },
        ]}
      />
      <PainelAba idBase="pron" id={tipo}>
        <ListaPronunciamentos key={tipo} codigo={codigo} tipo={tipo} />
      </PainelAba>
    </div>
  )
}
