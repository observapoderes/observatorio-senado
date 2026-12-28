/**
 * Legislaturas do Senado: datas, fases e régua de cada uma.
 *
 * Módulo puro, sem rede nem banco. Uma legislatura vai de 1º de fevereiro de
 * `2023 + 4 * (N - 57)` a 31 de janeiro quatro anos depois. A data de "hoje" é
 * sempre a de Brasília (America/Sao_Paulo), e fora de produção pode ser
 * simulada por `RELOGIO_SIMULADO` para ensaiar a virada.
 */
import type { Env } from '../types'

// Regras que o dono pode querer mudar: todas aqui, com nome.
/** Meses de legislatura sem nota nem posição (só registros). */
export const MESES_SEM_NOTA = 6
/** Meses de exercício que a régua exige a partir do 12º mês da legislatura. */
export const MESES_REGUA_NOTA = 12
/** Meses de exercício para concorrer ao prêmio e, depois do 24º mês, para ter posição. */
export const MESES_PREMIO = 24
/** Dias depois do fim da legislatura em que o ranking final pode ser congelado. */
export const DIAS_FECHAMENTO_MINIMO = 15
/** Dia em que o ranking final é congelado de qualquer jeito, com aviso. */
export const DIAS_FECHAMENTO_LIMITE = 30

/**
 * Até esta legislatura o CEAP do primeiro ano soma o ano civil inteiro, janeiro
 * incluso, como o ranking publicado sempre somou. Das seguintes em diante, só
 * fevereiro a dezembro (janeiro ainda é da legislatura anterior).
 */
export const ULTIMA_LEGISLATURA_COM_PRIMEIRO_ANO_INTEIRO = 57

/**
 * O ranking final de uma legislatura encerrada mede a janela exata, de 1º de
 * fevereiro do primeiro ano a 31 de janeiro do último: o CEAP de janeiro do
 * primeiro ano sai (era da legislatura anterior) e o de janeiro do último entra.
 * Só o fechamento usa; o ranking semanal segue com `ULTIMA_LEGISLATURA_COM_PRIMEIRO_ANO_INTEIRO`.
 * Com `false` o fechamento mede como o semanal (janeiro de 2023 dentro, janeiro de
 * 2027 fora), o que dá um ranking final comparável ao publicado até ali.
 */
export const JANELA_EXATA_NO_FECHAMENTO = true

/**
 * Até esta legislatura, função sem data de fim no registro do Senado conta como em
 * andamento (peso 1,0 no ajuste da Fiscalização). Das seguintes em diante, as
 * participações do senador no colegiado e o fim do exercício dele também encerram a
 * função (ver `services/cargos.ts`). A 57ª termina com a regra com que foi publicada
 * e premiada, inclusive no ranking final e nas edições anuais.
 */
export const ULTIMA_LEGISLATURA_COM_FUNCAO_SEM_FIM_ATIVA = 57

/** Nos primeiros dias da legislatura a lista do Senado ainda se completa: a coleta de abertura se repete todo dia. */
export const DIAS_COLETA_DIARIA_ABERTURA = 14

/** Snapshot da legislatura corrente mais novo que isto dispensa a coleta de abertura (o semanal acabou de rodar). */
export const HORAS_SNAPSHOT_RECENTE = 6

const PRIMEIRA = 57
const ANO_PRIMEIRA = 2023
const ANOS_POR_LEGISLATURA = 4

export interface Legislatura {
  numero: number
  /** AAAA-MM-DD, inclusive. */
  inicio: string
  /** AAAA-MM-DD, inclusive. */
  fim: string
  /** Todos os anos civis que a legislatura toca (cinco: o primeiro e o último são parciais). */
  anos: number[]
  rotulo: string
}

export type FaseLegislatura = 'registros' | 'parcial' | 'plena'

export interface ReguaVigente {
  fase: FaseLegislatura
  publicaNota: boolean
  /** Meses de exercício da população de referência (z-score e shrinkage). Nulo sem nota. */
  mesesMinReferencia: number | null
  /** Meses de exercício para ter posição. Nulo sem nota. */
  mesesMinPosicao: number | null
}

export function legislatura(n: number): Legislatura {
  const ano = ANO_PRIMEIRA + ANOS_POR_LEGISLATURA * (n - PRIMEIRA)
  return {
    numero: n,
    inicio: `${ano}-02-01`,
    fim: `${ano + ANOS_POR_LEGISLATURA}-01-31`,
    anos: Array.from({ length: ANOS_POR_LEGISLATURA + 1 }, (_, i) => ano + i),
    rotulo: `${n}ª Legislatura`,
  }
}

