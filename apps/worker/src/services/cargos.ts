/**
 * Contagem de lideranças e cargos para o ajuste estrutural da Fiscalização.
 * Função pura: recebe os JSONs do Senado já lidos e devolve o peso e os títulos.
 * Ativo vale 1,0 e encerrado dentro da janela vale 0,4.
 *
 * O registro de cargos muitas vezes não traz `DataFim` mesmo com a função
 * acabada. A partir da 58ª Legislatura (`encerraPeloRegistro`), duas regras tiram
 * do "em andamento" o que o próprio Senado mostra que acabou:
 *  (a) cargo sem fim cujo colegiado só tem participações encerradas em
 *      `comissoes.json`, a última depois do início do cargo: o fim passa a ser a
 *      maior data de fim dessas participações;
 *  (b) senador fora de exercício no corte: o que ainda estiver ativo vira encerrado.
 */

export interface ParametrosCargos {
  /** Primeiro dia da janela medida (AAAA-MM-DD). */
  inicioJanela: string
  /** Fim do período, ou da legislatura quando não há período. */
  corteCargos: string
  /** O menor entre o corte e o dia de hoje. */
  hoje: string
  /** Hoje já passou do corte: quem ocupava o cargo no último dia ainda o ocupava. */
  janelaFechada: boolean
  /** A medição é de um período (e não da legislatura corrente inteira). */
  temPeriodo: boolean
  /** Liga as regras (a) e (b). Desligado até a 57ª: função sem data de fim segue em andamento. */
  encerraPeloRegistro: boolean
  /** Fim do exercício do senador, quando saiu. Vazio liga só a regra (a). */
  fimExercicio?: string
}

export interface ContagemCargos {
  cargosLideranca: number
  cargosTitulos: string[]
}

type Situacao = 'ativo' | 'passado' | 'fora'

function extrairLista(obj: unknown, caminho: string[]): Record<string, unknown>[] {
  let cur: unknown = obj
  for (const chave of caminho) {
    if (cur && typeof cur === 'object') cur = (cur as Record<string, unknown>)[chave]
    else return []
  }
  if (!cur) return []
  return (Array.isArray(cur) ? cur : [cur]) as Record<string, unknown>[]
}

function sub(obj: unknown, chave: string): Record<string, unknown> | undefined {
  const v = obj && typeof obj === 'object' ? (obj as Record<string, unknown>)[chave] : undefined
  return v && typeof v === 'object' ? (v as Record<string, unknown>) : undefined
}

/** Código do colegiado -> fins das participações do senador ('' = aberta). */
function participacoesPorColegiado(comissoes: unknown): Map<string, string[]> {
  const parl = sub(sub(comissoes, 'MembroComissaoParlamentar'), 'Parlamentar')
  const mapa = new Map<string, string[]>()
  for (const it of extrairLista(parl, ['MembroComissoes', 'Comissao'])) {
    const codigo = String(sub(it, 'IdentificacaoComissao')?.CodigoComissao ?? '')
    const fim = String(it?.DataFim ?? '')
    const lista = mapa.get(codigo) ?? []
    lista.push(fim)
    mapa.set(codigo, lista)
  }
  return mapa
}

