-- ROIP APP 9BOX — migration 0014: fluxo de resposta do silo externo do
-- Perfil Individual (ME-D3a).
--
-- EMENDA CANONICA ME-D3a (Opcao A). Cria as duas tabelas de resposta do
-- participante externo (secao Demonstracoes): `externalProfileAssessments`
-- (tentativa de resposta, ciclo em_andamento -> enviado | inconsistente) e
-- `externalProfileScores` (vetor de 24 dimensoes + interpretativos do motor
-- deterministico, gerado no submit consistente). Isolamento B1: sem
-- companyId e sem FK para o tenant nem FK alguma — a integridade de
-- `participantId` e `externalAssessmentId` e garantida na aplicacao (guard
-- cruzado por token nos endpoints do silo), seguindo o padrao da
-- `externalProfileParticipants` (migration 0013). A consolidar no Bloco 3.
--
-- RV-11: aplicacao manual no Railway Console, uma instrucao por bloco.
-- Idempotente: CREATE TABLE IF NOT EXISTS.

CREATE TABLE IF NOT EXISTS `externalProfileAssessments` (
  `id` INT PRIMARY KEY AUTO_INCREMENT,
  `participantId` INT NOT NULL,
  `status` ENUM('em_andamento','enviado','inconsistente') NOT NULL DEFAULT 'em_andamento',
  `blocoAtual` INT NOT NULL DEFAULT 1,
  `blocosCompletos` JSON DEFAULT NULL,
  `respostas` JSON DEFAULT NULL,
  `confiabilidadeNivel` ENUM('alta','moderada','baixa') DEFAULT NULL,
  `ia_att` DECIMAL(4,2) DEFAULT NULL,
  `ia_soc` DECIMAL(4,2) DEFAULT NULL,
  `ia_acq` DECIMAL(4,2) DEFAULT NULL,
  `ia_cons` DECIMAL(4,2) DEFAULT NULL,
  `ia_ext` DECIMAL(4,2) DEFAULT NULL,
  `enviadoEm` TIMESTAMP NULL DEFAULT NULL,
  `calculadoEm` TIMESTAMP NULL DEFAULT NULL,
  `createdAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_epa_participant` (`participantId`),
  INDEX `idx_epa_status` (`status`)
);

CREATE TABLE IF NOT EXISTS `externalProfileScores` (
  `id` INT PRIMARY KEY AUTO_INCREMENT,
  `externalAssessmentId` INT NOT NULL,
  `participantId` INT NOT NULL,
  `post_assert` DECIMAL(5,2) DEFAULT NULL,
  `post_tarefas` DECIMAL(5,2) DEFAULT NULL,
  `post_pessoas` DECIMAL(5,2) DEFAULT NULL,
  `post_pressao` DECIMAL(5,2) DEFAULT NULL,
  `est_abert` DECIMAL(5,2) DEFAULT NULL,
  `est_disc` DECIMAL(5,2) DEFAULT NULL,
  `est_ext` DECIMAL(5,2) DEFAULT NULL,
  `est_amab` DECIMAL(5,2) DEFAULT NULL,
  `est_estab` DECIMAL(5,2) DEFAULT NULL,
  `mot_maestria` DECIMAL(5,2) DEFAULT NULL,
  `mot_lideranca` DECIMAL(5,2) DEFAULT NULL,
  `mot_autonomia` DECIMAL(5,2) DEFAULT NULL,
  `mot_seguranca` DECIMAL(5,2) DEFAULT NULL,
  `mot_proposito` DECIMAL(5,2) DEFAULT NULL,
  `equ_autocons` DECIMAL(5,2) DEFAULT NULL,
  `equ_autogest` DECIMAL(5,2) DEFAULT NULL,
  `equ_leitura` DECIMAL(5,2) DEFAULT NULL,
  `equ_influencia` DECIMAL(5,2) DEFAULT NULL,
  `equ_indice` DECIMAL(5,2) DEFAULT NULL,
  `ass_sabed` DECIMAL(5,2) DEFAULT NULL,
  `ass_coragem` DECIMAL(5,2) DEFAULT NULL,
  `ass_humanid` DECIMAL(5,2) DEFAULT NULL,
  `ass_justica` DECIMAL(5,2) DEFAULT NULL,
  `ass_temper` DECIMAL(5,2) DEFAULT NULL,
  `ass_transc` DECIMAL(5,2) DEFAULT NULL,
  `perfilComportamental` VARCHAR(60) DEFAULT NULL,
  `vetorDominante` VARCHAR(30) DEFAULT NULL,
  `vetorSustentacao` VARCHAR(30) DEFAULT NULL,
  `vetorNegligenciado` VARCHAR(30) DEFAULT NULL,
  `top3Assinatura` JSON DEFAULT NULL,
  `flags` JSON DEFAULT NULL,
  `createdAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY `uq_eps_assessment` (`externalAssessmentId`),
  INDEX `idx_eps_participant` (`participantId`)
);