/**
 * Confere `RELOGIO_SIMULADO` fora de produção: precisa ser data e hora ISO com
 * fuso (`2027-02-08T09:00:00-03:00` ou `...Z`). Valor inválido não pode cair
 * calado no relógio real, senão o ensaio da virada dá falso positivo.
 */
export function validarRelogio(env: Pick<Env, 'ENVIRONMENT' | 'RELOGIO_SIMULADO'>): void {
  const v = env.RELOGIO_SIMULADO
  if (env.ENVIRONMENT === 'production' || !v) return
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/.test(v) || Number.isNaN(new Date(v).getTime())) {
    throw new Error(`RELOGIO_SIMULADO inválido: "${v}" (use data e hora ISO com fuso, ex.: 2027-02-08T09:00:00-03:00)`)
  }
}

/** Instante atual. Só `RELOGIO_SIMULADO` válido e fora de produção o substitui. */
export function agora(env: Pick<Env, 'ENVIRONMENT' | 'RELOGIO_SIMULADO'>): Date {
  if (env.ENVIRONMENT !== 'production' && env.RELOGIO_SIMULADO) {
    const t = new Date(env.RELOGIO_SIMULADO)
    if (!Number.isNaN(t.getTime())) return t
  }
  return new Date()
}

const FORMATO_BRASILIA = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
})

/** Dia do instante em Brasília, AAAA-MM-DD. */
export function diaBrasilia(instante: Date): string {
  return FORMATO_BRASILIA.format(instante)
}

/** Dia de hoje em Brasília, AAAA-MM-DD. */
export function hojeBrasilia(env: Pick<Env, 'ENVIRONMENT' | 'RELOGIO_SIMULADO'>): string {
  return diaBrasilia(agora(env))
}

/** Número da legislatura que contém o dia (AAAA-MM-DD). */
export function legislaturaEm(dia: string): number {
  const ano = Number(dia.slice(0, 4))
  const mes = Number(dia.slice(5, 7))
  const anoInicio = mes >= 2 ? ano : ano - 1
  return PRIMEIRA + Math.floor((anoInicio - ANO_PRIMEIRA) / ANOS_POR_LEGISLATURA)
}

export function legislaturaCorrente(env: Pick<Env, 'ENVIRONMENT' | 'RELOGIO_SIMULADO'>): Legislatura {
  return legislatura(legislaturaEm(hojeBrasilia(env)))
}

/** Meses inteiros desde o início da legislatura (0 antes e no primeiro mês). */
export function mesesDecorridos(leg: Legislatura, dia: string): number {
  const meses = (Number(dia.slice(0, 4)) - Number(leg.inicio.slice(0, 4))) * 12
    + (Number(dia.slice(5, 7)) - Number(leg.inicio.slice(5, 7)))
  return Math.max(meses, 0)
}

/**
 * Régua da legislatura no dia. Antes de `MESES_SEM_NOTA` não há nota; até o
 * 12º mês a referência é de 6 meses; depois, de 12. A posição existe entre quem
 * cumpre a régua da nota e, a partir de `MESES_PREMIO`, entre quem tem 24 meses.
 * Legislatura encerrada vale como "plena, 24".
 */
export function reguaVigente(leg: Legislatura, dia: string): ReguaVigente {
  const m = mesesDecorridos(leg, dia)
  if (m < MESES_SEM_NOTA) {
    return { fase: 'registros', publicaNota: false, mesesMinReferencia: null, mesesMinPosicao: null }
  }
  if (m < MESES_REGUA_NOTA) {
    return { fase: 'parcial', publicaNota: true, mesesMinReferencia: MESES_SEM_NOTA, mesesMinPosicao: MESES_SEM_NOTA }
  }
  return {
    fase: 'plena', publicaNota: true,
    mesesMinReferencia: MESES_REGUA_NOTA,
    mesesMinPosicao: m < MESES_PREMIO ? MESES_REGUA_NOTA : MESES_PREMIO,
  }
}

/** Dia (AAAA-MM-DD) em que a nota passa a ser publicada. */
export function notaAPartirDe(leg: Legislatura): string {
  const ano = Number(leg.inicio.slice(0, 4)) + Math.floor((Number(leg.inicio.slice(5, 7)) - 1 + MESES_SEM_NOTA) / 12)
  const mes = ((Number(leg.inicio.slice(5, 7)) - 1 + MESES_SEM_NOTA) % 12) + 1
  return `${ano}-${String(mes).padStart(2, '0')}-${leg.inicio.slice(8, 10)}`
}

