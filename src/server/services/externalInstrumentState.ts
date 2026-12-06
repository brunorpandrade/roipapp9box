// ROIP APP 9BOX — service do silo externo: estado operacional por
// instrumento da secao Demonstracoes (ME-D5). Hoje guarda apenas o link
// ativo/inativo do Perfil Individual externo, por `slug`. Isolamento B1:
// sem companyId e sem FK. Projeto paralelo a plataforma; nao toca nenhum
// service interno.
//
// Semantica do default: a ausencia de linha para um slug significa
// ATIVO. `getExternalInstrumentAtivo` devolve true quando nao ha linha,
// e `setExternalInstrumentAtivo` materializa a linha no primeiro toggle
// (upsert por slug). Assim o portal nasce aberto e so fica fechado apos
// um desligamento explicito do Super Admin.
//
// RV-13: cada export tem chamador real na mesma ME:
// - `getExternalInstrumentAtivo` consumido pelo endpoint de overview, pelo
//   gate do /start externo e pelo teste de integracao.
// - `setExternalInstrumentAtivo` consumido pelo endpoint de toggle do link
//   e pelo teste de integracao.
// RV-12: 100% Drizzle tipado. RV-14: 1 statement por linha, 100 colunas.

import { eq } from 'drizzle-orm';

import type { RoipDatabase } from '../../db/client';
import { externalInstrumentState } from '../../db/schema/tables';

/**
 * Le o estado ativo/inativo de um instrumento externo pelo slug. Default
 * ativo: sem linha persistida, devolve `true`. So devolve `false` quando
 * existe linha e `ativo = false`.
 */
export async function getExternalInstrumentAtivo(db: RoipDatabase, slug: string): Promise<boolean> {
  const rows = await db
    .select({ ativo: externalInstrumentState.ativo })
    .from(externalInstrumentState)
    .where(eq(externalInstrumentState.slug, slug))
    .limit(1);
  const row = rows[0];
  if (row === undefined) {
    return true;
  }
  return row.ativo;
}

/**
 * Define o estado ativo/inativo de um instrumento externo. Materializa a
 * linha no primeiro toggle (INSERT) e atualiza nos seguintes (UPDATE por
 * slug unico). Retorna o estado efetivo apos a operacao.
 */
export async function setExternalInstrumentAtivo(
  db: RoipDatabase,
  slug: string,
  ativo: boolean,
): Promise<boolean> {
  const rows = await db
    .select({ id: externalInstrumentState.id })
    .from(externalInstrumentState)
    .where(eq(externalInstrumentState.slug, slug))
    .limit(1);
  const existente = rows[0];
  if (existente === undefined) {
    await db.insert(externalInstrumentState).values({ slug, ativo });
    return ativo;
  }
  await db
    .update(externalInstrumentState)
    .set({ ativo })
    .where(eq(externalInstrumentState.slug, slug));
  return ativo;
}
