// ROIP APP 9BOX — service do silo externo: participantes do Perfil
// Individual (ME-D2). Isolamento B1: nenhuma referencia a companyId ou a
// employees/cLevelMembers. A tabela guarda apenas a identificacao e o
// consentimento do participante externo.
//
// RV-13: `createExternalParticipant` consumido pelo route handler
// `/api/demo/perfil-individual/start`; `getExternalProfileParticipantById`
// consumido pelo motor de IA externo (nome para a identificacao) e pelos
// testes.
// RV-12: 100% Drizzle tipado, sem SQL cru.
// RV-14: um statement por linha, largura maxima 100 colunas.

import { eq } from 'drizzle-orm';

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

/** Busca um participante externo pelo `id`. Retorna `undefined` se ausente. */
export async function getExternalProfileParticipantById(db: RoipDatabase, id: number) {
  const rows = await db
    .select()
    .from(externalProfileParticipants)
    .where(eq(externalProfileParticipants.id, id))
    .limit(1);
  return rows[0];
}
