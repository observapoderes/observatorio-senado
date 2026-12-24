'use client'

import React, { useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import {
  explorerHref,
  paymentUri,
  type DonationWallet,
} from '@/lib/donations'

type CopyState = 'idle' | 'copied' | 'error'

export default function DonationWalletCard({
  wallet,
}: {
  wallet: DonationWallet
}) {
  const [copyState, setCopyState] = useState<CopyState>('idle')

  async function copyAddress() {
    try {
      if (!navigator.clipboard) throw new Error('Clipboard indisponível')
      await navigator.clipboard.writeText(wallet.address)
      setCopyState('copied')
    } catch {
      setCopyState('error')
    }
  }

  return (
    <section className="border border-linha p-4 sm:grid sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-10 sm:p-6">
      <div className="min-w-0">
        <div aria-label={`${wallet.symbol} · ${wallet.network}`}>
          <p className="apoio text-tinta-2">
            {wallet.symbol}, rede {wallet.network}
          </p>
          <h3 className="titulo-bloco mt-1">{wallet.asset}</h3>
        </div>

        <div className="mt-5">
          <p className="campo-rotulo">Endereço público para recebimento</p>
          <code
            className="block break-all border border-contorno bg-gelo px-3 py-3 text-[14px] leading-6 text-tinta"
            style={{ fontFamily: 'ui-monospace, Menlo, Consolas, monospace' }}
          >
            {wallet.address}
          </code>
        </div>

        <div className="mt-4 flex flex-wrap gap-3">
          <button type="button" onClick={copyAddress} className="botao botao-principal">
            {copyState === 'copied' ? 'Copiado' : 'Copiar endereço'}
          </button>
          <a
            href={explorerHref(wallet)}
            target="_blank"
            rel="noopener noreferrer"
            className="botao botao-secundario inline-flex items-center"
          >
            Ver no explorador
          </a>
        </div>

        <p
          role="status"
          aria-live="polite"
          className={`apoio mt-3 min-h-[18px] ${copyState === 'error' ? 'text-brasil' : 'text-tinta'}`}
        >
          {copyState === 'copied' && 'Endereço copiado para a área de transferência.'}
          {copyState === 'error' && 'Não foi possível copiar. Selecione o endereço acima.'}
        </p>

        <p className="ressalva mt-4">{wallet.networkWarning}</p>
      </div>

      <div className="mt-6 w-fit self-start sm:mt-0">
        <div className="border border-linha bg-white p-3">
          <QRCodeSVG
            value={paymentUri(wallet)}
            size={160}
            level="M"
            bgColor="#ffffff"
            fgColor="#0b1220"
            marginSize={1}
            title={`QR code ${wallet.symbol} na rede ${wallet.network}`}
          />
        </div>
        <p className="apoio mt-2 text-center text-tinta-2">Ler com a carteira</p>
      </div>
    </section>
  )
}
