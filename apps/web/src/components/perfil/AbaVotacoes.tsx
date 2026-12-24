'use client'

import { useState } from 'react'
import { Placar, Voto, palavraDoVoto } from '@/components/ui'
import { getVotacoes } from '@/lib/api'
import { anoInicial } from '@/lib/anos'
import { useLegislatura, useNumeroDoArquivo } from '@/lib/legislatura-contexto'
import { dataCurta, inteiro } from '@/lib/formato'
import Paginacao from './Paginacao'
import { Carga, Ligacao, SeletorAno } from './Compartilhado'
import { useCarga } from './useCarga'

const POR_PAGINA = 25

export default function AbaVotacoes({ codigo }: { codigo: string }) {
  const { anos } = useLegislatura()
  const legislatura = useNumeroDoArquivo()
  const [ano, setAno] = useState(() => anoInicial(anos))
  const [pagina, setPagina] = useState(1)
  const { estado, dados, tentar } = useCarga(() => getVotacoes(codigo, { ano, pagina, porPagina: POR_PAGINA, legislatura }), `${codigo}|${ano}|${pagina}`)
  const r = dados?.resumo

  return (
    <div>
      <SeletorAno valor={ano} aoMudar={(a) => { setAno(a ?? anoInicial(anos)); setPagina(1) }} className="max-w-[160px]" />

      <Carga
        estado={estado}
        carregando={`Buscando as votações de ${ano}`}
        falha={`Não foi possível carregar as votações de ${ano}.`}
        aoTentar={tentar}
        mostrarVazio={!!dados && dados.total === 0}
        vazio={`Nenhuma votação nominal registrada em ${ano}.`}
      >
        {dados && (
          <>
            {r ? (
              <div className="mt-6 max-w-[640px]">
                <h3 className="titulo-bloco">Como votou em {ano}</h3>
                <Placar className="mt-2" rotulo={`Votos em ${ano}`} sim={r.sim} nao={r.nao} abstencao={r.abstencao} secreto={r.secreto} presente={r.presente} naoVotou={r.outros} palavraNaoVotou="Ausente ou licenciado" />
                <p className="apoio mt-2 text-tinta-2">
                  Soma das {inteiro(dados.total)} votações nominais do ano. No voto secreto, o Senado informa que o senador votou, mas não o lado. “Presente, não votou” inclui quem presidia a sessão. “Ausente ou licenciado” inclui missão oficial e atividade parlamentar fora do plenário.
                </p>
              </div>
            ) : (
              <p className="apoio mt-6 text-tinta-2">{inteiro(dados.total)} votações nominais em {ano}.</p>
            )}

            <ul className="mt-6 border-t border-tinta">
              {dados.data.map((v) => (
                <li key={`${v.codigoSessao}-${v.codigoVotacao}`} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 border-b border-linha py-3">
                  <p className="tabela min-w-0">
                    <span className="font-semibold">{v.identificacao}</span>
                    <span className="ml-2 text-tinta-2">{dataCurta(v.dataSessao)}</span>
                  </p>
                  <Voto voto={v.voto} palavra={palavraDoVoto(v.voto)} className="justify-self-end" />
                  <p className="apoio col-span-2 line-clamp-2 text-tinta-2">{v.descricaoVotacao}</p>
                  {v.url && (
                    <p className="apoio col-span-2">
                      <Ligacao href={v.url}>Ver a matéria no Senado</Ligacao>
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
