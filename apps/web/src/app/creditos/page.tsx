import type { Metadata } from 'next'
import { redes } from '@/lib/meta'
import FotoFundo from '@/components/FotoFundo'
import { dataCurta } from '@/lib/formato'
import { FOTOS, LICENCA_FOTOS, type NomeFoto } from '@/lib/fotos'

const DESCRICAO = 'Autor, data, endereço original e licença de cada foto usada no site.'

export const metadata: Metadata = {
  title: 'Créditos das fotos | Observatório do Senado',
  description: DESCRICAO,
  alternates: { canonical: '/creditos/' },
  ...redes('Créditos das fotos | Observatório do Senado', DESCRICAO, '/creditos/'),
}

export default function CreditosPage() {
  const fotos = Object.entries(FOTOS) as [NomeFoto, (typeof FOTOS)[NomeFoto]][]
  return (
    <>
      <FotoFundo foto="congresso-cupulas">
        <h1 className="titulo-pagina">Créditos das fotos</h1>
        <p className="abertura mt-3 max-w-texto">
          As fotos de abertura das páginas são da Agência Senado, que as publica no Flickr com licença aberta.
        </p>
      </FotoFundo>

      <p className="corpo max-w-texto">
        Todas estão sob a licença{' '}
        <a className="ligacao" href={LICENCA_FOTOS.url} rel="license noopener noreferrer" target="_blank">
          Creative Commons Atribuição 2.0 (CC BY 2.0)
        </a>
        . Aqui elas aparecem recortadas, reduzidas e escurecidas para dar leitura ao texto. O uso não significa apoio da
        Agência Senado nem dos fotógrafos a este projeto.
      </p>

      <ul className="mt-8 border-t border-tinta">
        {fotos.map(([nome, f]) => (
          <li key={nome} id={nome} className="flex scroll-mt-6 items-center gap-4 border-b border-linha py-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`/fotos/${nome}-640.webp`}
              alt={f.descricao}
              width={f.largura}
              height={f.altura}
              loading="lazy"
              className="h-14 w-[84px] shrink-0 object-cover"
              style={{ objectPosition: f.foco }}
            />
            <p className="apoio">
              <a className="ligacao" href={f.origem} target="_blank" rel="noopener noreferrer">
                {f.titulo}
              </a>
              . Foto: {f.autor}/Agência Senado, {dataCurta(f.data)}, {LICENCA_FOTOS.nome}.
            </p>
          </li>
        ))}
      </ul>
    </>
  )
}
