'use client'

import type { ReactNode } from 'react'
import { getPerfil } from '@/lib/api'
import { dataCurta } from '@/lib/formato'
import { Carga, Ligacao } from './Compartilhado'
import { useCarga } from './useCarga'

const Bloco = ({ titulo, children }: { titulo: string; children: ReactNode }) => (
  <section className="max-w-[760px]">
    <h3 className="titulo-bloco">{titulo}</h3>
    <div className="mt-2 border-t border-tinta">{children}</div>
  </section>
)

const Linha = ({ rotulo, children }: { rotulo: string; children: ReactNode }) => (
  <div className="grid gap-x-4 border-b border-linha py-2 sm:grid-cols-[160px_minmax(0,1fr)]">
    <dt className="apoio text-tinta-2">{rotulo}</dt>
    <dd className="tabela min-w-0 break-words">{children}</dd>
  </div>
)

export default function AbaBiografia({ codigo }: { codigo: string }) {
  const { estado, dados: p, tentar } = useCarga(() => getPerfil(codigo), codigo)
  return (
    <Carga estado={estado} carregando="Buscando a biografia e o contato" falha="Não foi possível carregar a biografia e o contato." aoTentar={tentar}>
      {p && (
        <div className="space-y-10">
          <Bloco titulo="Contato oficial">
            <dl>
              {p.email && <Linha rotulo="E-mail"><a className="ligacao" href={`mailto:${p.email}`}>{p.email}</a></Linha>}
              {p.paginaSenado && <Linha rotulo="Página no Senado"><Ligacao href={p.paginaSenado}>{p.paginaSenado}</Ligacao></Linha>}
              {p.telefones && p.telefones.length > 0 && <Linha rotulo="Telefones">{p.telefones.join(', ')}</Linha>}
              {p.endereco && <Linha rotulo="Endereço">{p.endereco}</Linha>}
            </dl>
          </Bloco>
          {p.mandatos.length > 0 && (
            <Bloco titulo="Mandatos">
              <ul>
                {p.mandatos.map((m, i) => (
                  <li key={i} className="border-b border-linha py-2">
                    <p className="tabela font-semibold">{m.legislatura}ª Legislatura <span className="font-normal text-tinta-2">{m.participacao}{m.partido ? `, ${m.partido}` : ''}</span></p>
                    <p className="apoio text-tinta-2">{dataCurta(m.inicio)} a {m.fim ? dataCurta(m.fim) : 'em curso'}</p>
                    {m.suplentes?.map((s, j) => <p key={j} className="apoio text-tinta-3">{s.descricao}: {s.nome}</p>)}
                  </li>
                ))}
              </ul>
            </Bloco>
          )}
          {p.filiacoes.length > 0 && (
            <Bloco titulo="Filiações partidárias">
              <ul>
                {p.filiacoes.map((f, i) => (
                  <li key={i} className="flex items-baseline justify-between gap-4 border-b border-linha py-2">
                    <span className="tabela font-semibold">{f.partido}</span>
                    <span className="apoio text-tinta-2">{dataCurta(f.dataFiliacao)} a {f.dataDesfiliacao ? dataCurta(f.dataDesfiliacao) : 'em curso'}</span>
                  </li>
                ))}
              </ul>
            </Bloco>
          )}
          {p.profissoes.length > 0 && <Bloco titulo="Profissões"><p className="tabela border-b border-linha py-2">{p.profissoes.join(', ')}</p></Bloco>}
          {p.formacao.length > 0 && (
            <Bloco titulo="Formação acadêmica">
              <ul>
                {p.formacao.map((f, i) => (
                  <li key={i} className="tabela border-b border-linha py-2">
                    <span className="font-semibold">{f.curso}</span>
                    {f.nivel ? `, ${f.nivel}` : ''}
                    {f.instituicao ? `, ${f.instituicao}` : ''}
                  </li>
                ))}
              </ul>
            </Bloco>
          )}
          <p className="apoio text-tinta-2">Fonte: dados abertos do Senado Federal.</p>
        </div>
      )}
    </Carga>
  )
}
