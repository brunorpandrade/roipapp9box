// ROIP APP 9BOX — service do silo externo: tentativas de resposta do
// Perfil Individual externo (ME-D3a). Isolamento B1: nenhuma referencia a
// companyId, employees ou cLevelMembers. A tentativa pertence a um
// `participantId` do silo (externalProfileParticipants), 1:1, sem FK —
// integridade garantida na aplicacao (guard cruzado por token nos
// endpoints). Projeto paralelo ao `individualProfileAssessments`: reusa a
// forma da tabela e o ciclo de vida, mas nao toca o service interno.
//
// RV-13: cada export tem chamador real na mesma ME:
// - `insertExternalProfileAssessment` e `getLatestExternalProfileAssessmentByParticipant`
//   consumidos por `/api/demo/perfil-individual/form-state`.
// - `getExternalProfileAssessmentById` consumido por `save-block`, `submit`
//   e pelo motor externo.
// - `updateExternalProfileProgresso` consumido por `save-block`.
// - `updateExternalProfileResultado` consumido pelo motor externo.
// - `deleteExternalProfileAssessmentById` consumido pelo teardown dos
//   testes de integracao do silo.
// RV-12: 100% Drizzle tipado, sem SQL cru. RV-14: 1 statement por linha.

import { desc, eq } from 'drizzle-orm';

import type { RoipDatabase } from '../../db/client';
import { externalProfileAssessments } from '../../db/schema/tables';

/** Tipo derivado do schema (payload de INSERT). Uso interno do service. */
type NewExternalProfileAssessment = typeof externalProfileAssessments.$inferInsert;

/**
 * Insere uma tentativa externa e devolve seu `id`. A integridade de
 * `participantId` e responsabilidade do caller (silo sem FK).
 */
export async function insertExternalProfileAssessment(
  db: RoipDatabase,
  data: NewExternalProfileAssessment,
): Promise<number> {
  const [result] = await db.insert(externalProfileAssessments).values(data).$returningId();
  if (!result) {
    throw new Error(
      'insertExternalProfileAssessment: insert retornou sem id (estado inconsistente)',
    );
  }
  return result.id;
}

/** Busca uma tentativa externa pelo `id`. Retorna `undefined` se nao existir. */
export async function getExternalProfileAssessmentById(db: RoipDatabase, id: number) {
  const rows = await db
    .select()
    .from(externalProfileAssessments)
    .where(eq(externalProfileAssessments.id, id))
    .limit(1);
  return rows[0];
}

/**
 * Busca a tentativa mais recente de um participante externo, em qualquer
 * status. Base da regra 1:1 participante/tentativa: o `form-state`
 * decide pelo status (ausente cria; `em_andamento` retoma; terminal
 * recusa — o externo refaz por novo start, nunca por nova tentativa).
 * Retorna `undefined` se o participante nao tem tentativa.
 */
export async function getLatestExternalProfileAssessmentByParticipant(
  db: RoipDatabase,
  participantId: number,
) {
  const rows = await db
    .select()
    .from(externalProfileAssessments)
    .where(eq(externalProfileAssessments.participantId, participantId))
    .orderBy(desc(externalProfileAssessments.id))
    .limit(1);
  return rows[0];
}

/**
 * Grava o progresso do preenchimento (bloco atual, blocos completos e
 * respostas acumuladas). Retorna o numero de linhas afetadas.
 */
export async function updateExternalProfileProgresso(
  db: RoipDatabase,
  id: number,
  patch: {
    blocoAtual: number;
    blocosCompletos: unknown;
    respostas: unknown;
    updatedAt: Date;
  },
): Promise<number> {
  const [result] = await db
    .update(externalProfileAssessments)
    .set({
      blocoAtual: patch.blocoAtual,
      blocosCompletos: patch.blocosCompletos,
      respostas: patch.respostas,
      updatedAt: patch.updatedAt,
    })
    .where(eq(externalProfileAssessments.id, id));
  return result.affectedRows;
}

/**
 * Grava o resultado da Camada 1 do motor externo: nivel de
 * confiabilidade, os 5 indices, `calculadoEm` e `enviadoEm`. O `status`
 * resultante e decidido pelo motor (`enviado` quando confiavel,
 * `inconsistente` quando o motor para na Camada 1). Retorna o numero de
 * linhas afetadas.
 */
export async function updateExternalProfileResultado(
  db: RoipDatabase,
  id: number,
  patch: {
    status: 'enviado' | 'inconsistente';
    confiabilidadeNivel: 'alta' | 'moderada' | 'baixa';
    ia_att: string;
    ia_soc: string;
    ia_acq: string;
    ia_cons: string;
    ia_ext: string;
    calculadoEm: Date;
    enviadoEm: Date;
  },
): Promise<number> {
  const [result] = await db
    .update(externalProfileAssessments)
    .set({
      status: patch.status,
      confiabilidadeNivel: patch.confiabilidadeNivel,
      ia_att: patch.ia_att,
      ia_soc: patch.ia_soc,
      ia_acq: patch.ia_acq,
      ia_cons: patch.ia_cons,
      ia_ext: patch.ia_ext,
      calculadoEm: patch.calculadoEm,
      enviadoEm: patch.enviadoEm,
    })
    .where(eq(externalProfileAssessments.id, id));
  return result.affectedRows;
}

/**
 * Remove uma tentativa externa pelo `id`. Somente para teardown de
 * testes. Retorna o numero de linhas afetadas.
 */
export async function deleteExternalProfileAssessmentById(
  db: RoipDatabase,
  id: number,
): Promise<number> {
  const [result] = await db
    .delete(externalProfileAssessments)
    .where(eq(externalProfileAssessments.id, id));
  return result.affectedRows;
}
