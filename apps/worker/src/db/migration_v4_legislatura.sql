-- IDS v4: coorte da legislatura + elegibilidade ao prêmio da Leg 57
--
-- O ranking passa a avaliar quem exerceu o mandato na Legislatura 57, e não
-- apenas quem está em exercício hoje. Quem já saiu (suplente que devolveu a
-- cadeira, titular licenciado, renúncia) mantém o histórico avaliado.
--
-- Executar via: sqlite3 ~/observasenado-runtime/data/senado.db < migration_v4_legislatura.sql

ALTER TABLE ranking_snapshots ADD COLUMN em_exercicio INTEGER DEFAULT 1;
ALTER TABLE ranking_snapshots ADD COLUMN data_fim_exercicio TEXT;
ALTER TABLE ranking_snapshots ADD COLUMN elegivel_premio INTEGER DEFAULT 1;
