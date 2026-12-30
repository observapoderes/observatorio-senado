/**
 * Passo a passo da contribuição em bitcoin por instituição. O texto é o mesmo nos dois observatórios.
 * Cada linha saiu da página da própria instituição, consultada em CONSULTADO_EM. Ao mudar uma, confira a fonte de novo e troque a data.
 */
export const CONSULTADO_EM = '30/12/2026'

export interface Instituicao {
  id: string
  nome: string
  /** Do bitcoin já comprado até a confirmação do envio, com os nomes que o aplicativo usa. */
  passos: string[]
  /** O que a instituição cobra de taxa e o que pergunta antes de enviar. */
  taxa: string
  pergunta: string
  /** A instituição exige CPF ou CNPJ de quem recebe, que o projeto não informa. */
  exigeDocumento?: boolean
  fontes: { rotulo: string; href: string }[]
}

export const PERMITEM: Instituicao[] = [
  {
    id: 'binance',
    nome: 'Binance',
    passos: [
      'Compre bitcoin (BTC) com reais no aplicativo.',
      'Abra Carteiras, depois Spot, e toque em Sacar.',
      'Escolha BTC e cole o endereço copiado desta página.',
      'Escolha a rede Bitcoin. Não use BEP20, BSC nem outra rede.',
      'Digite o valor, confira endereço, rede e taxa e confirme com a verificação de segurança.',
    ],
    taxa: 'Mostrada na tela antes da confirmação.',
    pergunta: 'Pode perguntar o destino e a finalidade do envio, conforme o caso.',
    fontes: [{ rotulo: 'Como sacar cripto, na ajuda da Binance (em inglês)', href: 'https://www.binance.com/en/support/faq/how-to-withdraw-crypto-from-binance-115003670492' }],
  },
  {
    id: 'mercado-pago',
    nome: 'Mercado Pago',
    passos: [
      'Compre bitcoin em Criptomoedas, no aplicativo.',
      'Ainda em Criptomoedas, toque em Transferir e escolha Bitcoin.',
      'Escolha “Outras contas e carteiras digitais”.',
      'Cole o endereço copiado desta página e digite o valor.',
      'Confira os dados, toque em Transferir e confirme a identidade com o reconhecimento facial.',
    ],
    taxa: 'O custo da rede sai do valor enviado.',
    pergunta: 'A página de ajuda não cita dados de quem recebe. Se o aplicativo pedir, veja a orientação acima.',
    fontes: [{ rotulo: 'Como transferir cripto para fora, na ajuda do Mercado Pago', href: 'https://www.mercadopago.com.br/ajuda/transferir-cripto-fora-mercado-pago_29772' }],
  },
  {
    id: 'mercado-bitcoin',
    nome: 'Mercado Bitcoin',
    passos: [
      'Compre bitcoin (BTC) na plataforma.',
      'Em Ativos, abra Criptomoedas, escolha Bitcoin e toque em Enviar.',
      'Em “Endereço de destino”, cole o endereço copiado desta página e digite o valor.',
      'Preencha o formulário sobre o envio, confira o resumo e toque em “Confirmar transferência”.',
      'Abra o e-mail que a plataforma manda e confirme o pedido.',
    ],
    taxa: 'A taxa da rede aparece antes da confirmação.',
    pergunta: 'Pede um formulário em todo envio para fora da plataforma.',
    fontes: [
      { rotulo: 'Transferindo seus criptoativos', href: 'https://www.mercadobitcoin.com.br/economia-digital/criptomoedas/transferindo-seus-criptoativos-para-um-lugar-seguro/' },
      { rotulo: 'O que muda com a Resolução 521', href: 'https://www.mercadobitcoin.com.br/blog/seguranca/resolucao-521/' },
    ],
  },
  {
    id: 'foxbit',
    nome: 'Foxbit',
    passos: [
      'Compre bitcoin (BTC) na plataforma. O envio para fora depende do nível de verificação da conta.',
      'Escolha Bitcoin e toque em Sacar.',
      'Digite a quantidade e cole o endereço copiado desta página.',
      'Responda às perguntas sobre o destino. O pedido é cancelado se elas ficarem 24 horas sem resposta.',
      'Confirme pelo link do e-mail e pela verificação de identidade.',
    ],
    taxa: 'Varia com a rede e aparece antes da confirmação.',
    pergunta: 'Pode pedir dados de quem recebe, dono da carteira, país e finalidade.',
    fontes: [
      { rotulo: 'Como sacar criptomoedas', href: 'https://faq.foxbit.com.br/hc/pt-br/articles/29539403731725-Como-sacar-criptomoedas-na-Foxbit' },
      { rotulo: 'Verificação de origem e destino', href: 'https://faq.foxbit.com.br/hc/pt-br/articles/49858279773069' },
    ],
  },
  {
    id: 'mynt',
    nome: 'Mynt, do BTG Pactual',
    passos: [
      'Compre bitcoin (BTC) no aplicativo da Mynt.',
      'Na carteira, toque em Sacar.',
      'Cadastre o endereço copiado desta página, com a rede Bitcoin. A Mynt registra o endereço antes de liberar o envio.',
      'Informe que a carteira é de terceiro, com o destinatário e a finalidade.',
      'Digite o valor, confira tudo e confirme.',
    ],
    taxa: 'Confira na tela antes de confirmar.',
    pergunta: 'Pede o destinatário e a finalidade quando a carteira é de outra pessoa.',
    fontes: [{ rotulo: 'Perguntas frequentes da Mynt', href: 'https://www.mynt.com.br/faq/' }],
  },
  {
    id: 'nubank',
    nome: 'Nubank',
    passos: [
      'Compre bitcoin na área de cripto do aplicativo, a partir de R$ 1.',
      'Abra o bitcoin, escolha enviar para outra carteira e cole o endereço copiado desta página.',
      'Responda ao questionário. A contribuição é um envio “Para terceiro”.',
      'Se o aplicativo exigir CPF ou CNPJ de quem recebe, pare aqui: o envio não pode ser concluído por este caminho.',
    ],
    taxa: 'A taxa da rede varia e aparece na tela.',
    pergunta: 'Pede nome e CPF ou CNPJ de quem recebe no Brasil. No exterior, nome, tipo, motivo e país.',
    exigeDocumento: true,
    fontes: [{ rotulo: 'Nubank Cripto', href: 'https://nubank.com.br/ultravioleta/investimentos/nubank-cripto' }],
  },
  {
    id: 'bipa',
    nome: 'Bipa',
    passos: [
      'Compre bitcoin no aplicativo.',
      'Abra Enviar/Receber, escolha Bitcoin, digite a quantia e toque em Enviar.',
      'Cole o endereço copiado desta página, ou leia o QR code, e escolha a velocidade.',
      'Em “Para quem vai esse saque?”, escolha a opção de carteira de outra pessoa.',
      'Se o aplicativo exigir CPF ou CNPJ de quem recebe, pare aqui: o envio não pode ser concluído por este caminho.',
    ],
    taxa: 'Depende da velocidade. A mais lenta, de até 48 horas, não tem taxa.',
    pergunta: 'Pede nome e CPF ou CNPJ de quem recebe no Brasil. No exterior, país, nome e finalidade.',
    exigeDocumento: true,
    fontes: [
      { rotulo: 'Como sacar ou transferir bitcoin', href: 'https://suporte.bipa.app/hc/pt-br/articles/4415371631003' },
      { rotulo: 'Por que a Bipa pergunta o destino', href: 'https://suporte.bipa.app/hc/pt-br/articles/49808987586203' },
    ],
  },
]

/** Só entra aqui a instituição cuja página própria diz que o envio para fora não existe. */
export const NAO_PERMITEM: { nome: string; fonte: { rotulo: string; href: string } }[] = [
  { nome: 'Banco do Brasil', fonte: { rotulo: 'BB Cripto', href: 'https://www.bb.com.br/site/investimentos/bb-cripto/' } },
  { nome: 'Inter', fonte: { rotulo: 'Ajuda do Inter', href: 'https://ajuda.inter.co/investimentos/posso-transferir-minhas-criptomoedas-para-outra-carteira-wallet' } },
]

/** Não achamos página da instituição que confirme o envio para fora. */
export const SEM_CONFIRMACAO = ['Bradesco', 'C6 Bank', 'Caixa', 'Itaú', 'PagBank', 'PicPay', 'Santander']
