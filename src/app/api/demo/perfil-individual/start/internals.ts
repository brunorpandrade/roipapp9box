// ROIP APP 9BOX — internals irmao de
// `/api/demo/perfil-individual/start/route.ts` (ME-D2, padrao S366).
//
// EMENDA CANONICA ME-D2 (Opcao A): entrada do portal externo do Perfil
// Individual. Route Handler Next 15 so exporta HTTP; constantes de
// mensagem, dbClient e RateLimiter vivem aqui.
//
// RV-13: cada export tem chamador:
// - `MSG_*`, `getDbClient`, `getRateLimiter` consumidos por `./route.ts`.
// - `__setExternalProfileStartDbClient` consumido pelo teste de
//   integracao da entrada externa.

import { createDbClient, type RoipDbClient } from '../../../../../db/client';
import { resolveDatabaseUrl } from '../../../../../lib/db/resolveDatabaseUrl';
import { createRateLimiter, type RateLimiter } from '../../../../../server/auth/rateLimit';

// Mensagens canonicas da entrada externa.
export const MSG_INVALID_NAME = 'Informe seu nome completo.';
export const MSG_INVALID_EMAIL = 'Informe um e-mail válido.';
export const MSG_CONSENT_REQUIRED = 'É necessário aceitar o termo para continuar.';
export const MSG_RATE_LIMIT = 'Muitas tentativas. Tente novamente em alguns minutos.';
// Portal desligado pelo Super Admin (toggle do link, ME-D5). Recusa novo
// inicio; quem ja tem token valido em andamento nao e afetado.
export const MSG_PORTAL_INATIVO =
  'Este link não está disponível no momento. Fale com quem enviou o convite.';

// Slug do instrumento para o gate do estado do link (espelha o registry).
export const PORTAL_SLUG = 'perfil-individual';

// Instancia propria do RateLimiter (S041). Reutilizada entre requests no
// mesmo processo Node.js.
const rateLimiter: RateLimiter = createRateLimiter();

export function getRateLimiter(): RateLimiter {
  return rateLimiter;
}

// Cliente DB sob demanda (Node runtime — mysql2/promise).
let dbClient: RoipDbClient | null = null;

export function getDbClient(): RoipDbClient {
  if (dbClient === null) {
    dbClient = createDbClient(resolveDatabaseUrl());
  }
  return dbClient;
}

/** Hook interno para testes de integracao substituirem o client. */
export function __setExternalProfileStartDbClient(next: RoipDbClient | null): void {
  dbClient = next;
}
