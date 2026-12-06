// ROIP APP 9BOX — teste de integracao do dashboard de Demonstracoes
// (ME-D5). Contra MySQL real. Cobre: metricas e listas do overview
// (`buildExternalProfileDashboardOverview`) e o estado ativo/inativo do
// link (`getExternalInstrumentAtivo` / `setExternalInstrumentAtivo`),
// incluindo o default ativo sem linha persistida.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, inArray } from 'drizzle-orm';

import { closeDbClient, createDbClient, type RoipDbClient } from '../../src/db/client';
import {
  externalInstrumentState,
  externalProfileAssessments,
  externalProfileParticipants,
} from '../../src/db/schema';
import {
  buildExternalProfileDashboardOverview,
  type ExternalDashboardOverview,
} from '../../src/server/services/externalProfileDashboard';
import {
  getExternalInstrumentAtivo,
  setExternalInstrumentAtivo,
} from '../../src/server/services/externalInstrumentState';

const TEST_URL =
  process.env.DATABASE_URL_TEST ?? 'mysql://root:roip_local_root@127.0.0.1:3306/roip_test';

process.env.DATABASE_URL = TEST_URL;

const NOW = new Date('2026-12-04T12:00:00Z');
const SLUG_TESTE = 'perfil-individual-test-d5';

let client: RoipDbClient;
const createdParticipantIds: number[] = [];

beforeAll(async () => {
  client = createDbClient(TEST_URL);
  await client.db
    .delete(externalInstrumentState)
    .where(eq(externalInstrumentState.slug, SLUG_TESTE));
});

afterAll(async () => {
  if (!client) return;
  if (createdParticipantIds.length > 0) {
    await client.db
      .delete(externalProfileAssessments)
      .where(inArray(externalProfileAssessments.participantId, createdParticipantIds));
    await client.db
      .delete(externalProfileParticipants)
      .where(inArray(externalProfileParticipants.id, createdParticipantIds));
  }
  await client.db
    .delete(externalInstrumentState)
    .where(eq(externalInstrumentState.slug, SLUG_TESTE));
  await closeDbClient(client);
});

async function seedParticipante(email: string): Promise<number> {
  const [row] = await client.db
    .insert(externalProfileParticipants)
    .values({
      nomeCompleto: `Participante ${email}`,
      email,
      consentVersion: '1.0',
      consentAceitoEm: NOW,
    })
    .$returningId();
  const id = row!.id;
  createdParticipantIds.push(id);
  return id;
}

async function seedAssessment(
  participantId: number,
  status: 'em_andamento' | 'enviado' | 'inconsistente',
): Promise<void> {
  await client.db.insert(externalProfileAssessments).values({
    participantId,
    status,
    blocoAtual: 10,
    blocosCompletos: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
    respostas: {},
    confiabilidadeNivel: status === 'inconsistente' ? 'baixa' : 'alta',
    ia_att: '2',
    ia_soc: '0',
    ia_acq: '0',
    ia_cons: '0',
    ia_ext: '0',
    enviadoEm: status === 'em_andamento' ? null : NOW,
    calculadoEm: status === 'em_andamento' ? null : NOW,
    createdAt: status === 'em_andamento' ? NOW : new Date(NOW.getTime() - 15 * 60000),
    updatedAt: NOW,
  });
}

describe('buildExternalProfileDashboardOverview', () => {
  it('metricas e listas refletem o silo', async () => {
    const soParticipante = await seedParticipante('d5-so-participante@externo.local');
    const consistente = await seedParticipante('d5-consistente@externo.local');
    const inconsistente = await seedParticipante('d5-inconsistente@externo.local');
    await seedAssessment(soParticipante, 'em_andamento');
    await seedAssessment(consistente, 'enviado');
    await seedAssessment(inconsistente, 'inconsistente');

    const overview: ExternalDashboardOverview = await buildExternalProfileDashboardOverview(
      client.db,
    );

    const meus = overview.participantes.filter((p) =>
      createdParticipantIds.includes(p.participantId),
    );
    expect(meus.length).toBe(3);

    const analisadosMeus = overview.analisados.filter((a) =>
      createdParticipantIds.includes(a.participantId),
    );
    expect(analisadosMeus.length).toBe(2);
    const inconsistentesMeus = analisadosMeus.filter((a) => a.status === 'inconsistente');
    expect(inconsistentesMeus.length).toBe(1);

    const itemConsistente = analisadosMeus.find((a) => a.participantId === consistente);
    expect(itemConsistente?.codigo).toMatch(/^AP-ROIP-\d{8}-\d{4}$/);
    expect(itemConsistente?.data).toBe('2026-12-04');
    expect(itemConsistente?.tempo).toBe('15 min');
  });
});

describe('estado do link (externalInstrumentState)', () => {
  it('default ativo sem linha; toggle materializa e persiste', async () => {
    const inicial = await getExternalInstrumentAtivo(client.db, SLUG_TESTE);
    expect(inicial).toBe(true);

    const desligado = await setExternalInstrumentAtivo(client.db, SLUG_TESTE, false);
    expect(desligado).toBe(false);
    expect(await getExternalInstrumentAtivo(client.db, SLUG_TESTE)).toBe(false);

    const religado = await setExternalInstrumentAtivo(client.db, SLUG_TESTE, true);
    expect(religado).toBe(true);
    expect(await getExternalInstrumentAtivo(client.db, SLUG_TESTE)).toBe(true);
  });
});
