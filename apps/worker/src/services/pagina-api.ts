/**
 * Páginas HTML que a API devolve (confirmar, cancelar e vetar na newsletter).
 * Identidade em DESIGN.md: fundo branco, azul #0047BB, tinta #0B1220, Archivo
 * com reserva Arial, um só `<main>`, foco visível, rodapé em azul. A CSP da API
 * (`default-src 'none'`) bloqueia imagem, por isso o símbolo vai em linha.
 * O GET só mostra; quem age é o POST do botão.
 */

import { COR, FONTE, FRASE_INDEPENDENCIA, SITE, esc } from './email-base'

const SIMBOLO = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" aria-hidden="true" focusable="false" width="40" height="40"><path fill="#0047BB" d="M129.15 66.78L136.39 1.13A120 120 0 0 1 152.57 4.5L132.93 67.57A54 54 0 0 0 129.15 66.78ZM139.13 69.5L158.77 6.44A120 120 0 0 1 174.01 12.84L142.69 71A54 54 0 0 0 139.13 69.5ZM148.42 74.08L179.73 15.92A120 120 0 0 1 193.46 25.11L151.63 76.23A54 54 0 0 0 148.42 74.08ZM156.66 80.35L198.49 29.23A120 120 0 0 1 210.22 40.88L159.4 83.07A54 54 0 0 0 156.66 80.35ZM163.55 88.07L214.37 45.88A120 120 0 0 1 223.66 59.54L165.72 91.26A54 54 0 0 0 163.55 88.07ZM168.84 96.97L226.78 65.25A120 120 0 0 1 233.29 80.43L170.36 100.52A54 54 0 0 0 168.84 96.97ZM172.34 106.71L235.27 86.63A120 120 0 0 1 238.76 102.78L173.15 110.48A54 54 0 0 0 172.34 106.71ZM173.91 116.94L239.52 109.23A120 120 0 0 1 239.86 125.75L173.99 120.8A54 54 0 0 0 173.91 116.94ZM173.51 127.28L239.37 132.23A120 120 0 0 1 236.56 148.52L172.85 131.09A54 54 0 0 0 173.51 127.28ZM166.12 148.09L224.49 179A120 120 0 0 1 215.4 192.8L163.99 151.32A54 54 0 0 0 166.12 148.09ZM159.91 156.38L211.31 197.86A120 120 0 0 1 199.75 209.66L157.21 159.14A54 54 0 0 0 159.91 156.38ZM152.23 163.32L194.78 213.85A120 120 0 0 1 181.18 223.23L149.05 165.52A54 54 0 0 0 152.23 163.32ZM143.37 168.68L175.5 226.39A120 120 0 0 1 160.36 233.01L139.84 170.23A54 54 0 0 0 143.37 168.68ZM121.93 173.97L128.26 239.72A120 120 0 0 1 111.74 239.72L118.07 173.97A54 54 0 0 0 121.93 173.97ZM111.6 173.34L105.27 239.09A120 120 0 0 1 89.05 235.94L107.81 172.61A54 54 0 0 0 111.6 173.34ZM101.57 170.76L82.81 234.09A120 120 0 0 1 67.49 227.9L97.99 169.31A54 54 0 0 0 101.57 170.76ZM82.79 159.14L40.25 209.66A120 120 0 0 1 28.69 197.86L80.09 156.38A54 54 0 0 0 82.79 159.14ZM76.01 151.32L24.6 192.8A120 120 0 0 1 15.51 179L73.88 148.09A54 54 0 0 0 76.01 151.32ZM67.48 132.56L4.28 151.76A120 120 0 0 1 1.01 135.56L66.72 128.77A54 54 0 0 0 67.48 132.56ZM66.85 110.48L1.24 102.78A120 120 0 0 1 4.73 86.63L67.66 106.71A54 54 0 0 0 66.85 110.48ZM69.64 100.52L6.71 80.43A120 120 0 0 1 13.22 65.25L71.16 96.97A54 54 0 0 0 69.64 100.52ZM74.28 91.26L16.34 59.54A120 120 0 0 1 25.63 45.88L76.45 88.07A54 54 0 0 0 74.28 91.26ZM80.6 83.07L29.78 40.88A120 120 0 0 1 41.51 29.23L83.34 80.35A54 54 0 0 0 80.6 83.07ZM88.37 76.23L46.54 25.11A120 120 0 0 1 60.27 15.92L91.58 74.08A54 54 0 0 0 88.37 76.23ZM97.31 71L65.99 12.84A120 120 0 0 1 81.23 6.44L100.87 69.5A54 54 0 0 0 97.31 71ZM107.07 67.57L87.43 4.5A120 120 0 0 1 103.61 1.13L110.85 66.78A54 54 0 0 0 107.07 67.57Z"/><path fill="#D40058" d="M70.84 142.35L12.47 173.26A120 120 0 0 1 6.17 157.98L69.37 138.78A54 54 0 0 0 70.84 142.35Z"/></svg>`

