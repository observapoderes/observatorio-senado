'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { PainelConsulta } from '@/lib/consulta'
import { consultaDividida, data, getPainelConsulta, inteiro, numero, PCT_CONSULTA_DIVIDIDA, votosConsulta } from '@/lib/consulta'
import Projetos from '@/components/consulta/Projetos'
import AoMudarEndereco from '@/components/AoMudarEndereco'
import FotoFundo from '@/components/FotoFundo'
import FaixaDoArquivo from '@/components/arquivo/FaixaDoArquivo'
import { Aviso, Estado } from '@/components/ui'
import { estiloDoTraco, useTraco } from '@/components/ui/useTraco'
import AvisoBuildAntigo from '@/components/AvisoBuildAntigo'
import Link from 'next/link'
import { caminhoArquivoVoto, fraseVotoArquivoVazio, fraseVotoSemPainel, fraseVotoVazio, TITULO_VOTO_SEM_PAINEL, legislaturaAnterior, rotuloLegislatura, textoLinkVotoAnterior, tituloVotoVazio, TITULO_VOTO_ARQUIVO_VAZIO } from '@/lib/legislatura'
import { useFaseMudou, useLegislatura, useLegislaturas, useNumeroDoArquivo } from '@/lib/legislatura-contexto'
import { DetalhePartido, DetalheSenador, Partidos, Senadores } from '@/components/consulta/Pessoas'

const VISOES = [
  ['projetos', 'Por projeto'],
  ['senadores', 'Por senador'],
  ['partidos', 'Por partido'],
] as const
const TITULO_VISAO = { projetos: 'Projetos votados', senadores: 'Senadores', partidos: 'Partidos' } as const
const DIAS_ATRASO = 3

// O endereço é lido no navegador (não com useSearchParams): assim a abertura com a foto vai pronta no HTML e
// não é refeita quando o JavaScript chega, o que atrasava o carregamento da maior imagem da tela.
export default function PainelDaConsulta() {
  const [busca, setBusca] = useState('')
  const ler = useCallback(() => setBusca(window.location.search), [])
  useEffect(() => {
    ler()
    window.addEventListener('popstate', ler)
    return () => window.removeEventListener('popstate', ler)
  }, [ler])
  return (
    <>
      <AoMudarEndereco aoMudar={ler} />
      <Painel params={new URLSearchParams(busca)} aoNavegar={ler} />
    </>
  )
}

