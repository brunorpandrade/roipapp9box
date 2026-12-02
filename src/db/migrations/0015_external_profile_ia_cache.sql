-- ROIP APP 9BOX — migration 0015: cache dos textos de IA do silo externo
-- do Perfil Individual (ME-D4a).
--
-- Acrescenta a `externalProfileScores` as colunas de cache dos textos de
-- IA (resumo e expandido) gerados uma vez apos o submit consistente. O
-- PDF externo (ME-D4b) e regenerado sob demanda a partir deste cache,
-- sem armazenar o binario (decisao de produto do item 2.15). Espelha
-- `individualProfileScores.resumoJson/expandidoJson` do portal interno.
--
-- RV-11: aplicacao manual no Railway Console, uma instrucao por bloco.
-- Idempotente: ADD COLUMN IF NOT EXISTS (MySQL 8).
--
-- Ordem no Console: a `0014` (cria as tabelas do silo) vem antes; esta
-- `0015` so adiciona colunas a `externalProfileScores`.

ALTER TABLE `externalProfileScores`
  ADD COLUMN IF NOT EXISTS `resumoJson` JSON DEFAULT NULL AFTER `flags`;

ALTER TABLE `externalProfileScores`
  ADD COLUMN IF NOT EXISTS `expandidoJson` JSON DEFAULT NULL AFTER `resumoJson`;

ALTER TABLE `externalProfileScores`
  ADD COLUMN IF NOT EXISTS `resumoGeradoEm` TIMESTAMP NULL DEFAULT NULL AFTER `expandidoJson`;

ALTER TABLE `externalProfileScores`
  ADD COLUMN IF NOT EXISTS `expandidoGeradoEm` TIMESTAMP NULL DEFAULT NULL AFTER `resumoGeradoEm`;
