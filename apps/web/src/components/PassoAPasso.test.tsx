import assert from 'node:assert/strict'
import test from 'node:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import PassoAPasso from './PassoAPasso'
import { NAO_PERMITEM, PERMITEM, SEM_CONFIRMACAO } from '@/lib/como-doar'

// O tsx compila o JSX dos componentes no modo clássico, que procura React no escopo global.
Object.assign(globalThis, { React })

const html = renderToStaticMarkup(<PassoAPasso email="contato@exemplo.test" />)

test('cada instituição aparece uma vez só, com passos e fonte própria', () => {
  const nomes = [...PERMITEM.map((i) => i.nome), ...NAO_PERMITEM.map((i) => i.nome), ...SEM_CONFIRMACAO]
  assert.equal(new Set(nomes).size, nomes.length)
  for (const nome of nomes) assert.ok(html.includes(nome), nome)
  for (const i of PERMITEM) {
    assert.ok(i.passos.length >= 4, i.nome)
    assert.ok(i.fontes.every((f) => f.href.startsWith('https://')), i.nome)
  }
})

test('avisa da rede e de que não tem volta, e não manda inventar dado de quem recebe', () => {
  assert.match(html, /Escolha a rede Bitcoin/)
  assert.match(html, /não tem volta/)
  assert.match(html, /não invente nem declare que a carteira é sua/)
})

test('não traz Pix, conta bancária nem endereço de carteira escrito no código', () => {
  assert.doesNotMatch(html, /\bpix\b|agência|conta corrente/i)
  assert.doesNotMatch(html, /\b(?:bc1|[13])[a-zA-HJ-NP-Z0-9]{25,60}\b/)
})
