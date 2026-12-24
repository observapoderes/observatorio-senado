import type { Env } from '../types'

/**
 * Migrações do banco, todas idempotentes (`ADD COLUMN` repetido e `IF NOT EXISTS`
 * valem como "já aplicado"). Fonte única: a rota `POST /admin/migrate` e a subida
 * da API e dos jobs chamam `aplicarMigracoes`, para que código novo nunca atenda
 * pedido sobre banco sem as colunas novas.
 */
export const MIGRACOES: string[] = [
  // IDS v5. Null em históricos não significa zero avanços; significa não medido.
  `ALTER TABLE ranking_snapshots ADD COLUMN metodologia_versao TEXT DEFAULT 'v4'`,
  `ALTER TABLE ranking_snapshots ADD COLUMN tramitacao_json TEXT`,
  `ALTER TABLE ranking_snapshots ADD COLUMN efetividade_ajustada REAL`,
  `ALTER TABLE ranking_snapshots ADD COLUMN votacoes_comissao_presentes INTEGER DEFAULT 0`,
  `ALTER TABLE ranking_snapshots ADD COLUMN votacoes_comissao_total INTEGER DEFAULT 0`,
  `ALTER TABLE ranking_snapshots ADD COLUMN ceap_divulgacao REAL DEFAULT 0`,
  `ALTER TABLE ranking_snapshots ADD COLUMN ceap_escritorio REAL DEFAULT 0`,
  `ALTER TABLE ranking_snapshots ADD COLUMN ceap_locomocao REAL DEFAULT 0`,
  `ALTER TABLE ranking_snapshots ADD COLUMN ceap_consultoria REAL DEFAULT 0`,
  `ALTER TABLE ranking_snapshots ADD COLUMN ceap_outros REAL DEFAULT 0`,
  `ALTER TABLE ranking_snapshots ADD COLUMN pct_divulgacao REAL DEFAULT 0`,
  `ALTER TABLE ranking_snapshots ADD COLUMN escritorios_count INTEGER DEFAULT 0`,
  `CREATE TABLE IF NOT EXISTS newsletter_subscribers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL DEFAULT 'pending',
    token TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    confirmed_at TEXT,
    unsubscribed_at TEXT,
    ip TEXT,
    user_agent TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_newsletter_status ON newsletter_subscribers(status)`,
  `CREATE INDEX IF NOT EXISTS idx_newsletter_token  ON newsletter_subscribers(token)`,
  // IDS v3
  `ALTER TABLE ranking_snapshots ADD COLUMN status TEXT`,
  `ALTER TABLE ranking_snapshots ADD COLUMN confianca TEXT`,
  `ALTER TABLE ranking_snapshots ADD COLUMN ids_total_bruto REAL`,
  `CREATE INDEX IF NOT EXISTS idx_ranking_status ON ranking_snapshots(status)`,
  // Newsletter runs (auditoria + idempotência semanal)
  `CREATE TABLE IF NOT EXISTS newsletter_runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    computed_at TEXT NOT NULL DEFAULT (datetime('now')),
    edicao TEXT NOT NULL UNIQUE,
    subject TEXT NOT NULL,
    preheader TEXT,
    html TEXT NOT NULL,
    markdown TEXT NOT NULL,
    prompt_tokens INTEGER,
    output_tokens INTEGER,
    modelo TEXT,
    status TEXT NOT NULL DEFAULT 'preview',
    enviados INTEGER DEFAULT 0,
    falhas INTEGER DEFAULT 0,
    enviado_em TEXT,
    aprovado_em TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_newsletter_runs_status ON newsletter_runs(status)`,
  // Premiação Leg 57: guarda o snapshot fixado da apuração
  `CREATE TABLE IF NOT EXISTS premiacao_config (
    chave TEXT PRIMARY KEY,
    valor TEXT NOT NULL,
    atualizado_em TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  // Newsletter: janela de veto, expiração de pendentes e rate limit do /subscribe
  `ALTER TABLE newsletter_runs ADD COLUMN vetado_em TEXT`,
  `ALTER TABLE newsletter_runs ADD COLUMN previa_enviada_em TEXT`,
  `ALTER TABLE newsletter_subscribers ADD COLUMN confirm_sent_at TEXT`,
  `CREATE TABLE IF NOT EXISTS rate_limit_eventos (
    bucket TEXT NOT NULL,
    em INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_rate_limit_bucket_em ON rate_limit_eventos(bucket, em)`,
  `CREATE INDEX IF NOT EXISTS idx_rate_limit_em ON rate_limit_eventos(em)`,
  // Premiação: edições (legislatura e anos legislativos) e certificados verificáveis
  `CREATE TABLE IF NOT EXISTS premiacao_edicoes (
    id TEXT PRIMARY KEY,
    tipo TEXT NOT NULL,
    legislatura INTEGER NOT NULL,
    ano INTEGER,
    titulo TEXT NOT NULL,
    periodo_inicio TEXT NOT NULL,
    periodo_fim TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'rascunho',
    fonte TEXT,
    apuracao_json TEXT,
    apuracao_sha256 TEXT,
    scores_json TEXT,
    erro TEXT,
    criado_em TEXT NOT NULL DEFAULT (datetime('now')),
    apurado_em TEXT,
    aprovado_em TEXT,
    divulgado_em TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS premiacao_certificados (
    codigo TEXT PRIMARY KEY,
    edicao_id TEXT NOT NULL REFERENCES premiacao_edicoes(id),
    categoria_id TEXT NOT NULL,
    senador_cod TEXT NOT NULL,
    dados_json TEXT NOT NULL,
    assinatura TEXT NOT NULL,
    pdf_base64 TEXT,
    pdf_sha256 TEXT,
    emitido_em TEXT NOT NULL,
    email TEXT,
    email_oficial TEXT,
    enviado_em TEXT,
    envios INTEGER NOT NULL DEFAULT 0,
    envio_erro TEXT,
    revogado_em TEXT,
    motivo_revogacao TEXT,
    UNIQUE (edicao_id, categoria_id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_premiacao_cert_senador ON premiacao_certificados(edicao_id, senador_cod)`,
  // Privacidade: IP e user-agent deixaram de ser gravados; apaga os já existentes (idempotente).
  `UPDATE newsletter_subscribers SET ip = NULL, user_agent = NULL WHERE ip IS NOT NULL OR user_agent IS NOT NULL`,
  // Painel: passkeys, sessões (só o hash do token) e desafios de uso único. Datas em milissegundos.
  `CREATE TABLE IF NOT EXISTS admin_passkeys (
    id TEXT PRIMARY KEY,
    chave_publica TEXT NOT NULL,
    contador INTEGER NOT NULL DEFAULT 0,
    transportes TEXT NOT NULL DEFAULT '[]',
    sincronizavel INTEGER NOT NULL DEFAULT 0,
    sincronizada INTEGER NOT NULL DEFAULT 0,
    apelido TEXT NOT NULL,
    criada_em INTEGER NOT NULL,
    usada_em INTEGER
  )`,
  `CREATE TABLE IF NOT EXISTS admin_sessoes (
    token_hash TEXT PRIMARY KEY,
    passkey_id TEXT,
    criada_em INTEGER NOT NULL,
    vence_em INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_admin_sessoes_vence ON admin_sessoes(vence_em)`,
  `CREATE TABLE IF NOT EXISTS admin_desafios (
    id_hash TEXT PRIMARY KEY,
    tipo TEXT NOT NULL,
    vinculo TEXT NOT NULL DEFAULT '',
    desafio TEXT NOT NULL,
    vence_em INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_admin_desafios_vence ON admin_desafios(vence_em)`,
  // Legislaturas: cada snapshot sabe a que legislatura pertence; as linhas antigas já nascem na 57
  `ALTER TABLE ranking_snapshots ADD COLUMN legislatura INTEGER NOT NULL DEFAULT 57`,
  `ALTER TABLE ranking_snapshots ADD COLUMN publica_nota INTEGER NOT NULL DEFAULT 1`,
  `CREATE INDEX IF NOT EXISTS idx_ranking_leg_computed ON ranking_snapshots(legislatura, computed_at)`,
  `CREATE TABLE IF NOT EXISTS legislaturas (
    numero INTEGER PRIMARY KEY,
    inicio TEXT NOT NULL,
    fim TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'aberta',
    snapshot_final TEXT,
    ranking_sha256 TEXT,
    csv_sha256 TEXT,
    metodologia_versao TEXT,
    coletas TEXT,
    fechado_em TEXT,
    aviso_em TEXT,
    erro TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS legislatura_arquivo (
    legislatura INTEGER NOT NULL,
    chave TEXT NOT NULL,
    json TEXT NOT NULL,
    sha256 TEXT NOT NULL,
    gravado_em TEXT NOT NULL,
    PRIMARY KEY (legislatura, chave)
  )`,
  // Prêmio: e-mail oficial de cada vencedor, lido na apuração (a aprovação usa quando o cadastro já não traz o senador)
  `ALTER TABLE premiacao_edicoes ADD COLUMN emails_json TEXT`,
  // Aviso de conclusão do fechamento: o texto fica guardado e o envio se repete até sair
  `ALTER TABLE legislaturas ADD COLUMN conclusao_aviso TEXT`,
  `ALTER TABLE legislaturas ADD COLUMN conclusao_avisada_em TEXT`,
  // Meses de exercício até a data oficial do prêmio; nulo nos rankings gravados antes da coluna
  `ALTER TABLE ranking_snapshots ADD COLUMN meses_premio INTEGER`,
]

export interface ResultadoMigracao {
  sql: string
  ok: boolean
  err?: string
}

export async function aplicarMigracoes(env: Pick<Env, 'SENADO_DB'>): Promise<ResultadoMigracao[]> {
  const resultados: ResultadoMigracao[] = []
  for (const sql of MIGRACOES) {
    try {
      await env.SENADO_DB.prepare(sql).run()
      resultados.push({ sql, ok: true })
    } catch (err) {
      const msg = String(err)
      // duplicate column name = já aplicado
      const dup = msg.includes('duplicate column name') || msg.includes('already exists')
      resultados.push({ sql, ok: dup, err: dup ? 'already-applied' : msg })
    }
  }
  return resultados
}

/** Para a subida: aplica tudo e falha alto se alguma migração real não passou. */
export async function migrarNaSubida(env: Pick<Env, 'SENADO_DB'>): Promise<void> {
  const falhas = (await aplicarMigracoes(env)).filter((r) => !r.ok)
  if (falhas.length > 0) {
    throw new Error(`migração falhou (${falhas.length}): ${falhas.map((f) => `${f.sql.slice(0, 60)} → ${f.err}`).join(' | ')}`)
  }
}
