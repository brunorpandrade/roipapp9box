-- ROIP APP 9BOX — migration 0013: silo externo do Perfil Individual.
--
-- EMENDA CANONICA ME-D2 (Opcao A). Cria a tabela de participantes
-- externos da secao Demonstracoes (pessoas fora das empresas clientes
-- que respondem o Perfil Individual ROIPeople). Isolamento B1: sem
-- companyId, sem FK para companies/employees — o externo nunca toca o
-- tenant de cliente. As tabelas de assessments e scores externos vem
-- nas MEs seguintes. A consolidar no Bloco 3.
--
-- RV-11: aplicacao manual no Railway Console, uma instrucao por bloco.
-- Idempotente: CREATE TABLE IF NOT EXISTS.

CREATE TABLE IF NOT EXISTS `externalProfileParticipants` (
  `id` INT PRIMARY KEY AUTO_INCREMENT,
  `nomeCompleto` VARCHAR(255) NOT NULL,
  `email` VARCHAR(255) NOT NULL,
  `consentVersion` VARCHAR(10) NOT NULL,
  `consentAceitoEm` TIMESTAMP NOT NULL,
  `createdAt` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_epp_email` (`email`, `createdAt`)
);
