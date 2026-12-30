import React from 'react'
import { Externa, Lista, P } from '@/components/texto'
import { CONSULTADO_EM, NAO_PERMITEM, PERMITEM, SEM_CONFIRMACAO } from '@/lib/como-doar'

const emLista = (nomes: string[]) => `${nomes.slice(0, -1).join(', ')} e ${nomes[nomes.length - 1]}`

/** Como enviar a contribuição: o caminho geral, o que a instituição pode perguntar e os passos de cada uma. */
export default function PassoAPasso({ email }: { email: string }) {
  return (
    <>
      <ol className="corpo texto-medida mt-3 list-decimal space-y-1.5 pl-5">
        <li>Compre bitcoin (BTC) no banco, na corretora ou no aplicativo em que você já tem conta. Dá para comprar uma fração.</li>
        <li>Copie o endereço desta página ou leia o QR code.</li>
        <li>No aplicativo, procure Enviar, Transferir ou Sacar bitcoin e cole o endereço.</li>
        <li>Escolha a rede Bitcoin. O valor enviado por outra rede pode se perder.</li>
        <li>Compare os primeiros e os últimos caracteres do endereço com os desta página.</li>
        <li>Veja a taxa e confirme. O envio aparece no explorador da rede em alguns minutos.</li>
      </ol>

      <div className="aviso mt-6">
        <p className="titulo-bloco">Depois de confirmado, o envio não tem volta</p>
        <p className="corpo mt-2 texto-medida">
          Ninguém consegue cancelar nem estornar uma transferência de bitcoin, nem o banco. Copie o endereço de novo a cada contribuição, porque ele
          pode mudar. Em valor pequeno, a taxa da rede pode levar boa parte da contribuição.
        </p>
      </div>

      <h3 id="quem-recebe" className="titulo-bloco mt-8 scroll-mt-6">Se o aplicativo perguntar quem recebe</h3>
      <P className="!mt-2">
        Pela <Externa href="https://www.bcb.gov.br/estabilidadefinanceira/exibenormativo?tipo=Resolu%C3%A7%C3%A3o%20BCB&numero=521">Resolução BCB nº 521</Externa>,
        as instituições identificam para quem vai o envio, e algumas pedem nome e CPF ou CNPJ. O projeto não publica esses dados. Responda só o que
        for verdade:
      </P>
      <Lista>
        <li>a carteira é de terceiro, não sua;</li>
        <li>a finalidade é doação;</li>
        <li>o endereço é de uma conta na corretora Binance.</li>
      </Lista>
      <P>
        Se o aplicativo exigir um dado que não está nesta página, não invente nem declare que a carteira é sua: cancele o envio. Dúvidas vão para{' '}
        <a href={`mailto:${email}`} className="ligacao break-all">{email}</a>. Quem já guarda bitcoin em carteira própria, fora de banco e corretora,
        envia direto, sem esse questionário.
      </P>

      <h3 className="titulo-bloco mt-8">Passo a passo em cada instituição</h3>
      <P className="!mt-2">
        Estas permitem enviar bitcoin para fora do aplicativo, segundo as páginas delas, consultadas em {CONSULTADO_EM}. Os nomes dos botões podem mudar.
      </P>
      <div className="mt-4 border-t border-linha">
        {PERMITEM.map((i) => (
          <details key={i.id} id={`em-${i.id}`} className="border-b border-linha">
            <summary className="flex min-h-11 cursor-pointer flex-wrap items-center gap-x-3 py-2">
              <span className="font-semibold underline underline-offset-4">{i.nome}</span>
              {i.exigeDocumento && <span className="apoio text-tinta-2">pede CPF ou CNPJ de quem recebe</span>}
            </summary>
            <div className="pb-5">
              <ol className="corpo texto-medida list-decimal space-y-1.5 pl-5">
                {i.passos.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ol>
              <P><strong>Taxa:</strong> {i.taxa}</P>
              <P className="!mt-1"><strong>O que pergunta:</strong> {i.pergunta}</P>
              <p className="apoio mt-3">
                Fonte:{' '}
                {i.fontes.map((f, n) => (
                  <React.Fragment key={f.href}>
                    {n > 0 && '; '}
                    <Externa href={f.href}>{f.rotulo}</Externa>
                  </React.Fragment>
                ))}
                .
              </p>
            </div>
          </details>
        ))}
      </div>

      <h3 className="titulo-bloco mt-8">Onde não dá para enviar</h3>
      <P className="!mt-2">
        Nestes, o bitcoin comprado só pode ser vendido no próprio aplicativo:{' '}
        {NAO_PERMITEM.map((n, k) => (
          <React.Fragment key={n.nome}>
            {k > 0 && ' e '}
            {n.nome} (<Externa href={n.fonte.href}>{n.fonte.rotulo}</Externa>)
          </React.Fragment>
        ))}
        . Consulta em {CONSULTADO_EM}.
      </P>
      <P>
        Não encontramos página que confirme o envio para fora em {emLista(SEM_CONFIRMACAO)}. Pergunte ao atendimento antes de comprar. Cotas de fundo
        ou de ETF de bitcoin também não podem ser enviadas.
      </P>
    </>
  )
}
