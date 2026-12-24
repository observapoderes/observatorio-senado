import Link from 'next/link'
import { data as dataIso, inteiro as pct, numero } from '@/lib/consulta'
import { rotuloLegislatura } from '@/lib/legislatura'
import { useLegislatura } from '@/lib/legislatura-contexto'

export interface ResumoConsulta {
  pct: number | null
  projetos: number
  atualizadoEm: string
}

/** Uma linha sobre "Voto e consulta pública", com o número do dia vindo da API. Sem o número, só a chamada. */
export default function VotoConsulta({ resumo }: { resumo: ResumoConsulta | null }) {
  const leg = useLegislatura()
  return (
    <section className="secao" aria-labelledby="voto-consulta">
      <h2 id="voto-consulta" className="titulo-secao">
        Voto e consulta pública
      </h2>
      <p className="corpo mt-3 min-h-[50px] max-w-texto">
        {resumo && resumo.pct !== null ? (
          <>
            Em {numero(resumo.projetos)} projetos da {rotuloLegislatura(leg)}, <strong>{pct(resumo.pct)}</strong> dos votos dos senadores ficaram do mesmo lado que a maioria da consulta pública. Dados de {dataIso(resumo.atualizadoEm)}.
          </>
        ) : (
          'Compare como cada senador votou com o resultado da consulta pública do Senado sobre o mesmo projeto.'
        )}
      </p>
      <p className="mt-2">
        <Link href="/voto-e-consulta/" className="ligacao">
          Ver como cada senador votou
        </Link>
      </p>
    </section>
  )
}
