import Link from 'next/link'
import FotoFundo from '@/components/FotoFundo'
import Simbolo from '@/components/marca/Simbolo'
import RotaSenadorAusente from '@/components/perfil/RotaSenadorAusente'

export const metadata = { title: 'Página não encontrada | Observatório do Senado' }

export default function NotFound() {
  return (
    <RotaSenadorAusente>
      <FotoFundo foto="cadeira-azul">
        <Simbolo versao="branca" className="mb-6 h-16 w-16" />
        <h1 className="titulo-pagina">Esta página não existe</h1>
        <p className="abertura mt-3 max-w-texto">
          O endereço pode ter sido digitado errado ou a página mudou de lugar.
        </p>
      </FotoFundo>
      <h2 className="titulo-bloco">Procure por aqui</h2>
      <ul className="mt-3 max-w-[68ch] border-t border-tinta">
        {[
          ['/', 'Senadores', 'a lista com a nota e a posição de cada um'],
          ['/voto-e-consulta/', 'Voto e consulta', 'como cada senador votou e o que a consulta pública apontou'],
          ['/contato/', 'Contato', 'para avisar de um erro ou de um link quebrado'],
        ].map(([href, nome, descricao]) => (
          <li key={href} className="border-b border-linha">
            <Link href={href} className="flex min-h-11 flex-col gap-0.5 py-3 sm:flex-row sm:items-baseline sm:gap-4">
              <span className="ligacao w-48 shrink-0 font-semibold">{nome}</span>
              <span className="text-tinta-2">{descricao}</span>
            </Link>
          </li>
        ))}
      </ul>
    </RotaSenadorAusente>
  )
}
