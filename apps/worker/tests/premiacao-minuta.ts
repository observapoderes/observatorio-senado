/**
 * Minuta do e-mail aos vencedores: assunto, aviso, legislatura derivada da
 * edição, certificado de amostra e próximo passo. Sem banco, rede nem Chrome.
 *   pnpm --filter worker test:premiacao-minuta
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Certificado, DadosCertificado } from '../src/services/premiacao-edicoes'
import { montarEmail, legislaturaDaEdicao } from '../src/services/premiacao-email'
import { htmlCertificado } from '../src/services/certificado'
import { codigoDeMinuta, proximoPasso } from '../src/services/premiacao-minuta'

function dados(over: Partial<DadosCertificado> = {}, leg = 57): DadosCertificado {
  return {
    codigo: `OS-L${leg}-0000-0000`,
    edicao: {
      id: `leg${leg}`, tipo: 'legislatura', titulo: `${leg}ª Legislatura (2023–2027)`,
      subtitulo: 'Edição da Legislatura', periodo: { inicio: '2023-02-01', fim: '2027-01-31' },
      apuracaoSha256: 'a'.repeat(64),
    },
    categoria: { id: 'grande_premio', eixo: 'grande_premio', titulo: 'Grande Prêmio', descricao: '', ambito: 'Nacional', concorrentes: 60 },
    senador: { codigo: '1', nome: 'Fulana de Tal', tratamento: 'Senadora', partido: 'PXX', uf: 'BA' },
    idsTotal: 78.4,
    valor: 78.4,
    indicador: { rotulo: 'Composição do IDS', valor: 78.4, unidade: 'de 100', detalhe: 'em 47 meses de exercício' },
    houveDesempate: false,
    emitidoEm: '2027-02-01',
    ...over,
  }
}

function cert(d: DadosCertificado): Certificado {
  return {
    codigo: d.codigo, edicaoId: d.edicao.id, categoriaId: d.categoria.id, senadorCod: d.senador.codigo,
    dados: d, pdfSha256: null, pdfGerado: false, emitidoEm: d.emitidoEm, email: null,
    emailOficial: null, enviadoEm: null, envios: 0, envioErro: null, revogadoEm: null, motivoRevogacao: null,
  }
}

test('minuta com uma categoria: assunto [MINUTA], aviso e singular', () => {
  const m = montarEmail([cert(dados())], { minuta: true })
  assert.ok(m.assunto.startsWith('[MINUTA] '))
  assert.match(m.assunto, /certificado de reconhecimento$/)
  assert.match(m.html, /Este e-mail ainda não foi enviado ao gabinete/)
  assert.match(m.texto, /^MINUTA\./)
  assert.match(m.texto, /na categoria abaixo/)
})

test('minuta com várias categorias: plural e um código por categoria', () => {
  const d2 = dados({ categoria: { id: 'regional_ne', eixo: 'regional', titulo: 'Destaque Nordeste', descricao: '', ambito: 'Região Nordeste', concorrentes: 23 } })
  const m = montarEmail([cert(dados()), cert(d2)], { minuta: true })
  assert.match(m.assunto, /certificados de reconhecimento$/)
  assert.match(m.texto, /em 2 categorias/)
  assert.equal(m.texto.match(/Código do certificado: OS-L57-0000-0000/g)?.length, 2)
})

test('sem minuta, o e-mail não leva marca nem aviso', () => {
  const m = montarEmail([cert(dados())])
  assert.ok(!m.assunto.includes('MINUTA'))
  assert.ok(!m.html.includes('Minuta.'))
})

test('a legislatura do texto vem da edição, não de um número fixo', () => {
  assert.equal(legislaturaDaEdicao(dados().edicao), 57)
  const m58 = montarEmail([cert(dados({}, 58))])
  assert.match(m58.texto, /ao longo da 58ª Legislatura/)
  assert.ok(!m58.texto.includes('57ª'))
  assert.match(m58.html, /ao longo da 58ª Legislatura/)
})

test('o certificado de minuta traz a marca e o código inexistente', async () => {
  const html = await htmlCertificado(dados(), { minuta: true })
  assert.match(html, /MINUTA, SEM VALIDADE/)
  assert.ok(!(await htmlCertificado(dados())).includes('MINUTA, SEM VALIDADE'))
  assert.equal(codigoDeMinuta({ prefixo: 'L57' }), 'OS-L57-0000-0000')
})

test('próximo passo acompanha o status e a falta de e-mail', () => {
  const base = { vencedores: [], semEmail: [], certificados: 0, pdfsGerados: 0, enviados: 0 }
  assert.match(proximoPasso('apurada', base), /aprove a edição/)
  assert.match(proximoPasso('apurada', { ...base, semEmail: [{ senadorCod: '1', nome: 'X' }] }), /1 vencedor/)
  assert.match(proximoPasso('aprovada', { ...base, certificados: 3, pdfsGerados: 1 }), /1 de 3/)
  assert.match(proximoPasso('aprovada', { ...base, certificados: 3, pdfsGerados: 3 }), /Enviar a todos/)
  assert.match(proximoPasso('divulgada', { ...base, certificados: 3, pdfsGerados: 3, enviados: 3 }), /já foram enviados/)
})
