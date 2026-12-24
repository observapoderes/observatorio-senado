/**
 * Peças comuns dos e-mails e das páginas HTML da API: cores, fonte, escape,
 * moldura (cabeçalho com a assinatura, rodapé) e botão.
 *
 * Identidade em DESIGN.md. E-mail é HTML de tabelas com estilo embutido, sem
 * fonte remota: a Archivo só aparece onde já estiver instalada, e a reserva é
 * Arial. O texto funciona sem imagem (a assinatura tem `alt`). No modo escuro,
 * os clientes que aceitam `prefers-color-scheme` trocam as cores pelas de
 * `COR_ESCURO` e a assinatura pela versão branca.
 */

export const SITE = 'https://observasenado.org'
export const MARCA_URL = `${SITE}/marca/assinatura-horizontal.png`
export const MARCA_BRANCA_URL = `${SITE}/marca/assinatura-horizontal-branca.png`
export const CONTATO = 'contato@observasenado.org'

export const COR = {
  papel: '#FFFFFF',
  gelo: '#F1F4F8',
  azul: '#0047BB',
  azulEscuro: '#00338F',
  tinta: '#0B1220',
  tinta2: '#445062',
  tinta3: '#5F6B7C',
  linha: '#C9D1DC',
  brasil: '#D40058',
} as const

/** Modo escuro: fundo na tinta, texto claro, ligação no azul claro da escala do IDS. */
export const COR_ESCURO = {
  fundo: '#0B1220',
  painel: '#172033',
  texto: '#F1F4F8',
  texto2: '#C9D1DC',
  fio: '#445062',
  ligacao: '#8FB3F1',
} as const

export const FONTE = "Archivo,'Helvetica Neue',Arial,sans-serif"
export const FONTE_MONO = "ui-monospace,Menlo,Consolas,monospace"

export const FRASE_INDEPENDENCIA = 'Iniciativa cidadã independente, sem vínculo com o Senado Federal, partidos ou governo.'

export function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
}

/** Estilo do texto corrido; as classes t1, t2 e lk são as que o modo escuro troca. */
export const ESTILO = {
  corpo: `font-family:${FONTE};font-size:16px;line-height:25px;color:${COR.tinta};`,
  apoio: `font-family:${FONTE};font-size:13px;line-height:18px;color:${COR.tinta2};`,
  ligacao: `color:${COR.azul};text-decoration:underline;`,
}

const CSS = `
:root{color-scheme:light dark;supported-color-schemes:light dark}
a{color:${COR.azul}}
@media (max-width:620px){
  .pad{padding-left:16px!important;padding-right:16px!important}
  .col{display:block!important;width:100%!important;border-right:0!important}
}
@media (prefers-color-scheme:dark){
  body,.fundo{background:${COR_ESCURO.fundo}!important}
  .painel{background:${COR_ESCURO.painel}!important}
  .t1{color:${COR_ESCURO.texto}!important}
  .t2{color:${COR_ESCURO.texto2}!important}
  .lk{color:${COR_ESCURO.ligacao}!important}
  .fio{border-color:${COR_ESCURO.fio}!important}
  .fio-forte{border-color:${COR_ESCURO.texto}!important}
  .botao{background:${COR_ESCURO.ligacao}!important;color:${COR.tinta}!important}
  .logo-claro{display:none!important;max-height:0!important;overflow:hidden!important}
  .logo-escuro{display:block!important;max-height:none!important}
}`

/** Botão de uma ação só; o rótulo diz o que acontece. Ligação, não formulário: funciona em qualquer cliente. */
export function botaoEmail(href: string, rotulo: string): string {
  return `<table role="presentation" cellspacing="0" cellpadding="0" border="0"><tr><td style="border-radius:2px;background:${COR.azul};" class="botao">
<a href="${esc(href)}" class="botao" style="display:inline-block;padding:12px 18px;font-family:${FONTE};font-size:16px;line-height:20px;font-weight:600;color:#FFFFFF;background:${COR.azul};text-decoration:none;border-radius:2px;">${esc(rotulo)}</a>
</td></tr></table>`
}

export interface MoldeEmail {
  /** Texto da aba e do alto do cliente de e-mail. */
  titulo: string
  /** Resumo que o cliente mostra ao lado do assunto; fica fora da vista no corpo. */
  preheader?: string
  /** HTML das linhas (`<tr>`) do miolo, já com `<td>` e preenchimento lateral de 24 px (classe `pad`). */
  linhas: string
  /** HTML extra no rodapé azul (por exemplo o link de cancelamento); já escapado. */
  rodapeExtra?: string
  /** Ligações do rodapé além do site; já escapado. */
  rodapeLinks?: string
  /** Texto de apoio do rodapé; padrão: a frase de independência. */
  rodapeTexto?: string
}

/** Moldura de 600 px: assinatura no alto sob fio de tinta, miolo branco, rodapé em azul. */
export function moldeEmail(m: MoldeEmail): string {
  const pre = m.preheader
    ? `<div style="display:none;font-size:1px;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;mso-hide:all;color:${COR.papel};">${esc(m.preheader)}</div>`
    : ''
  const logo = (cls: string, url: string, oculto: boolean) =>
    `<img class="${cls}" src="${url}" width="172" height="48" alt="Observatório do Senado" style="display:${oculto ? 'none' : 'block'};${oculto ? 'max-height:0;overflow:hidden;mso-hide:all;' : ''}border:0;width:172px;height:48px;font-family:${FONTE};font-size:18px;line-height:48px;font-weight:700;color:${COR.tinta};">`
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${esc(m.titulo)}</title>
<style>${CSS}</style>
</head>
<body class="fundo" style="margin:0;padding:0;background:${COR.papel};font-family:${FONTE};color:${COR.tinta};">
${pre}
<table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" class="fundo" style="background:${COR.papel};">
<tr><td align="center" style="padding:0;">
<table role="presentation" cellspacing="0" cellpadding="0" border="0" width="600" class="fundo" style="width:100%;max-width:600px;background:${COR.papel};">
<tr><td class="pad fio-forte" style="padding:20px 24px 16px;border-bottom:1px solid ${COR.tinta};">
<a href="${SITE}" style="text-decoration:none;display:block;">${logo('logo-claro', MARCA_URL, false)}${logo('logo-escuro', MARCA_BRANCA_URL, true)}</a>
</td></tr>
${m.linhas}
<tr><td class="pad" style="padding:24px;background:${COR.azul};font-family:${FONTE};color:#FFFFFF;">
<p style="margin:0 0 8px;font-family:${FONTE};font-size:16px;line-height:22px;font-weight:700;color:#FFFFFF;">Observatório do Senado</p>
<p style="margin:0 0 12px;font-family:${FONTE};font-size:13px;line-height:18px;color:#FFFFFF;">${m.rodapeTexto ?? esc(FRASE_INDEPENDENCIA)}</p>
<p style="margin:0;font-family:${FONTE};font-size:13px;line-height:20px;color:#FFFFFF;"><a href="${SITE}" style="color:#FFFFFF;text-decoration:underline;">observasenado.org</a>${m.rodapeLinks ? ` · ${m.rodapeLinks}` : ''}${m.rodapeExtra ? ` · ${m.rodapeExtra}` : ''}</p>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`
}

/** Ligação branca e sublinhada, para uso dentro do rodapé azul. */
export function ligacaoRodape(href: string, rotulo: string): string {
  return `<a href="${esc(href)}" style="color:#FFFFFF;text-decoration:underline;">${esc(rotulo)}</a>`
}
