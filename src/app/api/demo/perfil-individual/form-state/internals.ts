// ROIP APP 9BOX — internals irmao de
// `/api/demo/perfil-individual/form-state/route.ts` (ME-D3a, padrao S366).
//
// Portal EXTERNO do Perfil Individual (secao Demonstracoes). Route Handler
// Next 15 so exporta HTTP; constantes de mensagem, dbClient, relogio,
// hooks de teste e o tipo de retorno vivem aqui. Isolamento B1: nada de
// companyId/titular — a sessao e por `externalProfileToken` (participantId).
//
// RV-13: cada export tem chamador:
// - `MSG_*`, `getDbClient`, `getNowFn`, `ExternalFormStateSuccess`
//   consumidos por `./route.ts`.
// - `__set*` consumidos pelo teste de integracao do form-state externo.

import { createDbClient, type RoipDbClient } from '../../../../../db/client';
import { resolveDatabaseUrl } from '../../../../../lib/db/resolveDatabaseUrl';

// Mensagens canonicas (paralelas ao portal interno).
export const MSG_MISSING_TOKEN = 'Sessão ausente.';
export const MSG_INVALID_TOKEN = 'Sessão inválida. Faça a identificação novamente.';
export const MSG_EXPIRED_TOKEN = 'Sessão expirada. Faça a identificação novamente.';
export const MSG_BODY_MALFORMED = 'Requisição malformada.';
export const MSG_UNEXPECTED = 'Erro ao ler o estado do questionário.';
export const MSG_JA_RESPONDIDO =
  'Este teste já foi respondido. Para refazer, inicie um novo pelo link.';

// Cliente DB sob demanda.
let dbClient: RoipDbClient | null = null;

export function getDbClient(): RoipDbClient {
  if (dbClient === null) {
    dbClient = createDbClient(resolveDatabaseUrl());
  }
  return dbClient;
}

/** Hook interno para testes de integracao substituirem o client. */
export function __setExternalFormStateDbClient(next: RoipDbClient | null): void {
  dbClient = next;
}

// Relogio injetavel.
let nowFn: () => Date = () => new Date();

export function getNowFn(): () => Date {
  return nowFn;
}

/** Hook interno para testes. */
export function __setExternalFormStateNow(next: (() => Date) | null): void {
  nowFn = next ?? (() => new Date());
}

/** Corpo canonico 200 de `form-state` externo. */
export interface ExternalFormStateSuccess {
  participantId: number;
  assessmentId: number;
  blocoAtual: number;
  blocosCompletos: readonly number[];
  respostas: Record<string, string | number>;
  totalBlocos: number;
  itensPorBloco: number;
}
