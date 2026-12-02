// ROIP APP 9BOX — teste de integracao do Route Handler
// `POST /api/demo/perfil-individual/form-state` (ME-D3a).
//
// Contra MySQL real (`roip_test`). Padrao S036: chama `POST` com
// `new Request(...)`, injeta `RoipDbClient` e relogio via `__set*`. Cobre:
//   - Body malformado / token ausente / invalido / expirado.
//   - Primeira chamada: cria tentativa `em_andamento` (blocoAtual=1,
//     respostas={}, blocosCompletos=[]).
//   - Chamada repetida: retorna o mesmo `assessmentId` (idempotencia).
//   - Tentativa terminal (enviado): 409 (externo refaz por novo start).
//   - Isolamento B1: nenhum companyId no contrato.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { inArray } from 'drizzle-orm';
import { SignJWT } from 'jose';

import { closeDbClient, createDbClient, type RoipDbClient } from '../../src/db/client';
import { externalProfileAssessments, externalProfileParticipants } from '../../src/db/schema';
import { signExternalProfileToken } from '../../src/server/auth/externalProfileToken';
import { POST as formStatePOST } from '../../src/app/api/demo/perfil-individual/form-state/route';
import {
  __setExternalFormStateDbClient,
  __setExternalFormStateNow,
  MSG_BODY_MALFORMED,
  MSG_EXPIRED_TOKEN,
  MSG_INVALID_TOKEN,
  MSG_MISSING_TOKEN,
  type ExternalFormStateSuccess,
} from '../../src/app/api/demo/perfil-individual/form-state/internals';

const TEST_URL =
  process.env.DATABASE_URL_TEST ?? 'mysql://root:roip_local_root@127.0.0.1:3306/roip_test';

process.env.JWT_SECRET = 'test-secret-roip-med3a-external-form-state';
process.env.DATABASE_URL = TEST_URL;

const SECRET = new TextEncoder().encode(process.env.JWT_SECRET);
const NOW_FIXO = new Date('2026-12-02T10:00:00Z');

let client: RoipDbClient;
const createdParticipantIds: number[] = [];

beforeAll(async () => {
  client = createDbClient(TEST_URL);
  __setExternalFormStateDbClient(client);
  __setExternalFormStateNow(() => NOW_FIXO);
});

afterAll(async () => {
  __setExternalFormStateDbClient(null);
  __setExternalFormStateNow(null);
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

async function callFormState(body: unknown) {
  const req = new Request('http://localhost/api/demo/perfil-individual/form-state', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  return await formStatePOST(req);
}

describe('POST /api/demo/perfil-individual/form-state — falhas de token/body', () => {
  it('body malformado -> 400', async () => {
    const req = new Request('http://localhost/api/demo/perfil-individual/form-state', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: 'nao-json',
    });
    const res = await formStatePOST(req);
    expect(res.status).toBe(400);
    expect(((await res.json()) as { msg: string }).msg).toBe(MSG_BODY_MALFORMED);
  });

  it('token ausente -> 400', async () => {
    const res = await callFormState({});
    expect(res.status).toBe(400);
    expect(((await res.json()) as { msg: string }).msg).toBe(MSG_MISSING_TOKEN);
  });

  it('token malformado (kind errado) -> 401', async () => {
    const bad = await new SignJWT({ kind: 'portal' })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject('1')
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(SECRET);
    const res = await callFormState({ externalToken: bad });
    expect(res.status).toBe(401);
    expect(((await res.json()) as { msg: string }).msg).toBe(MSG_INVALID_TOKEN);
  });

  it('token expirado -> 401', async () => {
    const past = Math.floor(Date.now() / 1000) - 10;
    const expired = await new SignJWT({ kind: 'external-profile' })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject('1')
      .setIssuedAt(past - 60)
      .setExpirationTime(past)
      .sign(SECRET);
    const res = await callFormState({ externalToken: expired });
    expect(res.status).toBe(401);
    expect(((await res.json()) as { msg: string }).msg).toBe(MSG_EXPIRED_TOKEN);
  });
});

describe('POST /api/demo/perfil-individual/form-state — ciclo de vida', () => {
  it('primeira chamada cria tentativa em_andamento', async () => {
    const pid = await createParticipant('fs-cria@externo.local');
    const token = await signExternalProfileToken({ participantId: pid });
    const res = await callFormState({ externalToken: token });
    expect(res.status).toBe(200);
    const body = (await res.json()) as ExternalFormStateSuccess;
    expect(body.participantId).toBe(pid);
    expect(body.blocoAtual).toBe(1);
    expect(body.blocosCompletos).toEqual([]);
    expect(body.respostas).toEqual({});
    expect(body.totalBlocos).toBe(10);
    expect(body.itensPorBloco).toBe(8);
    expect(body.assessmentId).toBeGreaterThan(0);
  });

  it('chamada repetida e idempotente (mesmo assessmentId)', async () => {
    const pid = await createParticipant('fs-idem@externo.local');
    const token = await signExternalProfileToken({ participantId: pid });
    const first = (await (
      await callFormState({ externalToken: token })
    ).json()) as ExternalFormStateSuccess;
    const second = (await (
      await callFormState({ externalToken: token })
    ).json()) as ExternalFormStateSuccess;
    expect(second.assessmentId).toBe(first.assessmentId);
  });

  it('tentativa terminal (enviado) -> 409', async () => {
    const pid = await createParticipant('fs-terminal@externo.local');
    await client.db.insert(externalProfileAssessments).values({
      participantId: pid,
      status: 'enviado',
      blocoAtual: 10,
      blocosCompletos: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
      respostas: {},
      createdAt: NOW_FIXO,
      updatedAt: NOW_FIXO,
    });
    const token = await signExternalProfileToken({ participantId: pid });
    const res = await callFormState({ externalToken: token });
    expect(res.status).toBe(409);
  });
});