/**
 * Meses (1 a 12) do ano civil que pertencem à legislatura: fevereiro a dezembro
 * no primeiro ano, só janeiro no último. Nulo para ano fora dela.
 */
export function mesesDoAno(leg: Legislatura, ano: number): [number, number] | null {
  if (!leg.anos.includes(ano)) return null
  const primeiro = ano === leg.anos[0]
  const ultimo = ano === leg.anos[leg.anos.length - 1]
  return [primeiro ? Number(leg.inicio.slice(5, 7)) : 1, ultimo ? Number(leg.fim.slice(5, 7)) : 12]
}

/**
 * Data oficial do prêmio: o último dia de novembro. A apuração conta os registros até esse dia,
 * de cada ano nas edições anuais (`ano`) e do último ano inteiro da legislatura na edição dela.
 */
export function dataOficialDoPremio(leg: Legislatura, ano?: number): string {
  return `${ano ?? leg.anos[leg.anos.length - 2]}-11-30`
}

/** Janela de datas da legislatura inteira, no formato que a coleta usa. */
export function periodoDaLegislatura(leg: Legislatura): { inicio: string; fim: string } {
  return { inicio: leg.inicio, fim: leg.fim }
}

/**
 * Anos civis que a coleta soma (CEAP e pronunciamentos). Sem `janelaCompleta`,
 * o último ano (só janeiro) fica de fora, como o ranking semanal sempre fez; o
 * fechamento da legislatura pede a janela completa. Anos que ainda não começaram
 * não entram, e `periodo` recorta o resto.
 */
export function anosDaColeta(
  leg: Legislatura,
  hoje: string,
  opcoes: { periodo?: { inicio: string; fim: string }; janelaCompleta?: boolean } = {},
): number[] {
  const ultimo = leg.anos[leg.anos.length - 1]
  const anoHoje = Number(hoje.slice(0, 4))
  const de = opcoes.periodo ? Number(opcoes.periodo.inicio.slice(0, 4)) : -Infinity
  const ate = opcoes.periodo ? Number(opcoes.periodo.fim.slice(0, 4)) : Infinity
  return leg.anos.filter((a) => a <= anoHoje && a >= de && a <= ate && (opcoes.janelaCompleta || a !== ultimo))
}

/**
 * Meses do ano civil que a coleta de CEAP soma; ver `ULTIMA_LEGISLATURA_COM_PRIMEIRO_ANO_INTEIRO`.
 * Com `janelaCompleta` (fechamento) vale a janela exata da legislatura, se `JANELA_EXATA_NO_FECHAMENTO`.
 * Com `periodo`, o teto no ano em que ele termina é o mês do fim: um recorte até 30 de novembro não soma
 * dezembro. A cota é mensal, então o mês em que o período termina entra inteiro.
 */
export function mesesDaColeta(leg: Legislatura, ano: number, janelaCompleta = false, periodo?: { fim: string }): [number, number] | null {
  const doAno = mesesDoAno(leg, ano)
  const exata = janelaCompleta && JANELA_EXATA_NO_FECHAMENTO
  const meses: [number, number] | null =
    doAno && !exata && ano === leg.anos[0] && leg.numero <= ULTIMA_LEGISLATURA_COM_PRIMEIRO_ANO_INTEIRO ? [1, doAno[1]] : doAno
  if (!meses || !periodo || Number(periodo.fim.slice(0, 4)) !== ano) return meses
  const teto = Math.min(meses[1], Number(periodo.fim.slice(5, 7)))
  return teto < meses[0] ? null : [meses[0], teto]
}

/** Id da edição do prêmio: `leg58` ou `leg58-2027`. */
export function idEdicao(leg: Legislatura, ano?: number): string {
  return ano === undefined ? `leg${leg.numero}` : `leg${leg.numero}-${ano}`
}

/** Prefixo dos códigos de certificado (`OS-L58-XXXX-XXXX`). */
export function prefixoCertificado(leg: Legislatura): string {
  return `L${leg.numero}`
}

/** Ano da eleição do mandato cuja primeira legislatura é `primeiraLeg` (56 = 2018, 57 = 2022). */
export function eleitoEm(primeiraLeg: number): number {
  return legislatura(primeiraLeg).anos[0] - 1
}
