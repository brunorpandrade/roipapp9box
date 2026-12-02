// ROIP APP 9BOX — teste de integracao dos services do silo externo do
// Perfil Individual (ME-D3a). Contra MySQL real (`roip_test`). Round-trip
// direto dos repositorios tipados: insert, get, update e delete das
// tentativas e dos scores externos. Cobre os exports de teardown
// (`deleteExternalProfileAssessmentById`, `deleteExternalProfileScoreById`)
// e o setter de resultado (`updateExternalProfileResultado`).

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { inArray } from 'drizzle-orm';

import { closeDbClient, createDbClient, type RoipDbClient } from '../../src/db/client';
import { externalProfileParticipants } from '../../src/db/schema';
import {
  deleteExternalProfileAssessmentById,
  getExternalProfileAssessmentById,
  getLatestExternalProfileAssessmentByParticipant,
  insertExternalProfileAssessment,
  updateExternalProfileProgresso,
  updateExternalProfileResultado,
} from '../../src/server/services/externalProfileAssessments';
import {
  deleteExternalProfileScoreById,
  getExternalProfileScoreByAssessment,
  insertExternalProfileScore,
} from '../../src/server/services/externalProfileScores';

const TEST_URL =
  process.env.DATABASE_URL_TEST ?? 'mysql://root:roip_local_root@127.0.0.1:3306/roip_test';

const NOW_FIXO = new Date('2026-12-02T10:00:00Z');

let client: RoipDbClient;
const createdParticipantIds: number[] = [];

beforeAll(async () => {
  client = createDbClient(TEST_URL);
});

afterAll(async () => {
  if (!client) return;
  if (createdParticipantIds.length > 0) {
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

describe('silo externo — service externalProfileAssessments', () => {
  it('insert -> get -> getLatest -> update progresso -> update resultado -> delete', async () => {
    const pid = await createParticipant('svc-assess@externo.local');
    const id = await insertExternalProfileAssessment(client.db, {
      participantId: pid,
      status: 'em_andamento',
      blocoAtual: 1,
      blocosCompletos: [],
      respostas: {},
      createdAt: NOW_FIXO,
      updatedAt: NOW_FIXO,
    });
    expect(id).toBeGreaterThan(0);

    const row = await getExternalProfileAssessmentById(client.db, id);
    expect(row).toBeDefined();
    expect(row!.participantId).toBe(pid);

    const latest = await getLatestExternalProfileAssessmentByParticipant(client.db, pid);
    expect(latest!.id).toBe(id);

    const nProg = await updateExternalProfileProgresso(client.db, id, {
      blocoAtual: 2,
      blocosCompletos: [1],
      respostas: { ITEM_001: 3 },
      updatedAt: NOW_FIXO,
    });
    expect(nProg).toBe(1);

    const nRes = await updateExternalProfileResultado(client.db, id, {
      status: 'enviado',
      confiabilidadeNivel: 'alta',
      ia_att: '2',
      ia_soc: '0',
      ia_acq: '0',
      ia_cons: '0',
      ia_ext: '0',
      calculadoEm: NOW_FIXO,
      enviadoEm: NOW_FIXO,
    });
    expect(nRes).toBe(1);

    const atualizado = await getExternalProfileAssessmentById(client.db, id);
    expect(atualizado!.status).toBe('enviado');
    expect(atualizado!.confiabilidadeNivel).toBe('alta');

    const nDel = await deleteExternalProfileAssessmentById(client.db, id);
    expect(nDel).toBe(1);
    expect(await getExternalProfileAssessmentById(client.db, id)).toBeUndefined();
  });
});

describe('silo externo — service externalProfileScores', () => {
  it('insert -> getByAssessment -> delete', async () => {
    const pid = await createParticipant('svc-score@externo.local');
    const id = await insertExternalProfileScore(client.db, {
      externalAssessmentId: 999000 + pid,
      participantId: pid,
      post_assert: '50.00',
      equ_indice: '60.00',
      perfilComportamental: 'teste',
      vetorDominante: 'mot_maestria',
      vetorSustentacao: 'mot_lideranca',
      vetorNegligenciado: 'mot_seguranca',
      top3Assinatura: ['ass_sabed', 'ass_coragem', 'ass_humanid'],
      flags: {},
    });
    expect(id).toBeGreaterThan(0);

    const score = await getExternalProfileScoreByAssessment(client.db, 999000 + pid);
    expect(score).toBeDefined();
    expect(score!.participantId).toBe(pid);

    const nDel = await deleteExternalProfileScoreById(client.db, id);
    expect(nDel).toBe(1);
    expect(await getExternalProfileScoreByAssessment(client.db, 999000 + pid)).toBeUndefined();
  });
});
