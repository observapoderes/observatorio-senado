// Gerado por scripts/gerar-marca.mjs, com os arquivos de public/marca que a página /marca/ oferece.
// Não edite à mão: rode `node scripts/gerar-marca.mjs --kit` em apps/web.
// O desenho é a marca do Observatório do Senado e não entra na licença MIT do código: o uso segue https://observasenado.org/marca/

export type VersaoDaMarca = 'cor' | 'preta' | 'branca'

export interface ArquivoDaMarca {
  href: string
  bytes: number
}

export interface PngDaMarca extends ArquivoDaMarca {
  largura: number
  altura: number
}

export interface DesenhoDaMarca {
  id: string
  /** Quadro do SVG: dá a proporção do desenho. */
  largura: number
  altura: number
  versoes: readonly { versao: VersaoDaMarca; svg: ArquivoDaMarca; png: PngDaMarca | null }[]
}

/** O pacote com todos os arquivos e o LEIA-ME. A versão muda quando um desenho ou o texto muda. */
export const KIT = {
  "href": "/marca/observatorio-senado-marca.zip",
  "versao": "marca-d38481e2c79c",
  "bytes": 1637956,
  "sha256": "850db1a8372a8c52343dfc8be784b2f9af3574b7d9369b4f35ad6c27744384ce",
  "arquivos": 25
} as const

/** Os cinco desenhos, cada um nas três versões de cor. Os dois símbolos de tamanho pequeno só existem em SVG. */
export const DESENHOS: readonly DesenhoDaMarca[] = [
  {
    "id": "assinatura-horizontal",
    "largura": 858.44,
    "altura": 240,
    "versoes": [
      {
        "versao": "cor",
        "svg": {
          "href": "/marca/assinatura-horizontal.svg",
          "bytes": 12775
        },
        "png": {
          "href": "/marca/png/assinatura-horizontal.png",
          "bytes": 169505,
          "largura": 2576,
          "altura": 720
        }
      },
      {
        "versao": "preta",
        "svg": {
          "href": "/marca/assinatura-horizontal-preta.svg",
          "bytes": 12775
        },
        "png": {
          "href": "/marca/png/assinatura-horizontal-preta.png",
          "bytes": 172860,
          "largura": 2576,
          "altura": 720
        }
      },
      {
        "versao": "branca",
        "svg": {
          "href": "/marca/assinatura-horizontal-branca.svg",
          "bytes": 12775
        },
        "png": {
          "href": "/marca/png/assinatura-horizontal-branca.png",
          "bytes": 128719,
          "largura": 2576,
          "altura": 720
        }
      }
    ]
  },
  {
    "id": "assinatura-empilhada",
    "largura": 240,
    "altura": 338,
    "versoes": [
      {
        "versao": "cor",
        "svg": {
          "href": "/marca/assinatura-empilhada.svg",
          "bytes": 17600
        },
        "png": {
          "href": "/marca/png/assinatura-empilhada.png",
          "bytes": 227720,
          "largura": 1200,
          "altura": 1690
        }
      },
      {
        "versao": "preta",
        "svg": {
          "href": "/marca/assinatura-empilhada-preta.svg",
          "bytes": 17600
        },
        "png": {
          "href": "/marca/png/assinatura-empilhada-preta.png",
          "bytes": 242234,
          "largura": 1200,
          "altura": 1690
        }
      },
      {
        "versao": "branca",
        "svg": {
          "href": "/marca/assinatura-empilhada-branca.svg",
          "bytes": 17600
        },
        "png": {
          "href": "/marca/png/assinatura-empilhada-branca.png",
          "bytes": 181826,
          "largura": 1200,
          "altura": 1690
        }
      }
    ]
  },
  {
    "id": "simbolo",
    "largura": 240,
    "altura": 240,
    "versoes": [
      {
        "versao": "cor",
        "svg": {
          "href": "/marca/simbolo.svg",
          "bytes": 7457
        },
        "png": {
          "href": "/marca/png/simbolo.png",
          "bytes": 169809,
          "largura": 1200,
          "altura": 1200
        }
      },
      {
        "versao": "preta",
        "svg": {
          "href": "/marca/simbolo-preta.svg",
          "bytes": 7457
        },
        "png": {
          "href": "/marca/png/simbolo-preta.png",
          "bytes": 184292,
          "largura": 1200,
          "altura": 1200
        }
      },
      {
        "versao": "branca",
        "svg": {
          "href": "/marca/simbolo-branca.svg",
          "bytes": 7457
        },
        "png": {
          "href": "/marca/png/simbolo-branca.png",
          "bytes": 138971,
          "largura": 1200,
          "altura": 1200
        }
      }
    ]
  },
  {
    "id": "simbolo-medio",
    "largura": 240,
    "altura": 240,
    "versoes": [
      {
        "versao": "cor",
        "svg": {
          "href": "/marca/simbolo-medio.svg",
          "bytes": 2633
        },
        "png": null
      },
      {
        "versao": "preta",
        "svg": {
          "href": "/marca/simbolo-medio-preta.svg",
          "bytes": 2633
        },
        "png": null
      },
      {
        "versao": "branca",
        "svg": {
          "href": "/marca/simbolo-medio-branca.svg",
          "bytes": 2633
        },
        "png": null
      }
    ]
  },
  {
    "id": "simbolo-pequeno",
    "largura": 240,
    "altura": 240,
    "versoes": [
      {
        "versao": "cor",
        "svg": {
          "href": "/marca/simbolo-pequeno.svg",
          "bytes": 583
        },
        "png": null
      },
      {
        "versao": "preta",
        "svg": {
          "href": "/marca/simbolo-pequeno-preta.svg",
          "bytes": 583
        },
        "png": null
      },
      {
        "versao": "branca",
        "svg": {
          "href": "/marca/simbolo-pequeno-branca.svg",
          "bytes": 583
        },
        "png": null
      }
    ]
  }
]

/** As cores dos arquivos, com o papel de cada uma no desenho. */
export const CORES: readonly { id: string; nome: string; hex: string; rgb: readonly number[]; papel: string }[] = [
  {
    "id": "azul",
    "nome": "Azul",
    "hex": "#0047BB",
    "rgb": [
      0,
      71,
      187
    ],
    "papel": "símbolo"
  },
  {
    "id": "brasil",
    "nome": "Brasil",
    "hex": "#D40058",
    "rgb": [
      212,
      0,
      88
    ],
    "papel": "raio do Distrito Federal, só na versão em cores"
  },
  {
    "id": "tinta",
    "nome": "Tinta",
    "hex": "#0B1220",
    "rgb": [
      11,
      18,
      32
    ],
    "papel": "nome e versão preta"
  },
  {
    "id": "branco",
    "nome": "Branco",
    "hex": "#FFFFFF",
    "rgb": [
      255,
      255,
      255
    ],
    "papel": "fundo e versão branca"
  }
]
