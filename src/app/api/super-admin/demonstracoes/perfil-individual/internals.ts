// ROIP APP 9BOX — internals compartilhado dos endpoints Super Admin do
// Perfil Individual externo na secao Demonstracoes (ME-D5, padrao S366).
//
// Os Route Handlers Next 15 (`overview/route.ts`, `link/route.ts`) so
// exportam HTTP; a constante de slug, o cliente de banco sob demanda e o
// hook de teste vivem aqui, num unico ponto para as duas rotas (evita
// duplicar o `getDbClient`). Projeto paralelo: le/escreve so o silo
// externo, autenticado por sessao de Super Admin nas rotas.
//
// Reexporta os services do silo que as rotas consomem, num ponto unico:
// mantem os imports de path longo (6x ../) aqui, em imports
// multi-especificador que o Prettier preserva quebrados (RV-14), e deixa
// as rotas importando de `../internals` com linhas curtas.
//
// RV-13: cada export tem chamador:
// - `DEMO_SLUG`, `getDemonstracoesDbClient` e os services reexportados
//   consumidos pelas duas rotas; `ExternalDashboardOverview` anota o
//   retorno no overview e no teste de integracao.
// - `__setDemonstracoesDbClient` consumido pelo teste de integracao.
// RV-14: 1 statement por linha, 100 colunas.

import { createDbClient, type RoipDbClient } from '../../../../../db/client';
import { resolveDatabaseUrl } from '../../../../../lib/db/resolveDatabaseUrl';
import {
  buildExternalProfileDashboardOverview,
  buildExternalProfileRespostasView,
  type ExternalDashboardOverview,
  type ExternalRespostasView,
} from '../../../../../server/services/externalProfileDashboard';
import {
  getExternalInstrumentAtivo,
  setExternalInstrumentAtivo,
} from '../../../../../server/services/externalInstrumentState';

export { buildExternalProfileDashboardOverview, buildExternalProfileRespostasView };
export { getExternalInstrumentAtivo, setExternalInstrumentAtivo };
export type { ExternalDashboardOverview, ExternalRespostasView };

/** Slug canonico do instrumento (espelha o registry de Demonstracoes). */
export const DEMO_SLUG = 'perfil-individual';

let dbClient: RoipDbClient | null = null;

/** Cliente DB sob demanda (Node runtime — mysql2/promise). */
export function getDemonstracoesDbClient(): RoipDbClient {
  if (dbClient === null) {
    dbClient = createDbClient(resolveDatabaseUrl());
  }
  return dbClient;
}

/** Hook interno para testes de integracao substituirem o client. */
export function __setDemonstracoesDbClient(next: RoipDbClient | null): void {
  dbClient = next;
}
