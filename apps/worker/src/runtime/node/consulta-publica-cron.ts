import { atualizarPainelConsulta } from '../../services/consulta-publica'
import { env, prepararBanco } from './env'

prepararBanco()
  .then(() => atualizarPainelConsulta(env))
  .then((p) => {
    console.log(`[consulta-publica] OK: ${p.cobertura.projetosNaConta} de ${p.projetos.length} projetos na conta`)
    process.exit(0)
  })
  .catch((err) => {
    console.error('[consulta-publica] Erro (painel anterior mantido):', err)
    process.exit(1)
  })
