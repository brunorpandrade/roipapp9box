// ROIP APP 9BOX — teste de integracao do Route Handler
// `POST /api/demo/perfil-individual/save-block` (ME-D3a).
//
// Contra MySQL real (`roip_test`). Cobre: token ausente; bloco fora de
// range; bloco incompleto; guard cruzado (tentativa de outro
// participante); merge canonico + avanco de blocoAtual; regra de volta
// unica (bloco ja completo travado fora da janela).

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { inArray } from 'drizzle-orm';

import { closeDbClient, createDbClient, type RoipDbClient } from '../../src/db/client';
import { externalProfileAssessments, externalProfileParticipants } from '../../src/db/schema';
import { signExternalProfileToken } from '../../src/server/auth/externalProfileToken';
import { POST as saveBlockPOST } from '../../src/app/api/demo/perfil-individual/save-block/route';
import {
  __setExternalSaveBlockDbClient,
  __setExternalSaveBlockNow,
  MSG_BLOCO_FORA_DE_RANGE,
  MSG_BLOCO_INCOMPLETO,
  MSG_BLOCO_JA_COMPLETO_TRAVADO,
  MSG_ASSESSMENT_TITULAR_MISMATCH,
  MSG_MISSING_TOKEN,
  type SaveExternalBlockSuccess,
} from '../../src/app/api/demo/perfil-individual/save-block/internals';

const TEST_URL =
  process.env.DATABASE_URL_TEST ?? 'mysql://root:roip_local_root@127.0.0.1:3306/roip_test';

process.env.JWT_SECRET = 'test-secret-roip-med3a-external-save-block';
process.env.DATABASE_URL = TEST_URL;

const NOW_FIXO = new Date('2026-12-02T10:00:00Z');

let client: RoipDbClient;
const createdParticipantIds: number[] = [];

beforeAll(async () => {
  client = createDbClient(TEST_URL);
  __setExternalSaveBlockDbClient(client);
  __setExternalSaveBlockNow(() => NOW_FIXO);
});

afterAll(async () => {
  __setExternalSaveBlockDbClient(null);
  __setExternalSaveBlockNow(null);
  if (!client) return;
  if (createdParticipantIds.length > 0) {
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

async function createAssessment(participantId: number): Promise<number> {
  const [row] = await client.db
    .insert(externalProfileAssessments)
    .values({
      participantId,
      status: 'em_andamento',
      blocoAtual: 1,
      blocosCompletos: [],
      respostas: {},
      createdAt: NOW_FIXO,
      updatedAt: NOW_FIXO,
    })
    .$returningId();
  return row!.id;
}

function respostasDoBloco(bloco: number): Record<string, number> {
  const out: Record<string, number> = {};
  const primeiro = (bloco - 1) * 8 + 1;
  for (let i = 0; i < 8; i += 1) {
    out[`ITEM_${String(primeiro + i).padStart(3, '0')}`] = 3;
  }
  return out;
}

async function callSave(body: unknown) {
  const req = new Request('http://localhost/api/demo/perfil-individual/save-block', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  return await saveBlockPOST(req);
}

describe('POST /api/demo/perfil-individual/save-block — validacoes', () => {
  it('token ausente -> 400', async () => {
    const res = await callSave({ assessmentId: 1, bloco: 1, respostas: {} });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { msg: string }).msg).toBe(MSG_MISSING_TOKEN);
  });

  it('bloco fora de range -> 400', async () => {
    const pid = await createParticipant('sb-range@externo.local');
    const aid = await createAssessment(pid);
    const token = await signExternalProfileToken({ participantId: pid });
    const res = await callSave({
      externalToken: token,
      assessmentId: aid,
      bloco: 11,
      respostas: {},
    });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { msg: string }).msg).toBe(MSG_BLOCO_FORA_DE_RANGE);
  });

  it('bloco incompleto -> 400', async () => {
    const pid = await createParticipant('sb-incompleto@externo.local');
    const aid = await createAssessment(pid);
    const token = await signExternalProfileToken({ participantId: pid });
    const res = await callSave({
      externalToken: token,
      assessmentId: aid,
      bloco: 1,
      respostas: { ITEM_001: 3 },
    });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { msg: string }).msg).toBe(MSG_BLOCO_INCOMPLETO);
  });

  it('guard cruzado: tentativa de outro participante -> 403', async () => {
    const pidA = await createParticipant('sb-a@externo.local');
    const pidB = await createParticipant('sb-b@externo.local');
    const aidA = await createAssessment(pidA);
    const tokenB = await signExternalProfileToken({ participantId: pidB });
    const res = await callSave({
      externalToken: tokenB,
      assessmentId: aidA,
      bloco: 1,
      respostas: respostasDoBloco(1),
    });
    expect(res.status).toBe(403);
    expect(((await res.json()) as { msg: string }).msg).toBe(MSG_ASSESSMENT_TITULAR_MISMATCH);
  });
});

describe('POST /api/demo/perfil-individual/save-block — merge e volta unica', () => {
  it('salva bloco 1 e avanca blocoAtual para 2', async () => {
    const pid = await createParticipant('sb-merge@externo.local');
    const aid = await createAssessment(pid);
    const token = await signExternalProfileToken({ participantId: pid });
    const res = await callSave({
      externalToken: token,
      assessmentId: aid,
      bloco: 1,
      respostas: respostasDoBloco(1),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as SaveExternalBlockSuccess;
    expect(body.blocoAtual).toBe(2);
    expect(body.blocosCompletos).toEqual([1]);
    expect(body.totalBlocos).toBe(10);
  });

  it('bloco ja completo fora da janela de volta -> 409', async () => {
    const pid = await createParticipant('sb-travado@externo.local');
    const aid = await createAssessment(pid);
    const token = await signExternalProfileToken({ participantId: pid });
    await callSave({
      externalToken: token,
      assessmentId: aid,
      bloco: 1,
      respostas: respostasDoBloco(1),
    });
    await callSave({
      externalToken: token,
      assessmentId: aid,
      bloco: 2,
      respostas: respostasDoBloco(2),
    });
    // blocoAtual = 3; reescrever bloco 1 esta fora da janela (so 2 seria).
    const res = await callSave({
      externalToken: token,
      assessmentId: aid,
      bloco: 1,
      respostas: respostasDoBloco(1),
    });
    expect(res.status).toBe(409);
    expect(((await res.json()) as { msg: string }).msg).toBe(MSG_BLOCO_JA_COMPLETO_TRAVADO);
  });
});
