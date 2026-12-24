/**
 * Job diário de abertura e fechamento de legislatura.
 *
 *   tsx src/runtime/node/fechamento-cron.ts [--com-cache]
 *
 * Sai com 0 quando não há nada a fazer ou tudo deu certo, e com 1 quando uma
 * coleta ou um passo do congelamento falhou (o erro fica em `legislaturas.erro`
 * e o job tenta de novo no dia seguinte). `--com-cache` é só para ensaio: a
 * coleta do fechamento passa a ler e gravar o cache em disco; em produção é
 * ignorado, com aviso.
 */
import { executarJob } from '../../services/fechamento'
import { env, prepararBanco } from './env'

async function main() {
  const inicio = Date.now()
  const comCache = process.argv.includes('--com-cache')
  try {
    await prepararBanco()
    const resumo = await executarJob(env, { comCache })
    const dur = ((Date.now() - inicio) / 1000).toFixed(1)
    const partes = [`abertura: ${resumo.abertura.acao}`, ...resumo.fechamentos.map((f) => `${f.legislatura}ª: ${f.acao}${f.detalhe ? ` (${f.detalhe})` : ''}`)]
    console.log(`[fechamento-cron] ${partes.join('; ')} em ${dur}s`)
    process.exit(resumo.comErro ? 1 : 0)
  } catch (err) {
    console.error('[fechamento-cron] Erro:', err)
    process.exit(1)
  }
}

main()
