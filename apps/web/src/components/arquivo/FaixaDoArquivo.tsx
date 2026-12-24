'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Aviso } from '@/components/ui'
import { useArquivo } from '@/lib/legislatura-contexto'
import { CAMINHO_LEGISLATURAS, avisoArquivoEmFechamento, caminhoArquivo, caminhoArquivoDados, caminhoArquivoPremiacao, caminhoArquivoVoto, rotuloLegislatura } from '@/lib/legislatura'

/**
 * Faixa de cada página do arquivo, logo abaixo da abertura com foto: onde o leitor está, as quatro partes do arquivo e,
 * enquanto o ranking final não foi congelado, o aviso do item 16. Fora do arquivo não mostra nada.
 */
export default function FaixaDoArquivo() {
  const arquivo = useArquivo()
  const atual = (usePathname() ?? '').replace(/\/+$/, '')
  if (!arquivo) return null
  const { numero } = arquivo
  const itens = [
    { href: caminhoArquivo(numero), rotulo: 'Ranking', exato: true },
    { href: caminhoArquivoPremiacao(numero), rotulo: 'Prêmio' },
    { href: caminhoArquivoVoto(numero), rotulo: 'Voto e consulta pública' },
    { href: caminhoArquivoDados(numero), rotulo: 'Dados e planilha' },
  ]
  const ativo = (i: (typeof itens)[number]) => {
    const alvo = i.href.replace(/\/+$/, '')
    return i.exato ? atual === alvo || atual.startsWith(`${alvo}/senador`) : atual.startsWith(alvo)
  }
  return (
    <div className="mb-8">
      <p className="apoio">
        <Link href={CAMINHO_LEGISLATURAS} className="ligacao">Legislaturas</Link>
        <span className="mx-2 text-tinta-3" aria-hidden="true">/</span>
        <span>{rotuloLegislatura({ numero })}</span>
      </p>
      <nav aria-label={`Arquivo da ${rotuloLegislatura({ numero })}`} className="mt-2">
        <ul className="corpo flex flex-wrap gap-x-6 gap-y-1">
          {itens.map((i) => (
            <li key={i.href}>
              <Link href={i.href} className="ligacao" aria-current={ativo(i) ? 'page' : undefined}>
                {i.rotulo}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {arquivo.status === 'fechando' && (
        <Aviso className="mt-6 max-w-texto">
          <p>{avisoArquivoEmFechamento(arquivo)}</p>
        </Aviso>
      )}
    </div>
  )
}
