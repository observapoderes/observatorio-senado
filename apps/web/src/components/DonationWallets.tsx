import React from 'react'
import DonationWalletCard from './DonationWalletCard'
import type { DonationWallet } from '@/lib/donations'

export default function DonationWallets({
  wallets,
}: {
  wallets: DonationWallet[]
}) {
  if (!wallets.length) {
    return (
      <div className="aviso">
        <p className="titulo-bloco">Canal em configuração</p>
        <p className="corpo mt-2 max-w-xl">
          O canal de contribuições em criptoativos está sendo configurado.
          Nenhum endereço será exibido antes de ser validado.
        </p>
      </div>
    )
  }

  return (
    <div className="grid gap-6">
      {wallets.map((wallet) => (
        <DonationWalletCard
          key={`${wallet.symbol}:${wallet.network}:${wallet.address}`}
          wallet={wallet}
        />
      ))}
    </div>
  )
}
