export type TipoVoto = 'sim' | 'nao' | 'abstencao' | 'secreto' | 'presente' | 'nao_votou'

/** Preenchimento de cada voto (DESIGN.md seção 2). Só para voto registrado. */
export const COR_VOTO: Record<TipoVoto, { fundo: string; borda?: string; texto: string; sobre: string }> = {
  sim: { fundo: 'var(--voto-sim)', texto: 'var(--voto-sim)', sobre: '#fff' },
  nao: { fundo: 'var(--voto-nao)', texto: 'var(--voto-nao-texto)', sobre: 'var(--tinta)' },
  abstencao: { fundo: 'var(--voto-abstencao)', texto: 'var(--tinta)', sobre: '#fff' },
  secreto: { fundo: 'var(--contorno)', texto: 'var(--tinta-2)', sobre: 'var(--tinta)' },
  presente: { fundo: 'var(--gelo)', borda: 'var(--contorno)', texto: 'var(--tinta-2)', sobre: 'var(--tinta-2)' },
  nao_votou: { fundo: '#fff', borda: 'var(--contorno)', texto: 'var(--tinta-2)', sobre: 'var(--tinta-2)' },
}

export const PALAVRA_VOTO: Record<TipoVoto, string> = {
  sim: 'Sim',
  nao: 'Não',
  abstencao: 'Abstenção',
  secreto: 'Voto secreto',
  presente: 'Presente, não votou',
  nao_votou: 'Não votou',
}

const semAcentoMin = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()

/** Converte o texto da fonte ("Sim", "Não", "Abstenção", "Obstrução", "P-NRV", "Ausente"...) em um tipo. */
export function tipoDoVoto(texto?: string | null): TipoVoto {
  const t = semAcentoMin(texto ?? '')
  if (t === 'sim') return 'sim'
  if (t === 'nao') return 'nao'
  if (t.startsWith('abst')) return 'abstencao'
  if (t === 'votou') return 'secreto'
  if (t.startsWith('p-') || t.startsWith('presidente') || t.startsWith('obstr')) return 'presente'
  return 'nao_votou'
}

/** Palavra para a situação que a fonte registra. A licença sai sem o motivo, que pode ser de saúde. */
export function palavraDoVoto(texto?: string | null): string {
  const t = semAcentoMin(texto ?? '')
  if (!t || t === 'na') return 'Sem registro'
  if (t.startsWith('presidente')) return 'Presidiu a sessão'
  if (t.startsWith('obstr') || t === 'p-od') return 'Obstrução'
  if (t === 'ls' || t === 'lp' || t === 'lap') return 'Licença'
  if (t === 'mis' || t === 'rep') return 'Missão oficial'
  if (t === 'ap') return 'Atividade parlamentar'
  if (t === 'ncom') return 'Não compareceu'
  return PALAVRA_VOTO[tipoDoVoto(texto)]
}

/** Quadrado de 11 px na cor do voto e a palavra em tinta. */
export function Voto({ voto, palavra, className = '' }: { voto: TipoVoto | string | null | undefined; palavra?: string; className?: string }) {
  const tipo: TipoVoto = voto != null && voto in COR_VOTO ? (voto as TipoVoto) : tipoDoVoto(voto)
  const c = COR_VOTO[tipo]
  return (
    <span className={`inline-flex items-center gap-2 text-[14px] text-tinta ${className}`}>
      <span
        aria-hidden="true"
        className="inline-block h-[11px] w-[11px] shrink-0"
        style={{ background: c.fundo, border: c.borda ? `1.5px solid ${c.borda}` : undefined }}
      />
      {palavra ?? PALAVRA_VOTO[tipo]}
    </span>
  )
}