const CSS = `
*{box-sizing:border-box}
html{color-scheme:light}
body{margin:0;background:${COR.papel};color:${COR.tinta};font-family:${FONTE};font-size:16px;line-height:25px;min-height:100vh;display:flex;flex-direction:column}
a{color:${COR.azul};text-decoration:underline;text-underline-offset:3px}
a:hover,a:active{color:${COR.azulEscuro}}
:focus-visible{outline:3px solid ${COR.azul};outline-offset:2px}
header{border-bottom:1px solid ${COR.tinta};padding:16px 24px}
.marca{display:inline-flex;align-items:center;gap:12px;color:${COR.tinta};font-weight:700;font-size:18px;text-decoration:none}
main{flex:1;width:100%;max-width:600px;padding:48px 24px 72px}
h1{margin:0 0 12px;font-size:32px;line-height:34px;font-weight:700;text-wrap:balance}
p{margin:0 0 16px;max-width:60ch}
.acoes{margin-top:24px;display:flex;flex-wrap:wrap;gap:16px;align-items:center}
button{min-height:44px;padding:0 18px;border:0;border-radius:2px;background:${COR.azul};color:#fff;font:600 16px ${FONTE};cursor:pointer}
button:hover{background:${COR.azulEscuro}}
button.veto{background:${COR.brasil}}
button.veto:hover{background:#A8003F}
button:focus-visible{outline-color:${COR.tinta}}
footer{background:${COR.azul};color:#fff;padding:24px;font-size:13px;line-height:18px}
footer p{margin:0 0 4px;max-width:none}
footer a{color:#fff}
footer :focus-visible{outline-color:#fff}
@media (max-width:640px){h1{font-size:28px;line-height:30px}main{padding:32px 16px 48px}header{padding:12px 16px}footer{padding:24px 16px}}`

/** Página de uma mensagem. `extraHtml` entra já pronto (formulário) depois do texto; o texto `body` não é escapado aqui. */
export function htmlMessage(title: string, body: string, extraHtml = ''): string {
  return `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><title>${title} · Observatório do Senado</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<style>${CSS}</style></head>
<body>
<header><a class="marca" href="${SITE}">${SIMBOLO}<span>Observatório do Senado</span></a></header>
<main>
<h1>${title}</h1>
<p>${body}</p>
${extraHtml}
<p class="acoes"><a href="${SITE}">Voltar para observasenado.org</a></p>
</main>
<footer><p><strong>Observatório do Senado</strong></p><p>${esc(FRASE_INDEPENDENCIA)}</p></footer>
</body></html>`
}

/** Página com um botão que envia um POST (confirmar ou cancelar). O rótulo diz o que acontece. */
export function htmlAcao(titulo: string, texto: string, rotuloBotao: string, acao: string, token: string): string {
  const form = `<form method="post" action="${esc(acao)}" class="acoes">
<input type="hidden" name="token" value="${esc(token)}">
<button type="submit">${esc(rotuloBotao)}</button></form>`
  return htmlMessage(titulo, texto, form)
}

/** Formulário de veto de uma edição (botão em `brasil`: é a ação que impede o envio). */
export function formVeto(acao: string, edicao: string, sig: string): string {
  return `<form method="post" action="${esc(acao)}" class="acoes">
<input type="hidden" name="edicao" value="${esc(edicao)}"><input type="hidden" name="sig" value="${esc(sig)}">
<button type="submit" class="veto">Vetar esta edição</button></form>`
}
