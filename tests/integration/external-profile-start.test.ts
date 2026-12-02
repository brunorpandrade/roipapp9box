// ROIP APP 9BOX — teste de integracao do Route Handler da entrada do
// portal externo (ME-D2). Contra MySQL real (`roip_test`, S008).
//
// Cobre POST /api/demo/perfil-individual/start:
//   - sucesso: cria participante no silo externo (sem companyId),
//     grava consentVersion = LGPD_TERM_VERSION, retorna 201 + id;
//   - nome vazio → 400; e-mail invalido → 400; sem consentimento → 400.
//
// Isolamento B1: a tabela externalProfileParticipants nao tem companyId
// nem FK — o participante externo nunca toca o tenant de cliente.

import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { closeDbClient, createDbClient, type RoipDbClient } from '../../src/db/client';
import { externalProfileParticipants } from '../../src/db/schema';
import { LGPD_TERM_VERSION } from '../../src/lib/env';
import { verifyExternalProfileToken } from '../../src/server/auth/externalProfileToken';
import { POST as startPOST } from '../../src/app/api/demo/perfil-individual/start/route';
import {
  __setExternalProfileStartDbClient,
  MSG_CONSENT_REQUIRED,
  MSG_INVALID_EMAIL,
  MSG_INVALID_NAME,
} from '../../src/app/api/demo/perfil-individual/start/internals';

const TEST_URL =
  process.env.DATABASE_URL_TEST ?? 'mysql://root:roip_local_root@127.0.0.1:3306/roip_test';

process.env.JWT_SECRET = 'test-secret-roip-med2-external-start';
process.env.DATABASE_URL = TEST_URL;

let client: RoipDbClient;

function startRequest(body: unknown, ip: string): Request {
  return new Request('http://localhost/api/demo/perfil-individual/start', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': ip },
    body: JSON.stringify(body),
  });
}

beforeAll(() => {
  client = createDbClient(TEST_URL);
  __setExternalProfileStartDbClient(client);
});

afterAll(async () => {
  __setExternalProfileStartDbClient(null);
  await closeDbClient(client);
});

afterEach(async () => {
  await client.db.delete(externalProfileParticipants);
});

describe('POST /api/demo/perfil-individual/start (ME-D2)', () => {
  it('sucesso: cria participante e grava o consentimento vigente', async () => {
    const resp = await startPOST(
      startRequest(
        {
          nomeCompleto: 'Mariana Gomes de Almeida',
          email: 'mariana@exemplo.com',
          consentAceito: true,
        },
        '10.0.0.1',
      ),
    );
    expect(resp.status).toBe(201);
    const data = (await resp.json()) as {
      participant: { id: number; nomeCompleto: string };
      externalToken: string;
    };
    expect(data.participant.id).toBeGreaterThan(0);
    expect(data.participant.nomeCompleto).toBe('Mariana Gomes de Almeida');

    // ME-D3b: o start emite o token de sessao externo do participante.
    expect(typeof data.externalToken).toBe('string');
    const verificado = await verifyExternalProfileToken(data.externalToken);
    expect(verificado.valid).toBe(true);
    if (verificado.valid) {
      expect(verificado.claims.participantId).toBe(data.participant.id);
    }

    const rows = await client.db.select().from(externalProfileParticipants);
    expect(rows.length).toBe(1);
    expect(rows[0]!.email).toBe('mariana@exemplo.com');
    expect(rows[0]!.consentVersion).toBe(LGPD_TERM_VERSION);
  });

  it('nome vazio → 400', async () => {
    const resp = await startPOST(
      startRequest({ nomeCompleto: ' ', email: 'x@y.com', consentAceito: true }, '10.0.0.2'),
    );
    expect(resp.status).toBe(400);
    const data = (await resp.json()) as { msg: string };
    expect(data.msg).toBe(MSG_INVALID_NAME);
  });

  it('e-mail invalido → 400', async () => {
    const resp = await startPOST(
      startRequest(
        { nomeCompleto: 'Fulano Teste', email: 'nao-e-email', consentAceito: true },
        '10.0.0.3',
      ),
    );
    expect(resp.status).toBe(400);
    const data = (await resp.json()) as { msg: string };
    expect(data.msg).toBe(MSG_INVALID_EMAIL);
  });

  it('sem consentimento → 400', async () => {
    const resp = await startPOST(
      startRequest(
        { nomeCompleto: 'Fulano Teste', email: 'fulano@exemplo.com', consentAceito: false },
        '10.0.0.4',
      ),
    );
    expect(resp.status).toBe(400);
    const data = (await resp.json()) as { msg: string };
    expect(data.msg).toBe(MSG_CONSENT_REQUIRED);
  });
});
