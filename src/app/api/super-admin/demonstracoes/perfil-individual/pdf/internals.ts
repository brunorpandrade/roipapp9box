// ROIP APP 9BOX — internals irmao de
// `super-admin/demonstracoes/perfil-individual/pdf/route.ts` (ME-D5b,
// padrao S366).
//
// Download do PDF do Perfil Individual externo pela superficie do Super
// Admin (modal do dashboard). Regenera sob demanda a partir do cache de
// IA (sem armazenar o binario, item 2.15), reusando a mesma orquestracao
// do download externo (`prepareExternalProfilePdfHtml`). A diferenca
// canonica em relacao a `/api/demo/perfil-individual/pdf` e a
// autenticacao: aqui por sessao de Super Admin (a rota faz o guard) e o
// `participantId` vem do corpo, nao de token externo.
//
// DI propria da rota (hooks de teste): cliente DB, relogio, renderizador
// e o "ensure" dos textos de IA. Facades-padrao reusados do silo.
//
// RV-13: `getSaPdfDbClient`, `getSaPdfNow`, `getSaPdfRenderer`,
//   `getSaPdfEnsure` consumidos por `./route.ts`; `__setSaPdf*` pelos
//   testes de integracao.

import { createDbClient, type RoipDatabase, type RoipDbClient } from '../../../../../../db/client';
import { resolveDatabaseUrl } from '../../../../../../lib/db/resolveDatabaseUrl';
import {
  DEFAULT_PDF_RENDERER_FACADE,
  type PdfRendererFacade,
} from '../../../../../../server/services/pdfRenderer';
import { DEFAULT_CLAUDE_CALL_FACADE } from '../../../../../../server/services/claudeCall';
import {
  runExternalProfileAIGeneration,
  type ExternalProfileAIDeps,
} from '../../../../../../server/services/externalProfileAI';

/** Garante o texto de IA Expandido em cache (gera se NULL). */
export interface SaPdfEnsureFacade {
  ensureExpandido: (db: RoipDatabase, externalScoreId: number) => Promise<void>;
}

const DEFAULT_SA_PDF_ENSURE: SaPdfEnsureFacade = {
  ensureExpandido: async (db: RoipDatabase, externalScoreId: number): Promise<void> => {
    const deps: ExternalProfileAIDeps = { db, claudeCallFacade: DEFAULT_CLAUDE_CALL_FACADE };
    await runExternalProfileAIGeneration(deps, { externalScoreId, formato: 'expandido' });
  },
};

let dbClient: RoipDbClient | null = null;

export function getSaPdfDbClient(): RoipDbClient {
  if (dbClient === null) {
    dbClient = createDbClient(resolveDatabaseUrl());
  }
  return dbClient;
}

export function __setSaPdfDbClient(next: RoipDbClient | null): void {
  dbClient = next;
}

let nowFn: () => Date = () => new Date();

export function getSaPdfNow(): () => Date {
  return nowFn;
}

export function __setSaPdfNow(next: (() => Date) | null): void {
  nowFn = next ?? (() => new Date());
}

let pdfRenderer: PdfRendererFacade = DEFAULT_PDF_RENDERER_FACADE;

export function getSaPdfRenderer(): PdfRendererFacade {
  return pdfRenderer;
}

export function __setSaPdfRenderer(next: PdfRendererFacade | null): void {
  pdfRenderer = next ?? DEFAULT_PDF_RENDERER_FACADE;
}

let ensureTexts: SaPdfEnsureFacade = DEFAULT_SA_PDF_ENSURE;

export function getSaPdfEnsure(): SaPdfEnsureFacade {
  return ensureTexts;
}

export function __setSaPdfEnsure(next: SaPdfEnsureFacade | null): void {
  ensureTexts = next ?? DEFAULT_SA_PDF_ENSURE;
}
