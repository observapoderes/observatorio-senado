/**
 * Fotos de fundo do site, da Agência Senado (Flickr), licença CC BY 2.0.
 * Os arquivos ficam em public/fotos/<nome>-<largura>.{avif,webp}. A licença exige
 * autor, título, endereço, licença e aviso de alteração: tudo sai daqui, tanto o
 * crédito sobre a foto quanto a lista da página de créditos.
 */
export const LICENCA_FOTOS = {
  nome: 'CC BY 2.0',
  url: 'https://creativecommons.org/licenses/by/2.0/deed.pt-br',
}

export interface Foto {
  titulo: string
  autor: string
  /** Data em que a foto foi feita, AAAA-MM-DD. */
  data: string
  origem: string
  /** O que a foto mostra, para a página de créditos. No fundo ela é decorativa. */
  descricao: string
  largura: number
  altura: number
  /** Ponto que não pode sair do quadro (object-position). */
  foco: string
  /** Opacidade do véu de tinta: a menor que dá 4,5:1 ao texto branco em 99,5% dos pontos. */
  veu: number
}

const flickr = (id: string) => `https://www.flickr.com/photos/agenciasenado/${id}/`

export const FOTOS = {
  'plenario-cadeiras': {
    titulo: 'Plenário do Senado',
    autor: 'Roque de Sá',
    data: '2019-12-09',
    origem: flickr('49194840302'),
    descricao: 'Fileiras de cadeiras azuis e bancadas de madeira do plenário, vazias.',
    largura: 1024,
    altura: 615,
    foco: '50% 70%',
    veu: 0.54,
  },
  'plenario-entrada': {
    titulo: 'Plenário do Senado',
    autor: 'Roque de Sá',
    data: '2022-07-13',
    origem: flickr('52214674939'),
    descricao: 'Plenário vazio visto da entrada, com a mesa ao fundo e os painéis de votação dos lados.',
    largura: 1024,
    altura: 706,
    foco: '50% 45%',
    veu: 0.54,
  },
  'plenario-teto': {
    titulo: 'Plenário do Senado',
    autor: 'Roque de Sá',
    data: '2022-07-13',
    origem: flickr('52214881410'),
    descricao: 'Cúpula do plenário vista de baixo, com as luzes em círculos.',
    largura: 983,
    altura: 614,
    foco: '50% 40%',
    veu: 0.58,
  },
  'salao-azul': {
    titulo: 'Imagens do Senado: Salão Azul',
    autor: 'Pedro França',
    data: '2023-07-12',
    origem: flickr('53041225049'),
    descricao: 'Salão Azul vazio, com o carpete azul e a parede de mármore curva.',
    largura: 1024,
    altura: 461,
    foco: '50% 80%',
    veu: 0.52,
  },
  'cadeira-azul': {
    titulo: 'Plenário do Senado',
    autor: 'Marcos Oliveira',
    data: '2017-10-17',
    origem: flickr('37761582561'),
    descricao: 'Uma cadeira azul vazia no plenário, vista de cima.',
    largura: 655,
    altura: 559,
    foco: '60% 50%',
    veu: 0.42,
  },
  'congresso-amanhecer': {
    titulo: 'Congresso Nacional',
    autor: 'Edilson Rodrigues',
    data: '2018-01-16',
    origem: flickr('24858405017'),
    descricao: 'Congresso Nacional ao amanhecer, refletido no espelho d’água.',
    largura: 1024,
    altura: 682,
    foco: '50% 45%',
    veu: 0.52,
  },
  'congresso-cupulas': {
    titulo: 'Congresso Nacional',
    autor: 'Pedro França',
    data: '2019-01-07',
    origem: flickr('45734985415'),
    descricao: 'Torres e cúpulas do Congresso ao amanhecer, com a cúpula do Senado à esquerda.',
    largura: 1024,
    altura: 683,
    foco: '60% 45%',
    veu: 0.52,
  },
} as const satisfies Record<string, Foto>

export type NomeFoto = keyof typeof FOTOS

export const fontes = (nome: NomeFoto, ext: 'avif' | 'webp') =>
  `/fotos/${nome}-640.${ext} 640w, /fotos/${nome}-1024.${ext} ${FOTOS[nome].largura}w`
