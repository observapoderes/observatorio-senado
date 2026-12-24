'use client'

import { useState } from 'react'
import { getCargos, getComissoes } from '@/lib/api'
import { useNumeroDoArquivo } from '@/lib/legislatura-contexto'
import { textoCargo } from '@/lib/senador'
import { dataCurta } from '@/lib/formato'
import { Carga } from './Compartilhado'
import { useCarga } from './useCarga'

/** Comissões e cargos, em duas listas. As encerradas ficam atrás de um botão. */
export default function AbaComissoesCargos({ codigo }: { codigo: string }) {
  const legislatura = useNumeroDoArquivo()
  const [verEncerrados, setVerEncerrados] = useState(false)
  const com = useCarga(() => getComissoes(codigo, false, legislatura), `${codigo}|comissoes`)
  const car = useCarga(() => getCargos(codigo, false, legislatura), `${codigo}|cargos`)
  const comissoes = com.dados?.data ?? []
  const cargos = car.dados?.data ?? []
  const encerrados = comissoes.filter((c) => !c.ativo).length + cargos.filter((c) => !c.ativo).length

  return (
    <div className="grid gap-10 lg:grid-cols-2">
      <section aria-labelledby="h-comissoes">
        <h3 id="h-comissoes" className="titulo-bloco">Comissões</h3>
        <Carga estado={com.estado} carregando="Buscando as comissões" falha="Não foi possível carregar as comissões." aoTentar={com.tentar} mostrarVazio={com.estado === 'ok' && comissoes.length === 0} vazio="Nenhuma comissão registrada.">
          {!verEncerrados && comissoes.length > 0 && !comissoes.some((c) => c.ativo) && <p className="corpo mt-2 text-tinta-2">Nenhuma comissão em andamento.</p>}
          <ul className="mt-2 border-t border-tinta">
            {comissoes.filter((c) => verEncerrados || c.ativo).map((c) => (
              <li key={`${c.codigo}-${c.dataInicio}`} className="border-b border-linha py-3">
                <p className="tabela">
                  <span className="font-semibold">{c.sigla}</span>
                  <span className="ml-2 text-tinta-2">{c.participacao}</span>
                  {!c.ativo && <span className="ml-2 text-tinta-3">encerrada</span>}
                </p>
                <p className="apoio text-tinta-2">{c.nome}</p>
                <p className="apoio text-tinta-3">Desde {dataCurta(c.dataInicio)}{c.dataFim ? `, até ${dataCurta(c.dataFim)}` : ''}</p>
              </li>
            ))}
          </ul>
        </Carga>
      </section>
      <section aria-labelledby="h-cargos">
        <h3 id="h-cargos" className="titulo-bloco">Cargos e funções</h3>
        <Carga estado={car.estado} carregando="Buscando os cargos" falha="Não foi possível carregar os cargos." aoTentar={car.tentar} mostrarVazio={car.estado === 'ok' && cargos.length === 0} vazio="Nenhum cargo registrado.">
          {!verEncerrados && cargos.length > 0 && !cargos.some((c) => c.ativo) && <p className="corpo mt-2 text-tinta-2">Nenhum cargo em andamento.</p>}
          <ul className="mt-2 border-t border-tinta">
            {cargos.filter((c) => verEncerrados || c.ativo).map((c, i) => (
              <li key={`${c.cargo}-${c.dataInicio}-${i}`} className="border-b border-linha py-3">
                <p className="tabela font-semibold">
                  {textoCargo(c.cargo)}
                  {!c.ativo && <span className="ml-2 font-normal text-tinta-3">encerrado</span>}
                </p>
                {c.comissaoNome && <p className="apoio text-tinta-2">{c.comissaoNome}{c.comissaoSigla ? ` (${c.comissaoSigla})` : ''}</p>}
                <p className="apoio text-tinta-3">Desde {dataCurta(c.dataInicio)}{c.dataFim ? `, até ${dataCurta(c.dataFim)}` : ''}</p>
              </li>
            ))}
          </ul>
        </Carga>
      </section>
      {encerrados > 0 && (
        <div className="lg:col-span-2">
          <button type="button" className="botao botao-secundario" aria-pressed={verEncerrados} onClick={() => setVerEncerrados((v) => !v)}>
            {verEncerrados ? 'Esconder os encerrados' : `Mostrar os ${encerrados} encerrados`}
          </button>
        </div>
      )}
    </div>
  )
}
