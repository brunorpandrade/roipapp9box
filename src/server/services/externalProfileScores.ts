// ROIP APP 9BOX — service do silo externo: scores do Perfil Individual
// externo (ME-D3a). Vetor de 24 dimensoes + resultados interpretativos do
// motor deterministico, inserido no submit consistente. Isolamento B1: sem
// companyId e sem FK — `externalAssessmentId` e `participantId` sao
// garantidos na aplicacao (o motor externo so insere com uma tentativa
// recem-lida). Projeto paralelo ao `individualProfileScores`: reusa a
// forma da tabela, nao toca o service interno.
//
// RV-13: cada export tem chamador real na mesma ME:
// - `insertExternalProfileScore` consumido pelo motor externo.
// - `getExternalProfileScoreByAssessment` consumido pelo teste de
//   integracao do submit (assert do vetor persistido).
// - `deleteExternalProfileScoreById` consumido pelo teardown dos testes.
// RV-12: 100% Drizzle tipado. RV-14: 1 statement por linha, 100 colunas.

import { and, eq, isNull } from 'drizzle-orm';

import type { RoipDatabase } from '../../db/client';
import { externalProfileScores } from '../../db/schema/tables';

/** Tipo derivado do schema (payload de INSERT). Uso interno do service. */
type NewExternalProfileScore = typeof externalProfileScores.$inferInsert;

/**
 * Insere o resultado de pontuacao de uma tentativa externa. Retorna o
 * `id` autogerado. O vetor de 24 dimensoes e os resultados
 * interpretativos nascem no proprio INSERT (o motor grava o registro
 * completo apos a Camada 1 aprovar).
 */
export async function insertExternalProfileScore(
  db: RoipDatabase,
  data: NewExternalProfileScore,
): Promise<number> {
  const [result] = await db.insert(externalProfileScores).values(data).$returningId();
  if (!result) {
    throw new Error('insertExternalProfileScore: insert retornou sem id (estado inconsistente)');
  }
  return result.id;
}

/**
 * Busca o score gerado a partir de uma tentativa externa
 * (`externalAssessmentId`). Retorna `undefined` se nao existir.
 */
export async function getExternalProfileScoreByAssessment(
  db: RoipDatabase,
  externalAssessmentId: number,
) {
  const rows = await db
    .select()
    .from(externalProfileScores)
    .where(eq(externalProfileScores.externalAssessmentId, externalAssessmentId))
    .limit(1);
  return rows[0];
}

/**
 * Busca um score externo pelo `id`. Consumido pelo motor de IA externo
 * (leitura + checagem do cache) e pelo download do PDF (ME-D4b). Retorna
 * `undefined` se nao existir.
 */
export async function getExternalProfileScoreById(db: RoipDatabase, id: number) {
  const rows = await db
    .select()
    .from(externalProfileScores)
    .where(eq(externalProfileScores.id, id))
    .limit(1);
  return rows[0];
}

/**
 * Grava o cache do texto de IA Resumo com guarda de imutabilidade
 * (IS NULL): a primeira geracao persiste, as seguintes nao sobrescrevem.
 * Espelha `setIndividualProfileResumoCache`. Retorna linhas afetadas
 * (1 na primeira geracao; 0 nas seguintes ou em race perdida).
 */
export async function setExternalProfileResumoCache(
  db: RoipDatabase,
  id: number,
  resumoJson: unknown,
  resumoGeradoEm: Date,
): Promise<number> {
  const [result] = await db
    .update(externalProfileScores)
    .set({ resumoJson, resumoGeradoEm })
    .where(and(eq(externalProfileScores.id, id), isNull(externalProfileScores.resumoJson)));
  return result.affectedRows;
}

/**
 * Grava o cache do texto de IA Expandido com a mesma guarda de
 * imutabilidade sobre `expandidoJson`. Retorna linhas afetadas.
 */
export async function setExternalProfileExpandidoCache(
  db: RoipDatabase,
  id: number,
  expandidoJson: unknown,
  expandidoGeradoEm: Date,
): Promise<number> {
  const [result] = await db
    .update(externalProfileScores)
    .set({ expandidoJson, expandidoGeradoEm })
    .where(and(eq(externalProfileScores.id, id), isNull(externalProfileScores.expandidoJson)));
  return result.affectedRows;
}

/**
 * Remove um score externo pelo `id`. Somente para teardown de testes.
 * Retorna o numero de linhas afetadas.
 */
export async function deleteExternalProfileScoreById(
  db: RoipDatabase,
  id: number,
): Promise<number> {
  const [result] = await db.delete(externalProfileScores).where(eq(externalProfileScores.id, id));
  return result.affectedRows;
}
