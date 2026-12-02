// ROIP APP 9BOX — service do silo externo: participantes do Perfil
// Individual (ME-D2). Isolamento B1: nenhuma referencia a companyId ou a
// employees/cLevelMembers. A tabela guarda apenas a identificacao e o
// consentimento do participante externo.
//
// RV-13: `createExternalParticipant` consumido pelo route handler
// `/api/demo/perfil-individual/start`.
// RV-12: 100% Drizzle tipado, sem SQL cru.
// RV-14: um statement por linha, largura maxima 100 colunas.

import type { RoipDatabase } from '../../db/client';
import { externalProfileParticipants } from '../../db/schema/tables';

export type NewExternalParticipant = typeof externalProfileParticipants.$inferInsert;

/** Cria um participante externo e devolve seu id. */
export async function createExternalParticipant(
  db: RoipDatabase,
  data: NewExternalParticipant,
): Promise<number> {
  const [result] = await db.insert(externalProfileParticipants).values(data).$returningId();
  return result!.id;
}
