/**
 * Importe antes de qualquer serviço de certificado: troca o Chrome por um
 * script que grava um PDF mínimo, para os testes não abrirem navegador.
 */
import { chmodSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const dir = mkdtempSync(join(tmpdir(), 'chrome-falso-'))
const script = join(dir, 'chrome')
writeFileSync(script, '#!/bin/sh\nfor a in "$@"; do case "$a" in --print-to-pdf=*) out="${a#--print-to-pdf=}";; esac; done\nprintf "%%PDF-1.4 falso" > "$out"\n')
chmodSync(script, 0o755)
process.env.CHROME_PATH = script
