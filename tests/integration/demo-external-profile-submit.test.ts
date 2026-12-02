// ROIP APP 9BOX — teste de integracao do Route Handler
// `POST /api/demo/perfil-individual/submit` (ME-D3a).
//
// Contra MySQL real (`roip_test`). Exercita o motor externo
// (`runExternalAssessment`) ponta a ponta. Cobre: token ausente;
// incompleto (10 blocos / 80 itens); guard cruzado; fluxo consistente
// (status enviado + vetor de 24 dimensoes persistido em
// externalProfileScores); fluxo inconsistente (baixa confiabilidade, sem
// score); 409 no resubmit; Facade DI (motor injetado chamado uma vez).

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { eq, inArray } from 'drizzle-orm';

import { closeDbClient, createDbClient, type RoipDbClient } from '../../src/db/client';
import {
  externalProfileAssessments,
  externalProfileParticipants,
  externalProfileScores,
} from '../../src/db/schema';
import { signExternalProfileToken } from '../../src/server/auth/externalProfileToken';
import { itemKey, NUM_ITENS_TOTAL } from '../../src/server/services/individualProfileEngine';
import type { ExternalProfileEngineResult } from '../../src/server/services/externalProfileEngine';
import { POST as submitPOST } from '../../src/app/api/demo/perfil-individual/submit/route';
import {
  __setExternalReportFactory,
  __setExternalSubmitDbClient,
  __setExternalSubmitEngine,
  __setExternalSubmitNow,
  MSG_ASSESSMENT_INCOMPLETO,
  MSG_ASSESSMENT_JA_ENVIADA,
  MSG_ASSESSMENT_TITULAR_MISMATCH,
  MSG_MISSING_TOKEN,
  type SubmitExternalSuccess,
} from '../../src/app/api/demo/perfil-individual/submit/internals';

const TEST_URL =
  process.env.DATABASE_URL_TEST ?? 'mysql://root:roip_local_root@127.0.0.1:3306/roip_test';

process.env.JWT_SECRET = 'test-secret-roip-med3a-external-submit';
process.env.DATABASE_URL = TEST_URL;

const NOW_FIXO = new Date('2026-12-02T10:00:00Z');

let client: RoipDbClient;
const createdParticipantIds: number[] = [];

// Spy do gatilho de IA: evita chamar a IA real no submit consistente e
// permite afirmar que o disparo acontece com o assessmentId correto.
const reportSpy = vi.fn().mockResolvedValue(undefined);

beforeAll(async () => {
  client = createDbClient(TEST_URL);
  __setExternalSubmitDbClient(client);
  __setExternalSubmitNow(() => NOW_FIXO);
  __setExternalReportFactory(() => ({ triggerExternalProfileReport: reportSpy }));
});

afterAll(async () => {
  __setExternalSubmitDbClient(null);
  __setExternalSubmitNow(null);
  __setExternalSubmitEngine(null);
  __setExternalReportFactory(null);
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

async function createParticipant(email: string): Promise<number> {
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

// Conjunto consistente canonico (replica do fixture interno): acerta as
// ancoras de atencao (ITEM_018=2, ITEM_080=1), EF -> 'A', CN -> 'B', demais 3.
function respostasBase(): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  const efs = new Set<number>([3, 8, 13, 19, 28, 30, 34, 45, 49, 58, 64, 73]);
  const cns = new Set<number>([
    4, 11, 15, 16, 22, 26, 33, 36, 42, 46, 48, 51, 56, 60, 62, 66, 72, 76,
  ]);
  for (let i = 1; i <= NUM_ITENS_TOTAL; i += 1) {
    if (i === 18) {
      out[itemKey(i)] = 2;
      continue;
    }
    if (i === 80) {
      out[itemKey(i)] = 1;
      continue;
    }
    if (efs.has(i)) {
      out[itemKey(i)] = 'A';
      continue;
    }
    if (cns.has(i)) {
      out[itemKey(i)] = 'B';
      continue;
    }
    out[itemKey(i)] = 3;
  }
  return out;
}

async function createAssessment(
  participantId: number,
  respostas: Record<string, string | number>,
  blocosCompletos: number[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
  status: 'em_andamento' | 'enviado' = 'em_andamento',
): Promise<number> {
  const [row] = await client.db
    .insert(externalProfileAssessments)
    .values({
      participantId,
      status,
      blocoAtual: 10,
      blocosCompletos,
      respostas,
      createdAt: NOW_FIXO,
      updatedAt: NOW_FIXO,
    })
    .$returningId();
  return row!.id;
}

async function scoreByAssessment(externalAssessmentId: number) {
  const rows = await client.db
    .select()
    .from(externalProfileScores)
    .where(eq(externalProfileScores.externalAssessmentId, externalAssessmentId))
    .limit(1);
  return rows[0];
}

async function callSubmit(body: unknown) {
  const req = new Request('http://localhost/api/demo/perfil-individual/submit', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  return await submitPOST(req);
}

describe('POST /api/demo/perfil-individual/submit — validacoes', () => {
  it('token ausente -> 400', async () => {
    const res = await callSubmit({ assessmentId: 1 });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { msg: string }).msg).toBe(MSG_MISSING_TOKEN);
  });

  it('incompleto (blocos faltando) -> 400', async () => {
    const pid = await createParticipant('sub-incompleto@externo.local');
    const aid = await createAssessment(pid, respostasBase(), [1, 2, 3]);
    const token = await signExternalProfileToken({ participantId: pid });
    const res = await callSubmit({ externalToken: token, assessmentId: aid });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { msg: string }).msg).toBe(MSG_ASSESSMENT_INCOMPLETO);
  });

  it('guard cruzado -> 403', async () => {
    const pidA = await createParticipant('sub-a@externo.local');
    const pidB = await createParticipant('sub-b@externo.local');
    const aidA = await createAssessment(pidA, respostasBase());
    const tokenB = await signExternalProfileToken({ participantId: pidB });
    const res = await callSubmit({ externalToken: tokenB, assessmentId: aidA });
    expect(res.status).toBe(403);
    expect(((await res.json()) as { msg: string }).msg).toBe(MSG_ASSESSMENT_TITULAR_MISMATCH);
  });
});

