// ROIP APP 9BOX — internals irmao de
// `/api/demo/perfil-individual/save-block/route.ts` (ME-D3a, padrao S366).
//
// Portal EXTERNO do Perfil Individual. Escreve o progresso de UM bloco de
// 8 itens no silo (externalProfileAssessments). Projeto paralelo ao
// `/api/portal/save-profile-block`: mesma semantica de merge + janela de
// volta unica, sem companyId (guard por participantId do token).
//
// A completude do bloco (`bloqueEstaCompleto`) e uma funcao pura
// replicada do padrao interno (duplicacao autorizada do silo), reusando
// `itemKey` e `NUM_ITENS_POR_BLOCO` do motor (sem copia de calculo).
//
// RV-13: cada export tem chamador:
// - `MSG_*`, `bloqueEstaCompleto`, `getDbClient`, `getNowFn`,
//   `SaveExternalBlockSuccess` consumidos por `./route.ts`.
// - `__set*` consumidos pelo teste de integracao do save-block externo.

import { createDbClient, type RoipDbClient } from '../../../../../db/client';
import { resolveDatabaseUrl } from '../../../../../lib/db/resolveDatabaseUrl';
import {
  itemKey,
  NUM_ITENS_POR_BLOCO,
} from '../../../../../server/services/individualProfileEngine';

// Mensagens canonicas.
export const MSG_MISSING_TOKEN = 'Sessão ausente.';
export const MSG_INVALID_TOKEN = 'Sessão inválida. Faça a identificação novamente.';
export const MSG_EXPIRED_TOKEN = 'Sessão expirada. Faça a identificação novamente.';
export const MSG_BODY_MALFORMED = 'Requisição malformada.';
export const MSG_BLOCO_FORA_DE_RANGE = 'Bloco fora do intervalo válido.';
export const MSG_BLOCO_INCOMPLETO = 'Responda os 8 itens do bloco antes de avançar.';
export const MSG_BLOCO_JA_COMPLETO_TRAVADO = 'Este bloco já foi concluído e está travado.';
export const MSG_ASSESSMENT_NAO_ENCONTRADO = 'Tentativa não encontrada.';
export const MSG_ASSESSMENT_TITULAR_MISMATCH = 'Tentativa não pertence a esta sessão.';
export const MSG_ASSESSMENT_NAO_EM_ANDAMENTO = 'Esta tentativa não está mais em andamento.';
export const MSG_UNEXPECTED = 'Erro ao salvar o bloco.';

/**
 * Verifica que os 8 itens do `bloco` (1..10) estao presentes no record de
 * respostas do bloco. Itens do bloco X: (X-1)*8+1 .. X*8. Funcao pura.
 */
export function bloqueEstaCompleto(
  bloco: number,
  respostas: Record<string, string | number>,
): boolean {
  const primeiro = (bloco - 1) * NUM_ITENS_POR_BLOCO + 1;
  for (let i = 0; i < NUM_ITENS_POR_BLOCO; i += 1) {
    const chave = itemKey(primeiro + i);
    const v = respostas[chave];
    if (v === undefined || v === null) return false;
  }
  return true;
}

// Cliente DB sob demanda.
let dbClient: RoipDbClient | null = null;

export function getDbClient(): RoipDbClient {
  if (dbClient === null) {
    dbClient = createDbClient(resolveDatabaseUrl());
  }
  return dbClient;
}

/** Hook interno para testes. */
export function __setExternalSaveBlockDbClient(next: RoipDbClient | null): void {
  dbClient = next;
}

// Relogio injetavel.
let nowFn: () => Date = () => new Date();

export function getNowFn(): () => Date {
  return nowFn;
}

/** Hook interno para testes. */
export function __setExternalSaveBlockNow(next: (() => Date) | null): void {
  nowFn = next ?? (() => new Date());
}

/** Corpo canonico 200 de `save-block` externo. */
export interface SaveExternalBlockSuccess {
  participantId: number;
  assessmentId: number;
  blocoAtual: number;
  blocosCompletos: readonly number[];
  totalBlocos: number;
}
