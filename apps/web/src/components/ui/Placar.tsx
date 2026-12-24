import { COR_VOTO, PALAVRA_VOTO, Voto, type TipoVoto } from './Voto'
import { inteiro } from '@/lib/formato'

interface PlacarProps {
  sim: number
  nao: number
  abstencao: number
  /** Voto em votação secreta: a fonte não diz qual foi. */
  secreto?: number
  /** Presidia a sessão ou estava presente sem votar. */
  presente?: number
  /** Não votou ou ausente; entra como trecho branco com contorno. Omita se não se aplica. */
  naoVotou?: number
  /** Palavra do trecho branco quando "Não votou" não basta. */
  palavraNaoVotou?: string
  /** Título lido por leitor de tela, p. ex. "Placar da votação de 12/03". */
  rotulo?: string
  className?: string
}

/** Barra única empilhada: Sim, Não, Abstenção (e voto secreto, presente sem votar e Não votou, quando houver), 2 px de folga, números dentro quando cabem e sempre na legenda. */
export function Placar({ sim, nao, abstencao, secreto = 0, presente = 0, naoVotou = 0, palavraNaoVotou = PALAVRA_VOTO.nao_votou, rotulo = 'Placar', className = '' }: PlacarProps) {
  const itens: { tipo: TipoVoto; n: number }[] = [
    { tipo: 'sim', n: sim },
    { tipo: 'nao', n: nao },
    { tipo: 'abstencao', n: abstencao },
    { tipo: 'secreto', n: secreto },
    { tipo: 'presente', n: presente },
    { tipo: 'nao_votou', n: naoVotou },
  ]
  const fixo = (t: TipoVoto) => t === 'sim' || t === 'nao' || t === 'abstencao'
  const palavra = (t: TipoVoto) => (t === 'nao_votou' ? palavraNaoVotou : PALAVRA_VOTO[t])
  const total = itens.reduce((s, i) => s + i.n, 0)
  const frase = itens.filter((i) => i.n > 0 || fixo(i.tipo)).map((i) => `${palavra(i.tipo)} ${inteiro(i.n)}`).join(', ')
  return (
    <div className={className}>
      <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1">
        {itens.filter((i) => fixo(i.tipo) || i.n > 0).map((i) => (
          <li key={i.tipo} className="text-[14px]">
            <Voto voto={i.tipo} palavra={palavra(i.tipo)} />
            <span className="num ml-1 font-semibold">{inteiro(i.n)}</span>
          </li>
        ))}
      </ul>
      <div role="img" aria-label={`${rotulo}: ${frase}`} className="flex h-6 w-full gap-[2px] bg-gelo">
        {total === 0 ? null : itens.filter((i) => i.n > 0).map((i) => {
          const c = COR_VOTO[i.tipo]
          const pct = (i.n / total) * 100
          return (
            <div
              key={i.tipo}
              className="num flex items-center justify-center overflow-hidden text-[12px] font-semibold leading-none"
              style={{ width: `${pct}%`, background: c.fundo, color: c.sobre, boxShadow: c.borda ? `inset 0 0 0 1.5px ${c.borda}` : undefined }}
            >
              {pct >= 8 ? inteiro(i.n) : ''}
            </div>
          )
        })}
      </div>
    </div>
  )
}