function Painel({ params, aoNavegar }: { params: URLSearchParams; aoNavegar: () => void }) {
  const leg = useLegislatura()
  const numeroArquivo = useNumeroDoArquivo()
  const todas = useLegislaturas()
  const anterior = numeroArquivo ? null : legislaturaAnterior(todas)
  const base = numeroArquivo ? caminhoArquivoVoto(numeroArquivo) : '/voto-e-consulta/'
  const [painel, setPainel] = useState<PainelConsulta | null>(null)
  const [erro, setErro] = useState(false)
  // 503: o painel da legislatura nova ainda não foi gravado. Não é falha: é um painel sem projeto.
  const [semPainel, setSemPainel] = useState(false)
  const desatualizada = useFaseMudou()

  const carregar = useCallback(() => {
    setErro(false)
    setSemPainel(false)
    getPainelConsulta(numeroArquivo)
      .then(setPainel)
      .catch((e: { status?: number }) => (e?.status === 503 ? setSemPainel(true) : setErro(true)))
  }, [numeroArquivo])
  useEffect(carregar, [carregar])

  // Se a próxima mudança deve levar o leitor até o trecho novo. Abrir os votos na própria lista não leva.
  const levar = useRef<'abertura' | 'sim' | 'nao'>('abertura')

  // O endereço guarda a visão aberta: dá para voltar e para compartilhar o link.
  const ir = (novo: Record<string, string | number>, rolar = true) => {
    levar.current = rolar ? 'sim' : 'nao'
    const q = new URLSearchParams(Object.entries(novo).map(([k, v]) => [k, String(v)])).toString()
    window.history.pushState(null, '', q ? `?${q}` : window.location.pathname)
    aoNavegar()
  }
  const abrirSenador = (codigo: number) => ir({ ver: 'senadores', senador: codigo })
  const abrirProjeto = (codigo: number) => ir({ projeto: codigo })

  const visao = VISOES.find(([v]) => v === params.get('ver'))?.[0] ?? 'projetos'
  const senador = Number(params.get('senador')) || null
  const partido = params.get('partido')
  const projeto = Number(params.get('projeto')) || null
  // Traço da visão ativa, que desliza de uma à outra. O grupo só existe com o painel carregado.
  const abas = useRef<HTMLElement>(null)
  const traco = useTraco(abas, painel ? visao : '')

  // Leva até o projeto, senador ou partido pedido, vindo de outra visão ou de um link direto.
  useEffect(() => {
    if (!painel) return
    const modo = levar.current
    levar.current = 'nao'
    if (modo === 'nao' || (modo === 'abertura' && !projeto && !senador && !partido)) return
    const alvo = projeto ? document.getElementById(`projeto-${projeto}`)?.closest('li') : document.getElementById('painel')
    alvo?.scrollIntoView({ block: 'start' })
    // O botão clicado saiu da tela: o foco vai para o título do que abriu.
    if (modo === 'sim') alvo?.querySelector<HTMLElement>('h2, h3')?.focus({ preventScroll: true })
  }, [painel, visao, projeto, senador, partido])

  if (semPainel || (painel && painel.projetos.length === 0)) {
    return (
      <div className="grupos">
        <Abertura />
        {desatualizada && <AvisoBuildAntigo className="mt-8 max-w-texto" />}
        <section className="secao max-w-texto" aria-labelledby="sem-projeto">
          <h2 id="sem-projeto" className="titulo-secao">{numeroArquivo ? TITULO_VOTO_ARQUIVO_VAZIO : semPainel ? TITULO_VOTO_SEM_PAINEL : tituloVotoVazio(leg)}</h2>
          <p className="corpo mt-3">
            {numeroArquivo ? fraseVotoArquivoVazio(leg) : semPainel ? fraseVotoSemPainel(leg, !!anterior) : fraseVotoVazio(leg, !!anterior)}
            {anterior && (
              <>
                {' '}
                <Link className="ligacao" href={caminhoArquivoVoto(anterior.numero)} prefetch={false}>{textoLinkVotoAnterior(anterior)}</Link>.
              </>
            )}
          </p>
        </section>
      </div>
    )
  }
  if (erro) {
    return (
      <div className="grupos">
        <Abertura />
        <Estado tipo="falhou" texto="Não foi possível carregar os votos e a consulta agora. Confira sua conexão e tente de novo." aoTentar={carregar} altura={240} className="mt-8" />
      </div>
    )
  }
  // Mesma raiz (div com a Abertura primeiro) nos três estados: a foto não é refeita quando os dados chegam.
  if (!painel) {
    return (
      <div className="grupos">
        <Abertura />
        <Estado tipo="carregando" texto="Buscando os votos do Plenário e o resultado das consultas do e-Cidadania" altura={320} className="mt-8" />
      </div>
    )
  }
  const { cobertura, geral } = painel
  const atrasado = !numeroArquivo && Date.now() - Date.parse(painel.atualizadoEm) > DIAS_ATRASO * 24 * 60 * 60 * 1000
  const naConta = painel.projetos.filter((p) => p.ladoConsulta)
  const divididas = naConta.filter(consultaDividida).length
  const participacao = naConta.map(votosConsulta)

  return (
    <div className="grupos">
      <Abertura>
        {geral.pct !== null && (
          <>
            Em {numero(cobertura.projetosNaConta)} projetos da {rotuloLegislatura(leg)}, <strong>{inteiro(geral.pct)}</strong> dos votos dos
            senadores ficaram do mesmo lado que a maioria da consulta pública: {numero(geral.conforme)} votos iguais
            e {numero(geral.contrario)} diferentes.
          </>
        )}
      </Abertura>
      {desatualizada && <AvisoBuildAntigo className="mt-8 max-w-texto" />}
      {atrasado && (
        <Aviso titulo="A atualização diária está atrasada" className="mt-8 max-w-[70ch]">
          <p role="status">Os dados são de {data(painel.atualizadoEm)}.</p>
        </Aviso>
      )}
      <p className="corpo texto-medida mt-8 border-t border-linha pt-3 text-tinta-2">
        A consulta fica aberta no portal e-Cidadania e participa quem quer. Ela mostra a opinião de quem votou lá, não a da
        população inteira.{' '}
        <a href="#como-e-feita" className="ligacao">Como a conta é feita</a>
      </p>

      <div id="painel" className="mt-12 scroll-mt-4">
        <nav ref={abas} aria-label="Visões do painel" className="abas" data-traco={traco ? '' : undefined}>
          {VISOES.map(([v, nome]) => (
            <a
              key={v}
              href={v === 'projetos' ? base : `${base}?ver=${v}`}
              aria-current={visao === v ? 'page' : undefined}
              onClick={(e) => {
                // Ctrl, Shift ou botão do meio: deixa o navegador abrir em outra aba.
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return
                e.preventDefault()
                ir(v === 'projetos' ? {} : { ver: v }, false)
              }}
              className="aba"
            >
              {nome}
            </a>
          ))}
          {traco && <span aria-hidden="true" className="aba-traco" style={estiloDoTraco(traco)} />}
        </nav>
        <div className="mt-6">
          {!(visao === 'senadores' && senador) && !(visao === 'partidos' && partido) && <h2 tabIndex={-1} className="sr-only">{TITULO_VISAO[visao]}</h2>}
          {visao === 'projetos' && <Projetos painel={painel} aberto={projeto} onAbrir={(c) => ir(c ? { projeto: c } : {}, false)} onSenador={abrirSenador} />}
          {visao === 'senadores' && (senador
            ? <DetalheSenador painel={painel} codigo={senador} onVoltar={() => ir({ ver: 'senadores' })} onProjeto={abrirProjeto} />
            : <Senadores painel={painel} onSenador={abrirSenador} />)}
          {visao === 'partidos' && (partido
            ? <DetalhePartido painel={painel} partido={partido} onVoltar={() => ir({ ver: 'partidos' })} onProjeto={abrirProjeto} />
            : <Partidos painel={painel} onPartido={(p) => ir({ ver: 'partidos', partido: p })} />)}
        </div>
      </div>

      <section id="como-e-feita" className="secao scroll-mt-4">
        <h2 className="titulo-secao mt-2">Como a conta é feita</h2>
        <p className="corpo texto-medida mt-3">
          Desde {data(painel.periodo.inicio)}, a base de dados do Senado traz {numero(cobertura.votacoesNominais)} registros de
          votação nominal. Em {numero(cobertura.secretas)} deles o voto foi secreto, quase sempre para aprovar autoridades, e não há
          como saber quem votou o quê. Nos outros {numero(cobertura.votacoesNominais - cobertura.secretas)}, {numero(cobertura.projetosComTextoVotado)} projetos tiveram o
          texto principal votado.
        </p>
        <p className="corpo texto-medida mt-3">
          Para cada projeto vale a última votação nominal do texto principal; numa PEC, a do segundo turno. Uma proposição que voltou
          da Câmara e foi votada de novo conta uma vez só, pela última votação e pela consulta aberta nessa fase. Emendas, trechos
          votados em separado e requerimentos ficam de fora, porque a consulta pergunta se a pessoa apoia o projeto inteiro. A votação
          de substitutivo da Câmara também fica de fora: votar Não nele é preferir o texto do Senado, e não rejeitar o projeto.
          Projetos aprovados sem registro nominal não aparecem.
        </p>
        <p className="corpo texto-medida mt-3">
          O voto Sim ou Não de cada senador é comparado com o lado que teve mais votos na consulta. Quando a consulta termina
          apertada, vale ainda assim a maioria simples.
          {divididas > 0 && ` Em ${numero(divididas)} ${divididas === 1 ? 'projeto' : 'projetos'} da conta o lado mais votado teve menos de ${PCT_CONSULTA_DIVIDIDA}%; ${divididas === 1 ? 'nele' : 'neles'}, a lista avisa que a consulta ficou dividida.`}
          {' '}Ausência, licença, abstenção e presidência da sessão não contam como voto igual nem diferente.
        </p>
        <p className="corpo texto-medida mt-3">
          Só entram no percentual os {numero(cobertura.projetosNaConta)} projetos com pelo menos {numero(painel.minVotosConsulta)} votos
          na consulta. Os outros {numero(cobertura.projetosComTextoVotado - cobertura.projetosNaConta)} podem ser vistos na lista de projetos.
        </p>
        <h3 className="titulo-bloco mt-8">O que a comparação não mostra</h3>
        <p className="corpo texto-medida mt-2">
          O texto pode mudar muito entre a abertura da consulta e a votação no Plenário, e o total de votos da consulta continua
          subindo enquanto o projeto tramita, até mesmo depois da votação.
          {participacao.length > 1 && ` O número de participantes também varia bastante: entre os projetos da conta, vai de ${numero(Math.min(...participacao))} a ${numero(Math.max(...participacao))} votos.`}
          {' '}Aqui todos os projetos têm o mesmo peso.
        </p>
        <p className="ressalva texto-medida mt-6">
          Fontes: <a className="ligacao" href="https://legis.senado.leg.br/dadosabertos" target="_blank" rel="noopener noreferrer">Dados Abertos do Senado</a> (votos)
          e <a className="ligacao" href="https://www12.senado.leg.br/ecidadania/principalmateria" target="_blank" rel="noopener noreferrer">e-Cidadania</a> (consultas).
          Atualizado em {data(painel.atualizadoEm)}. Achou um erro? <a className="ligacao" href="/contato/">Avise</a>.
        </p>
      </section>
    </div>
  )
}

function Abertura({ children }: { children?: React.ReactNode }) {
  return (
    <>
      <FotoFundo foto="plenario-entrada">
        <h1 className="titulo-pagina">O Senado vota como a consulta pública?</h1>
        {children && <p className="abertura mt-3 max-w-texto">{children}</p>}
      </FotoFundo>
      <FaixaDoArquivo />
    </>
  )
}
