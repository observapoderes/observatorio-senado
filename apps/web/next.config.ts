import type { NextConfig } from 'next'
import { PHASE_DEVELOPMENT_SERVER } from 'next/constants'

// O site é estático: o endereço da API entra no código na hora do build. Em
// produção, sem ele, o site apontaria para a máquina de quem o visita.
export default function config(phase: string): NextConfig {
  const emDesenvolvimento = phase === PHASE_DEVELOPMENT_SERVER
  const api = process.env.NEXT_PUBLIC_API_URL?.trim()

  if (!api && !emDesenvolvimento) {
    throw new Error(
      'NEXT_PUBLIC_API_URL não definida: o build de produção precisa do endereço da API (por exemplo https://api.observasenado.org). Defina a variável e rode o build de novo.',
    )
  }

  return {
    output: 'export',
    trailingSlash: true,
    images: {
      unoptimized: true,
    },
    env: {
      NEXT_PUBLIC_API_URL: api || 'http://localhost:8787',
    },
  }
}