export function contarCargos(
  liderancas: unknown,
  cargos: unknown,
  comissoes: unknown,
  p: ParametrosCargos,
): ContagemCargos {
  const { inicioJanela, corteCargos, hoje, janelaFechada, temPeriodo } = p
  const fimExercicio = (p.fimExercicio ?? '').slice(0, 10)
  const aberto = (f: string) => !f || (janelaFechada ? f >= hoje : f > hoje)

  function classificarPeriodo(inicio: string, fim: string): Situacao {
    // Começou depois do corte (Mesa e comissões da legislatura seguinte): não é desta.
    // Sem `periodo` o corte é o fim da legislatura, não "hoje", para o semanal não mudar.
    if (inicio && inicio.slice(0, 10) > (temPeriodo ? hoje : corteCargos)) return 'fora'
    if (!inicio || inicio < inicioJanela) {
      // Pode ainda estar ativo embora tenha começado antes — vale como ativo
      if (aberto(fim)) return 'ativo'
      // Terminável antes ou durante a leg
      if (fim >= inicioJanela) return 'passado'
      return 'fora'
    }
    // Iniciado na legislatura
    if (aberto(fim)) return 'ativo'
    return 'passado'
  }

  // Regra (b): saiu do exercício antes do corte.
  const foraDeExercicio = p.encerraPeloRegistro && !!fimExercicio && !aberto(fimExercicio)
  const aplicarB = (s: Situacao): Situacao => (s === 'ativo' && foraDeExercicio ? 'passado' : s)

  const titulos: string[] = []
  let peso = 0

  if (liderancas) {
    const lid = sub(liderancas, 'LiderancaParlamentar')
    const parl = sub(lid, 'Parlamentar')
    const itens = extrairLista(parl ?? lid ?? liderancas, ['Liderancas', 'Lideranca'])
    const vistos = new Set<string>()
    for (const it of itens) {
      const dataIni = String(it?.DataInicio ?? it?.DataDesignacao ?? '')
      const dataFim = String(it?.DataFim ?? it?.DataTermino ?? '')
      const situacao = classificarPeriodo(dataIni, dataFim)
      if (situacao === 'fora') continue
      const final = aplicarB(situacao)
      const desc = String(it?.DescricaoTipoLideranca ?? it?.DescricaoCargo ?? 'Liderança')
      const partidoSigla = String(sub(it, 'Partido')?.SiglaPartido ?? '')
      const bloco = sub(it, 'Bloco')
      const blocoNome = String(bloco?.ApelidoBloco ?? bloco?.NomeBloco ?? '')
      const entidade = partidoSigla || blocoNome
      const sufixo = final === 'ativo' ? '' : ' (encerrado)'
      const titulo = entidade ? `${desc} — ${entidade}${sufixo}` : `${desc}${sufixo}`
      if (vistos.has(titulo)) continue
      vistos.add(titulo)
      titulos.push(titulo)
      peso += final === 'ativo' ? 1.0 : 0.4
    }
  }

  if (cargos) {
    const car = sub(cargos, 'CargoParlamentar')
    const parl = sub(car, 'Parlamentar')
    const itens = extrairLista(parl ?? car ?? cargos, ['Cargos', 'Cargo'])
    const participacoes = participacoesPorColegiado(comissoes)
    for (const it of itens) {
      const desc = String(it?.DescricaoCargo ?? '')
      const dl = desc.toLowerCase()
      // Só contar cargos com poder estrutural (presidência, vice, mesa, secretaria)
      const relevante =
        dl.includes('presidente') || dl.includes('mesa') || dl.includes('vice') || dl.includes('secret')
      if (!relevante) continue
      const dataIni = String(it?.DataInicio ?? '')
      const dataFim = String(it?.DataFim ?? '')
      let situacao = classificarPeriodo(dataIni, dataFim)
      if (situacao === 'fora') continue
      // Regra (a): colegiado em que o senador já não participa.
      if (p.encerraPeloRegistro && situacao === 'ativo' && !dataFim) {
        const codigo = String(sub(it, 'IdentificacaoComissao')?.CodigoComissao ?? '')
        const fins = participacoes.get(codigo) ?? []
        const fimParticipacao = fins.reduce((a, b) => (b > a ? b : a), '')
        // Participação que acabou antes de o cargo começar é de outra passagem pelo
        // colegiado: não diz nada sobre este cargo.
        if (fins.length > 0 && fins.every((f) => f) && fimParticipacao > dataIni) {
          const reclassificado = classificarPeriodo(dataIni, fimParticipacao)
          if (reclassificado === 'fora') continue
          situacao = reclassificado
        }
      }
      situacao = aplicarB(situacao)
      const orgao = String(sub(it, 'IdentificacaoComissao')?.NomeComissao ?? it?.NomeOrgao ?? '')
      const titulo = orgao ? `${desc} — ${orgao}` : desc
      // Cargo que começou antes da legislatura e não traz data de fim: o registro
      // não diz se segue valendo, então a tela não o chama de "hoje".
      const semFim = situacao === 'ativo' && !dataFim && (!dataIni || dataIni < inicioJanela)
      const sufixo = situacao !== 'ativo' ? ' (encerrado)' : semFim ? ' (sem data de fim)' : ''
      titulos.push(titulo + sufixo)
      peso += situacao === 'ativo' ? 1.0 : 0.4
    }
  }

  return { cargosLideranca: Math.round(peso * 10) / 10, cargosTitulos: titulos }
}
