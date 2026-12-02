// ROIP APP 9BOX — internals irmao de
// `/api/demo/perfil-individual/submit/route.ts` (ME-D3a, padrao S366).
//
// Portal EXTERNO do Perfil Individual. Aciona o motor externo sobre a
// tentativa do silo e ramifica consistente vs inconsistente. Projeto
// paralelo ao `/api/portal/submit-profile-assessment`: mesmo contrato de
// resultado, sem companyId/titular, com motor externo injetavel (DI).
//
// Nao ha rate limit dedicado: o `/start` (external-profile-start, 10/15min
// por IP) ja limita quantas tentativas um IP cria, logo quantas vezes o
// motor roda. O silo e 1:1 participante/tentativa e o submit e idempotente
// por status (segundo submit retorna 409 sem acionar o motor).
//
// `todosOs80Presentes` e `todosOs10BlocosConcluidos` sao funcoes puras
// replicadas do padrao interno (duplicacao autorizada do silo), reusando
// `itemKey`, `NUM_ITENS_TOTAL` e `NUM_BLOCOS_TOTAL` do motor.
//
// RV-13: cada export tem chamador:
// - `MSG_*`, helpers de completude, `getDbClient`, `getNowFn`,
//   `getExternalSubmitEngine`, `SubmitExternalSuccess` consumidos por
//   `./route.ts`.
// - `__set*` consumidos pelo teste de integracao do submit externo.

import { createDbClient, type RoipDatabase, type RoipDbClient } from '../../../../../db/client';
import { resolveDatabaseUrl } from '../../../../../lib/db/resolveDatabaseUrl';
import {
  itemKey,
  NUM_BLOCOS_TOTAL,
  NUM_ITENS_TOTAL,
} from '../../../../../server/services/individualProfileEngine';
import {
  DEFAULT_EXTERNAL_PROFILE_ENGINE,
  type ExternalProfileEngineFacade,
  type ExternalProfileEngineMotivo,
} from '../../../../../server/services/externalProfileEngine';
import {
  createDefaultExternalProfileReport,
  type ExternalProfileReportFacade,
} from '../../../../../server/services/externalProfileAI';

// Mensagens canonicas.
export const MSG_MISSING_TOKEN = 'Sessão ausente.';
export const MSG_INVALID_TOKEN = 'Sessão inválida. Faça a identificação novamente.';
export const MSG_EXPIRED_TOKEN = 'Sessão expirada. Faça a identificação novamente.';
export const MSG_BODY_MALFORMED = 'Requisição malformada.';
export const MSG_ASSESSMENT_NAO_ENCONTRADO = 'Tentativa não encontrada.';
export const MSG_ASSESSMENT_TITULAR_MISMATCH = 'Tentativa não pertence a esta sessão.';
export const MSG_ASSESSMENT_JA_ENVIADA = 'Este teste já foi enviado.';
export const MSG_ASSESSMENT_INCOMPLETO =
  'Todos os 10 blocos precisam estar concluídos antes do envio.';
export const MSG_UNEXPECTED = 'Erro ao processar o envio do questionário.';

/** Valida que os 80 itens estao presentes no record de respostas. */
export function todosOs80Presentes(respostas: Record<string, unknown>): boolean {
  for (let item = 1; item <= NUM_ITENS_TOTAL; item += 1) {
    if (!(itemKey(item) in respostas)) return false;
  }
  return true;
}

/** Valida que os 10 blocos foram concluidos (`blocosCompletos` cobre [1..10]). */
export function todosOs10BlocosConcluidos(blocosCompletos: readonly number[]): boolean {
  const set = new Set(blocosCompletos);
  for (let b = 1; b <= NUM_BLOCOS_TOTAL; b += 1) {
    if (!set.has(b)) return false;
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
export function __setExternalSubmitDbClient(next: RoipDbClient | null): void {
  dbClient = next;
}

// Relogio injetavel.
let nowFn: () => Date = () => new Date();

export function getNowFn(): () => Date {
  return nowFn;
}

/** Hook interno para testes. */
export function __setExternalSubmitNow(next: (() => Date) | null): void {
  nowFn = next ?? (() => new Date());
}

// Motor externo injetavel (DI — espelha o submit interno).
let engine: ExternalProfileEngineFacade = DEFAULT_EXTERNAL_PROFILE_ENGINE;

export function getExternalSubmitEngine(): ExternalProfileEngineFacade {
  return engine;
}

/** Hook interno para testes. `null` restaura o motor default. */
export function __setExternalSubmitEngine(next: ExternalProfileEngineFacade | null): void {
  engine = next ?? DEFAULT_EXTERNAL_PROFILE_ENGINE;
}

// Factory da Facade de geracao de textos de IA (DI, espelha o
// `reportGenerationFactory` interno). Resolve a Facade por request com o
// `db` corrente. Default: motor real (fire-and-forget). Testes injetam
// um factory que devolve spy/no-op.
let reportFactory: (db: RoipDatabase) => ExternalProfileReportFacade =
  createDefaultExternalProfileReport;

export function getExternalReportFactory(): (db: RoipDatabase) => ExternalProfileReportFacade {
  return reportFactory;
}

/** Hook interno para testes. `null` restaura o factory default. */
export function __setExternalReportFactory(
  next: ((db: RoipDatabase) => ExternalProfileReportFacade) | null,
): void {
  reportFactory = next ?? createDefaultExternalProfileReport;
}

/** Corpo canonico 200 do submit externo. */
export interface SubmitExternalSuccess {
  participantId: number;
  assessmentId: number;
  motivo: ExternalProfileEngineMotivo;
  status: 'enviado' | 'inconsistente';
  confiabilidadeNivel: 'alta' | 'moderada' | 'baixa';
  ia_att: number;
  ia_soc: number;
  ia_acq: number;
  ia_cons: number;
  ia_ext: number;
  enviadoEm: string;
}
