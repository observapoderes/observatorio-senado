import { REGIOES, NOME_UF } from '@/lib/ufs'

/** Seletor de estado em texto, agrupado por região. Acompanha o Plenário (o raio interno é pequeno para o dedo). */
export function SeletorUf({ valor, aoMudar, rotulo = 'Estado', vazio = 'Escolha um estado', id = 'seletor-uf', className = '' }: { valor: string | null | undefined; aoMudar: (uf: string) => void; rotulo?: string; vazio?: string; id?: string; className?: string }) {
  return (
    <div className={className}>
      <label htmlFor={id} className="campo-rotulo">
        {rotulo}
      </label>
      <select id={id} className="campo-controle" value={valor ?? ''} onChange={(e) => aoMudar(e.target.value)}>
        <option value="">{vazio}</option>
        {REGIOES.map((r) => (
          <optgroup key={r.id} label={r.nome}>
            {r.ufs.map((uf) => (
              <option key={uf} value={uf}>
                {NOME_UF[uf]} ({uf})
              </option>
            ))}
          </optgroup>
        ))}
      </select>
    </div>
  )
}
