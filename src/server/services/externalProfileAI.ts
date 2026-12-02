// ROIP APP 9BOX — motor de textos de IA do Perfil Individual EXTERNO
// (ME-D4a). Projeto paralelo ao `individualProfileAI` interno.
//
// REUSA, por import, as pecas puras e canonicas do motor interno, sem
// tocar uma linha delas: a composicao do user prompt
// (`composeIndividualProfileUserPrompt`), o system prompt
// (`INDIVIDUAL_PROFILE_SYSTEM_PROMPT`), as constantes de maxTokens e
// temperatura, e o wrapper `claudeCall` (Facade DI). A orquestracao, a
// carga do contexto e a persistencia sao proprias do silo
// (externalProfileScores), porque a persistencia interna e acoplada a
// `individualProfileScores`/tenant. Mesma receita, projeto paralelo.
//
// Identificacao externa (decisao ME-D4a): o participante externo nao tem
// empresa nem hierarquia. A identificacao leva o nome; cargo,
// departamento e lider ficam vazios e o nivel hierarquico e neutro
// (`tatico`). O perfil e comportamental e nao depende disso; o PDF sai
// "sem empresa", como manda o item 2.15.
//
// Geracao uma vez (cache imutavel com guarda IS NULL): disparada
// fire-and-forget apos o submit consistente. O PDF (ME-D4b) e regenerado
// sob demanda a partir deste cache.
//
// RV-13: `runExternalProfileAIGeneration`, `DEFAULT_EXTERNAL_PROFILE_REPORT`
//   e `ExternalProfileReportFacade` consumidos pelo submit externo e pelos
//   testes. RV-12: zero SQL cru. RV-14: 1 statement por linha, 100 colunas.

import type { RoipDatabase } from '../../db/client';
import {
  DEFAULT_CLAUDE_CALL_FACADE,
  type ClaudeCallFacade,
  type ClaudeCallSurface,
} from './claudeCall';
import {
  composeIndividualProfileUserPrompt,
  INDIVIDUAL_PROFILE_AI_MAX_TOKENS,
  INDIVIDUAL_PROFILE_AI_TEMPERATURE,
  type IndividualProfileAIFormato,
  type IndividualProfileAIPayloadContext,
} from './individualProfileAI';
import { INDIVIDUAL_PROFILE_SYSTEM_PROMPT } from './individualProfileSystemPrompt';
import { getExternalProfileAssessmentById } from './externalProfileAssessments';
import { getExternalProfileParticipantById } from './externalProfileParticipants';
import {
  getExternalProfileScoreByAssessment,
  getExternalProfileScoreById,
  setExternalProfileExpandidoCache,
  setExternalProfileResumoCache,
} from './externalProfileScores';

const EXTERNAL_AI_TIMEOUT_MS = 120_000;
const NIVEL_HIERARQUICO_NEUTRO = 'tatico' as const;

/** Tipo do segundo parametro do compose (ScoresRow interno, nao exportado). */
type ComposeScores = Parameters<typeof composeIndividualProfileUserPrompt>[1];

/** Dependencias injetaveis do motor externo (DI, espelha o interno). */
export interface ExternalProfileAIDeps {
  db: RoipDatabase;
  claudeCallFacade: ClaudeCallFacade;
  systemPrompt?: string;
  now?: () => Date;
}

/** Resultado discriminado de UMA superficie (resumo ou expandido). */
type ExternalProfileAIOutcome =
  | { kind: 'ok'; formato: IndividualProfileAIFormato; affectedRows: number }
  | { kind: 'skipped_locked'; formato: IndividualProfileAIFormato }
  | { kind: 'skipped_already_cached'; formato: IndividualProfileAIFormato }
  | { kind: 'skipped_score_not_found'; formato: IndividualProfileAIFormato }
  | { kind: 'skipped_confiabilidade_baixa'; formato: IndividualProfileAIFormato }
  | {
      kind: 'failed_claude';
      formato: IndividualProfileAIFormato;
      status: 'falha_timeout' | 'falha_4xx' | 'falha_5xx' | 'falha_json';
      message: string;
    };

