-- ROIP APP 9BOX — migration 0016: estado operacional por instrumento da
-- secao Demonstracoes (ME-D5).
--
-- Cria a tabela silo `externalInstrumentState`, que guarda o estado de
-- runtime por instrumento externo (hoje so o link ativo/inativo do
-- Perfil Individual externo). Isolamento B1: sem `companyId` e sem FK
-- para tenant de cliente, fora da varredura `seguranca-cross-company`
-- por construcao. Uma linha por `slug`; default ativo.
--
-- RV-11: aplicacao manual no Railway Console, uma instrucao por bloco.
-- Idempotente: CREATE TABLE IF NOT EXISTS (MySQL 8).
--
-- Ordem no Console: independente de 0014 e 0015 (tabela nova, sem
-- dependencia das tabelas de fluxo); pode ser aplicada a qualquer
-- momento apos a 0000 canonica.

CREATE TABLE IF NOT EXISTS `externalInstrumentState` (
  `id` INT PRIMARY KEY AUTO_INCREMENT,
  `slug` VARCHAR(64) NOT NULL,
  `ativo` BOOLEAN NOT NULL DEFAULT TRUE,
  `updatedAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY `uq_eis_slug` (`slug`)
);
