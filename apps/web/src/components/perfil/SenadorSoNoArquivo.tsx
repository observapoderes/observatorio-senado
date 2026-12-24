import Link from 'next/link'
import { FotoSenador } from '@/components/ui'
import { caminhoArquivoSenador, fraseForaDeExercicio, rotuloComAnos, textoLinkNotaAnterior, type LegislaturaArquivada, type LegislaturaCorrente } from '@/lib/legislatura'
import type { IdsScore } from '@/lib/types'

/** Página curta de quem não está na coorte da legislatura corrente: diz isso e leva ao perfil dele no arquivo. */
export default function SenadorSoNoArquivo({ s, arquivo, corrente }: { s: IdsScore; arquivo: LegislaturaArquivada; corrente: Pick<LegislaturaCorrente, 'numero'> }) {
  const tratamento = s.formaTratamento === 'Senadora' ? 'Senadora' : 'Senador'
  return (
    <div>
      <p className="apoio">
        <Link className="ligacao" href="/">Todos os senadores</Link>
      </p>
      <header className="mt-6 flex gap-4 sm:gap-6">
        <FotoSenador src={s.fotoUrl} nome={s.nome} tamanho={64} />
        <div className="min-w-0">
          <h1 className="titulo-pagina">{s.nome}</h1>
          <p className="corpo mt-3">{s.partido}, {s.uf}, na {rotuloComAnos(arquivo)}</p>
        </div>
      </header>
      <p className="corpo mt-6 max-w-texto">
        {tratamento} {s.nome} {fraseForaDeExercicio(corrente)} Os números do mandato ficam no arquivo.
      </p>
      <p className="mt-4">
        <Link href={caminhoArquivoSenador(arquivo.numero, s.senadorCod)} className="ligacao">{textoLinkNotaAnterior(arquivo)}</Link>
      </p>
    </div>
  )
}
