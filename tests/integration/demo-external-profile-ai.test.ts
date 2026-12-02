// ROIP APP 9BOX — teste de integracao do motor de textos de IA do silo
// externo (ME-D4a). Contra MySQL real (`roip_test`). A chamada a IA e
// injetada por stub (ClaudeCallFacade DI): nenhuma API real e tocada.
//
// Cobre: geracao consistente persiste o cache (resumo e expandido) com
// guarda IS NULL (segunda geracao e skipped_already_cached);
// confiabilidade baixa nunca chama a IA; falha da IA preserva o cache
// NULL; e a Facade no-op default resolve sem efeito.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { inArray } from 'drizzle-orm';

import { closeDbClient, createDbClient, type RoipDbClient } from '../../src/db/client';
import {
  externalProfileAssessments,
  externalProfileParticipants,
  externalProfileScores,
} from '../../src/db/schema';
import type { ClaudeCallFacade, ClaudeCallResult } from '../../src/server/services/claudeCall';
import {
  DEFAULT_EXTERNAL_PROFILE_REPORT,
  runExternalProfileAIGeneration,
  type ExternalProfileAIDeps,
} from '../../src/server/services/externalProfileAI';
import {
  getExternalProfileScoreById,
  insertExternalProfileScore,
} from '../../src/server/services/externalProfileScores';

const TEST_URL =
  process.env.DATABASE_URL_TEST ?? 'mysql://root:roip_local_root@127.0.0.1:3306/roip_test';

const NOW_FIXO = new Date('2026-12-02T10:00:00Z');

let client: RoipDbClient;
const createdParticipantIds: number[] = [];

const okFacade: ClaudeCallFacade = {
  claudeCall: (): Promise<ClaudeCallResult> =>
    Promise.resolve({
      ok: true,
      content: '{"sintese":"texto de IA"}',
      parsedJson: { sintese: 'texto de IA' },
      telemetry: {},
    } as unknown as ClaudeCallResult),
};

const failFacade: ClaudeCallFacade = {
  claudeCall: (): Promise<ClaudeCallResult> =>
    Promise.resolve({
      ok: false,
      status: 'falha_5xx',
      message: 'erro simulado',
      telemetry: {},
    } as unknown as ClaudeCallResult),
};

beforeAll(async () => {
  client = createDbClient(TEST_URL);
});

afterAll(async () => {
  if (!client) return;
  if (createdParticipantIds.length > 0) {
    await client.db
      .delete(externalProfileScores)
      .where(inArray(externalProfileScores.participantId, createdParticipantIds));
    await client.db
      .delete(externalProfileAssessments)
      .where(inArray(externalProfileAssessments.participantId, createdParticipantIds));
    await client.db
      .delete(externalProfileParticipants)
      .where(inArray(externalProfileParticipants.id, createdParticipantIds));
  }
  await closeDbClient(client);
});

async function seedParticipante(email: string): Promise<number> {
  const [row] = await client.db
    .insert(externalProfileParticipants)
    .values({
      nomeCompleto: 'Participante Externo',
      email,
      consentVersion: '1.0',
      consentAceitoEm: NOW_FIXO,
    })
    .$returningId();
  const id = row!.id;
  createdParticipantIds.push(id);
  return id;
}

async function seedAssessment(
  participantId: number,
  nivel: 'alta' | 'moderada' | 'baixa',
): Promise<number> {
  const [row] = await client.db
    .insert(externalProfileAssessments)
    .values({
      participantId,
      status: nivel === 'baixa' ? 'inconsistente' : 'enviado',
      blocoAtual: 10,
      blocosCompletos: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
      respostas: {},
      confiabilidadeNivel: nivel,
      enviadoEm: NOW_FIXO,
      calculadoEm: NOW_FIXO,
      createdAt: NOW_FIXO,
      updatedAt: NOW_FIXO,
    })
    .$returningId();
  return row!.id;
}

