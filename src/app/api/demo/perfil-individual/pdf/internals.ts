// ROIP APP 9BOX — internals irmao de
// `/api/demo/perfil-individual/pdf/route.ts` (ME-D4b, padrao S366).
//
// Download do PDF do Perfil Individual EXTERNO. Regenera o PDF sob
// demanda a partir do cache de IA (sem armazenar o binario, item 2.15).
// DI: cliente DB, relogio, renderizador de PDF e o "ensure" dos textos de
// IA (gera o expandido se o cache estiver NULL — resiliencia caso a
// geracao fire-and-forget do submit tenha falhado).
//
// RV-13: `MSG_*`, `getDbClient`, `getNowFn`, `getPdfRenderer`,
//   `getEnsureExternalTexts` consumidos por `./route.ts`; `__set*` pelos
//   testes.

import { createDbClient, type RoipDatabase, type RoipDbClient } from '../../../../../db/client';
import { resolveDatabaseUrl } from '../../../../../lib/db/resolveDatabaseUrl';
import {
  DEFAULT_PDF_RENDERER_FACADE,
  type PdfRendererFacade,
} from '../../../../../server/services/pdfRenderer';
import { DEFAULT_CLAUDE_CALL_FACADE } from '../../../../../server/services/claudeCall';
import { runExternalProfileAIGeneration } from '../../../../../server/services/externalProfileAI';

export const MSG_MISSING_TOKEN = 'Sessão ausente.';
export const MSG_INVALID_TOKEN = 'Sessão inválida. Faça a identificação novamente.';
export const MSG_EXPIRED_TOKEN = 'Sessão expirada. Faça a identificação novamente.';
export const MSG_BODY_MALFORMED = 'Requisição malformada.';
export const MSG_NAO_DISPONIVEL = 'Perfil ainda não disponível para este participante.';
export const MSG_EM_PROCESSAMENTO =
  'Seu relatório ainda está sendo gerado. Tente novamente em instantes.';
export const MSG_UNEXPECTED = 'Erro ao gerar o PDF.';

/** Garante o texto de IA Expandido em cache (gera se NULL). */
export interface EnsureExternalTextsFacade {
  ensureExpandido: (db: RoipDatabase, externalScoreId: number) => Promise<void>;
}

const DEFAULT_ENSURE_EXTERNAL_TEXTS: EnsureExternalTextsFacade = {
  ensureExpandido: async (db: RoipDatabase, externalScoreId: number): Promise<void> => {
    await runExternalProfileAIGeneration(
      { db, claudeCallFacade: DEFAULT_CLAUDE_CALL_FACADE },
      { externalScoreId, formato: 'expandido' },
    );
  },
};

let dbClient: RoipDbClient | null = null;

export function getDbClient(): RoipDbClient {
  if (dbClient === null) {
    dbClient = createDbClient(resolveDatabaseUrl());
  }
  return dbClient;
}

export function __setExternalPdfDbClient(next: RoipDbClient | null): void {
  dbClient = next;
}

let nowFn: () => Date = () => new Date();

export function getNowFn(): () => Date {
  return nowFn;
}

export function __setExternalPdfNow(next: (() => Date) | null): void {
  nowFn = next ?? (() => new Date());
}

let pdfRenderer: PdfRendererFacade = DEFAULT_PDF_RENDERER_FACADE;

export function getPdfRenderer(): PdfRendererFacade {
  return pdfRenderer;
}

export function __setExternalPdfRenderer(next: PdfRendererFacade | null): void {
  pdfRenderer = next ?? DEFAULT_PDF_RENDERER_FACADE;
}

let ensureTexts: EnsureExternalTextsFacade = DEFAULT_ENSURE_EXTERNAL_TEXTS;

export function getEnsureExternalTexts(): EnsureExternalTextsFacade {
  return ensureTexts;
}

export function __setEnsureExternalTexts(next: EnsureExternalTextsFacade | null): void {
  ensureTexts = next ?? DEFAULT_ENSURE_EXTERNAL_TEXTS;
}
