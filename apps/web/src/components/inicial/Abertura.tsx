import Link from 'next/link'
import FotoFundo from '@/components/FotoFundo'
import { SeletorUf, estiloBotao } from '@/components/ui'
import { useLegislatura } from '@/lib/legislatura-contexto'

/**
 * Abertura da página inicial: título, o que é a nota, escolha do estado e independência.
 * O HTML estático já traz tudo isso; a data do ranking entra depois dos dados, no fim da linha, sem empurrar o resto.
 */
export default function Abertura({ uf, aoEscolher, dataRanking }: { uf: string; aoEscolher: (uf: string) => void; dataRanking: string }) {
  // Sem nota (fase de registros) a abertura não promete nota nem ranking.
  const semNota = !useLegislatura().publicaNota
  return (
    <FotoFundo foto="plenario-cadeiras" prioridade>
      <h1 className="titulo-pagina">Como andam os senadores do seu estado</h1>
      <p className="abertura mt-3 max-w-texto">
        {semNota
          ? 'Votos, projetos, relatorias, discursos e gastos de cada senador, tirados dos dados abertos do Senado.'
          : 'Nota de 0 a 100 calculada com votos, projetos, relatorias, discursos e gastos registrados pelo Senado.'}
      </p>
      <p className="apoio mt-2 min-h-[18px]">
        <Link href="/metodologia/" prefetch={false} className="text-papel underline underline-offset-4">
          Como a nota é calculada
        </Link>
        {dataRanking && <span> · {semNota ? 'Lista' : 'Ranking'} de {dataRanking}</span>}
      </p>
      <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-end">
        <SeletorUf valor={uf} aoMudar={aoEscolher} rotulo="Seu estado" vazio="Escolha um estado" className="w-full sm:w-[320px]" />
        {uf ? (
          <a href="#estado" className={estiloBotao('secundario', 'w-full sm:w-auto')}>
            Ver os três senadores
          </a>
        ) : (
          <button type="button" disabled className={estiloBotao('secundario', 'w-full sm:w-auto')}>
            Ver os três senadores
          </button>
        )}
      </div>
      <p className="apoio mt-4">Projeto independente, sem vínculo com o Senado Federal.</p>
    </FotoFundo>
  )
}