// Lock in-memory proprio do silo (namespace separado do motor interno,
// para nao colidir com ids de individualProfileScores no mapa interno).
const locks = new Map<string, number>();
const LOCK_TTL_MS = 90_000;

function lockKey(externalScoreId: number, formato: IndividualProfileAIFormato): string {
  return `${externalScoreId}:${formato}`;
}

function tryAcquireExternalLock(
  externalScoreId: number,
  formato: IndividualProfileAIFormato,
  nowMs: number,
): boolean {
  const key = lockKey(externalScoreId, formato);
  const until = locks.get(key);
  if (until !== undefined && until > nowMs) {
    return false;
  }
  locks.set(key, nowMs + LOCK_TTL_MS);
  return true;
}

function releaseExternalLock(externalScoreId: number, formato: IndividualProfileAIFormato): void {
  locks.delete(lockKey(externalScoreId, formato));
}

function toYmd(d: Date | null): string {
  if (d === null || Number.isNaN(d.getTime())) return '';
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * Executa a geracao de UMA superficie do texto de IA para um score
 * externo. Nao lanca; devolve outcome discriminado. Espelha o fluxo
 * interno (lock, checa cache, carrega contexto, compoe, chama IA,
 * persiste com guarda IS NULL), sobre as tabelas do silo.
 */
export async function runExternalProfileAIGeneration(
  deps: ExternalProfileAIDeps,
  args: { externalScoreId: number; formato: IndividualProfileAIFormato },
): Promise<ExternalProfileAIOutcome> {
  const now = deps.now ?? ((): Date => new Date());
  const systemPrompt = deps.systemPrompt ?? INDIVIDUAL_PROFILE_SYSTEM_PROMPT;
  const { externalScoreId, formato } = args;

  if (!tryAcquireExternalLock(externalScoreId, formato, now().getTime())) {
    return { kind: 'skipped_locked', formato };
  }

  try {
    const score = await getExternalProfileScoreById(deps.db, externalScoreId);
    if (!score) {
      return { kind: 'skipped_score_not_found', formato };
    }
    const alvo = formato === 'resumo' ? score.resumoJson : score.expandidoJson;
    if (alvo !== null && alvo !== undefined) {
      return { kind: 'skipped_already_cached', formato };
    }

    const assessment = await getExternalProfileAssessmentById(deps.db, score.externalAssessmentId);
    const participant = await getExternalProfileParticipantById(deps.db, score.participantId);
    const nivel = assessment?.confiabilidadeNivel ?? null;
    if (nivel !== 'alta' && nivel !== 'moderada') {
      return { kind: 'skipped_confiabilidade_baixa', formato };
    }

    const context: IndividualProfileAIPayloadContext = {
      identificacao: {
        nome: participant?.nomeCompleto ?? 'Participante',
        cargo: '',
        nivel_hierarquico: NIVEL_HIERARQUICO_NEUTRO,
        departamento: '',
        lider_direto: '',
        data_aplicacao: toYmd(assessment?.enviadoEm ?? null),
      },
      confiabilidade: {
        nivel,
        indices_com_alerta: [],
        dimensoes_afetadas: [],
      },
    };

    const scoresParaPrompt = {
      companyId: 0,
      userType: 'employee',
      userId: 0,
      tentativa: 1,
      perfilComportamental: score.perfilComportamental,
      vetorDominante: score.vetorDominante,
      vetorSustentacao: score.vetorSustentacao,
      vetorNegligenciado: score.vetorNegligenciado,
      top3Assinatura: score.top3Assinatura,
      flags: score.flags,
      post_assert: score.post_assert,
      post_tarefas: score.post_tarefas,
      post_pessoas: score.post_pessoas,
      post_pressao: score.post_pressao,
      est_abert: score.est_abert,
      est_disc: score.est_disc,
      est_ext: score.est_ext,
      est_amab: score.est_amab,
      est_estab: score.est_estab,
      mot_maestria: score.mot_maestria,
      mot_lideranca: score.mot_lideranca,
      mot_autonomia: score.mot_autonomia,
      mot_seguranca: score.mot_seguranca,
      mot_proposito: score.mot_proposito,
      equ_autocons: score.equ_autocons,
      equ_autogest: score.equ_autogest,
      equ_leitura: score.equ_leitura,
      equ_influencia: score.equ_influencia,
      equ_indice: score.equ_indice,
      ass_sabed: score.ass_sabed,
      ass_coragem: score.ass_coragem,
      ass_humanid: score.ass_humanid,
      ass_justica: score.ass_justica,
      ass_temper: score.ass_temper,
      ass_transc: score.ass_transc,
      resumoJson: null,
      expandidoJson: null,
    } as unknown as ComposeScores;

    const userPrompt = composeIndividualProfileUserPrompt(context, scoresParaPrompt, formato);
    const surface: ClaudeCallSurface =
      formato === 'resumo' ? 'individualProfile_resumo' : 'individualProfile_expandido';

    const result = await deps.claudeCallFacade.claudeCall({
      systemPrompt,
      userPrompt,
      maxTokens: INDIVIDUAL_PROFILE_AI_MAX_TOKENS,
      temperature: INDIVIDUAL_PROFILE_AI_TEMPERATURE,
      jsonExpected: true,
      timeoutMs: EXTERNAL_AI_TIMEOUT_MS,
      telemetry: {
        companyId: 0,
        surface,
        userId: score.participantId,
        userType: 'employee',
      },
    });

    if (!result.ok) {
      return { kind: 'failed_claude', formato, status: result.status, message: result.message };
    }

    const generatedAt = now();
    const affectedRows =
      formato === 'resumo'
        ? await setExternalProfileResumoCache(
            deps.db,
            externalScoreId,
            result.parsedJson,
            generatedAt,
          )
        : await setExternalProfileExpandidoCache(
            deps.db,
            externalScoreId,
            result.parsedJson,
            generatedAt,
          );
    return { kind: 'ok', formato, affectedRows };
  } finally {
    releaseExternalLock(externalScoreId, formato);
  }
}

/**
 * Facade fire-and-forget consumida pelo submit externo. Recebe o
 * `externalAssessmentId` (o submit ja o tem) e resolve o score
 * internamente, para o route nao depender dos getters do silo.
 */
export interface ExternalProfileReportFacade {
  triggerExternalProfileReport: (externalAssessmentId: number) => Promise<void>;
}

/**
 * Facade default: resolve o score da tentativa e gera resumo e
 * expandido, fire-and-forget. Erros sao engolidos (o submit nunca falha
 * por causa da IA; o cache fica NULL e uma regeneracao futura — ME-D4b —
 * resolve). Usa o `claudeCall` real.
 */
export function createDefaultExternalProfileReport(db: RoipDatabase): ExternalProfileReportFacade {
  return {
    triggerExternalProfileReport: async (externalAssessmentId: number): Promise<void> => {
      const score = await getExternalProfileScoreByAssessment(db, externalAssessmentId);
      if (!score) return;
      const deps: ExternalProfileAIDeps = {
        db,
        claudeCallFacade: DEFAULT_CLAUDE_CALL_FACADE,
      };
      await runExternalProfileAIGeneration(deps, { externalScoreId: score.id, formato: 'resumo' });
      await runExternalProfileAIGeneration(deps, {
        externalScoreId: score.id,
        formato: 'expandido',
      });
    },
  };
}

/** No-op canonico (testes que nao exercitam a IA injetam este). */
export const DEFAULT_EXTERNAL_PROFILE_REPORT: ExternalProfileReportFacade = {
  triggerExternalProfileReport: (): Promise<void> => Promise.resolve(),
};