describe('POST /api/demo/perfil-individual/submit — fluxo consistente', () => {
  it('motor roda, status enviado e vetor de 24 dimensoes persistido', async () => {
    const pid = await createParticipant('sub-consist@externo.local');
    const aid = await createAssessment(pid, respostasBase());
    const token = await signExternalProfileToken({ participantId: pid });
    const res = await callSubmit({ externalToken: token, assessmentId: aid });
    expect(res.status).toBe(200);
    const body = (await res.json()) as SubmitExternalSuccess;
    expect(body.motivo).toBe('consistente');
    expect(body.status).toBe('enviado');
    expect(body.participantId).toBe(pid);

    const score = await scoreByAssessment(aid);
    expect(score).toBeDefined();
    expect(score!.participantId).toBe(pid);
    expect(score!.post_assert).not.toBeNull();
    expect(score!.equ_indice).not.toBeNull();

    // ME-D4a: o submit consistente dispara a geracao dos textos de IA.
    expect(reportSpy).toHaveBeenCalledWith(aid);
  });

  it('resubmit da mesma tentativa -> 409', async () => {
    const pid = await createParticipant('sub-resubmit@externo.local');
    const aid = await createAssessment(pid, respostasBase());
    const token = await signExternalProfileToken({ participantId: pid });
    const first = await callSubmit({ externalToken: token, assessmentId: aid });
    expect(first.status).toBe(200);
    const second = await callSubmit({ externalToken: token, assessmentId: aid });
    expect(second.status).toBe(409);
    expect(((await second.json()) as { msg: string }).msg).toBe(MSG_ASSESSMENT_JA_ENVIADA);
  });
});

describe('POST /api/demo/perfil-individual/submit — fluxo inconsistente', () => {
  it('confiabilidade baixa -> inconsistente sem score', async () => {
    const pid = await createParticipant('sub-incons@externo.local');
    const respostas = respostasBase();
    // 3 criticos -> baixa (mesma receita do fixture interno).
    respostas.ITEM_018 = 5;
    respostas.ITEM_080 = 5;
    respostas.ITEM_025 = 5;
    respostas.ITEM_057 = 5;
    respostas.ITEM_009 = 5;
    respostas.ITEM_039 = 5;
    respostas.ITEM_075 = 5;
    const aid = await createAssessment(pid, respostas);
    const token = await signExternalProfileToken({ participantId: pid });
    const res = await callSubmit({ externalToken: token, assessmentId: aid });
    expect(res.status).toBe(200);
    const body = (await res.json()) as SubmitExternalSuccess;
    expect(body.motivo).toBe('inconsistente_baixa_confiabilidade');
    expect(body.status).toBe('inconsistente');
    expect(body.confiabilidadeNivel).toBe('baixa');

    const score = await scoreByAssessment(aid);
    expect(score).toBeUndefined();
  });
});

describe('POST /api/demo/perfil-individual/submit — Facade DI', () => {
  it('motor injetado substitui o default e e chamado uma vez', async () => {
    const pid = await createParticipant('sub-facade@externo.local');
    const aid = await createAssessment(pid, respostasBase());
    const token = await signExternalProfileToken({ participantId: pid });
    const fake: ExternalProfileEngineResult = {
      externalAssessmentId: aid,
      participantId: pid,
      motivo: 'consistente',
      confiabilidadeNivel: 'alta',
      ia_att: 2,
      ia_soc: 0,
      ia_acq: 0,
      ia_cons: 0,
      ia_ext: 0,
      status: 'enviado',
      calculadoEm: NOW_FIXO,
      enviadoEm: NOW_FIXO,
    };
    const spy = vi.fn().mockResolvedValue(fake);
    __setExternalSubmitEngine({ runExternalAssessment: spy });
    const res = await callSubmit({ externalToken: token, assessmentId: aid });
    expect(res.status).toBe(200);
    expect(spy).toHaveBeenCalledTimes(1);
    __setExternalSubmitEngine(null);
  });
});