async function seedScore(externalAssessmentId: number, participantId: number): Promise<number> {
  return insertExternalProfileScore(client.db, {
    externalAssessmentId,
    participantId,
    post_assert: '55.00',
    equ_indice: '60.00',
    perfilComportamental: 'Perfil Equilibrado',
    vetorDominante: 'mot_maestria',
    vetorSustentacao: 'mot_lideranca',
    vetorNegligenciado: 'mot_seguranca',
    top3Assinatura: ['ass_sabed', 'ass_coragem', 'ass_humanid'],
    flags: {},
  });
}

function deps(facade: ClaudeCallFacade): ExternalProfileAIDeps {
  return { db: client.db, claudeCallFacade: facade, now: () => NOW_FIXO };
}

describe('motor de IA externo — geracao consistente e cache', () => {
  it('gera resumo, persiste o cache e e idempotente na segunda vez', async () => {
    const pid = await seedParticipante('ai-ok@externo.local');
    const aid = await seedAssessment(pid, 'alta');
    const sid = await seedScore(aid, pid);

    const r1 = await runExternalProfileAIGeneration(deps(okFacade), {
      externalScoreId: sid,
      formato: 'resumo',
    });
    expect(r1.kind).toBe('ok');
    if (r1.kind === 'ok') expect(r1.affectedRows).toBe(1);

    const score = await getExternalProfileScoreById(client.db, sid);
    expect(score!.resumoJson).not.toBeNull();

    const r2 = await runExternalProfileAIGeneration(deps(okFacade), {
      externalScoreId: sid,
      formato: 'resumo',
    });
    expect(r2.kind).toBe('skipped_already_cached');
  });

  it('gera expandido em coluna separada', async () => {
    const pid = await seedParticipante('ai-exp@externo.local');
    const aid = await seedAssessment(pid, 'moderada');
    const sid = await seedScore(aid, pid);

    const r = await runExternalProfileAIGeneration(deps(okFacade), {
      externalScoreId: sid,
      formato: 'expandido',
    });
    expect(r.kind).toBe('ok');
    const score = await getExternalProfileScoreById(client.db, sid);
    expect(score!.expandidoJson).not.toBeNull();
    expect(score!.resumoJson).toBeNull();
  });
});

describe('motor de IA externo — guardas', () => {
  it('confiabilidade baixa nunca chama a IA', async () => {
    const pid = await seedParticipante('ai-baixa@externo.local');
    const aid = await seedAssessment(pid, 'baixa');
    const sid = await seedScore(aid, pid);
    const r = await runExternalProfileAIGeneration(deps(okFacade), {
      externalScoreId: sid,
      formato: 'resumo',
    });
    expect(r.kind).toBe('skipped_confiabilidade_baixa');
    const score = await getExternalProfileScoreById(client.db, sid);
    expect(score!.resumoJson).toBeNull();
  });

  it('falha da IA preserva o cache NULL', async () => {
    const pid = await seedParticipante('ai-fail@externo.local');
    const aid = await seedAssessment(pid, 'alta');
    const sid = await seedScore(aid, pid);
    const r = await runExternalProfileAIGeneration(deps(failFacade), {
      externalScoreId: sid,
      formato: 'resumo',
    });
    expect(r.kind).toBe('failed_claude');
    const score = await getExternalProfileScoreById(client.db, sid);
    expect(score!.resumoJson).toBeNull();
  });

  it('score inexistente -> skipped_score_not_found', async () => {
    const r = await runExternalProfileAIGeneration(deps(okFacade), {
      externalScoreId: 999999,
      formato: 'resumo',
    });
    expect(r.kind).toBe('skipped_score_not_found');
  });

  it('Facade no-op default resolve sem efeito', async () => {
    await expect(
      DEFAULT_EXTERNAL_PROFILE_REPORT.triggerExternalProfileReport(1),
    ).resolves.toBeUndefined();
  });
});
