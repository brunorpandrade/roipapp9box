// ROIP APP 9BOX — teste de integracao da via Super Admin do PDF e das
// respostas (ME-D5b). Contra MySQL real. Cobre: buildExternalProfileRespostasView
// (service), o round-trip da DI do endpoint de PDF do Super Admin e a
// regeneracao do HTML via prepareExternalProfilePdfHtml com renderer e
// ensure injetados por stub. O guard de sessao fica para a validacao
// empirica (getServerSession depende do contexto de request).

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { inArray } from 'drizzle-orm';

import { closeDbClient, createDbClient, type RoipDbClient } from '../../src/db/client';
import {
  externalProfileAssessments,
  externalProfileParticipants,
  externalProfileScores,
} from '../../src/db/schema';
import {
  buildExternalProfileRespostasView,
  type ExternalRespostasView,
} from '../../src/server/services/externalProfileDashboard';
import { prepareExternalProfilePdfHtml } from '../../src/server/services/externalProfilePdf';
import {
  __setSaPdfDbClient,
  __setSaPdfEnsure,
  __setSaPdfNow,
  __setSaPdfRenderer,
  getSaPdfDbClient,
  getSaPdfEnsure,
  getSaPdfNow,
  getSaPdfRenderer,
} from '../../src/app/api/super-admin/demonstracoes/perfil-individual/pdf/internals';

const TEST_URL =
  process.env.DATABASE_URL_TEST ?? 'mysql://root:roip_local_root@127.0.0.1:3306/roip_test';

process.env.DATABASE_URL = TEST_URL;

const NOW = new Date('2026-12-05T09:00:00Z');
const PDF_BYTES = new Uint8Array([0x25, 0x50, 0x44, 0x46]);

let client: RoipDbClient;
const createdParticipantIds: number[] = [];

function minimalExpandido(): unknown {
  return {
    sintese_executiva: {
      retrato_integrado: 'r',
      entrega_natural: 'e',
      equilibrio_sob_pressao: 'eq',
      pontos_atencao: 'p',
      recomendacao_sintese: 'rs',
    },
    como_age: {
      estilo_predominante: 'x',
      contribuicoes_tipicas: [],
      riscos_de_excesso: [],
      natural_vs_adaptado: null,
    },
    quem_e: { configuracao_estrutural: 'x', implicacoes_praticas: [], amplifica_ou_compensa: 'x' },
    o_que_move: {
      sustenta_engajamento: 'x',
      sustenta_energia: 'x',
      o_que_esgota: [],
      o_que_sacrifica: 'x',
    },
    como_reage_sob_pressao: {
      leitura_geral: 'x',
      o_que_faz_bem: [],
      o_que_deteriora: [],
      padrao_paradoxal: null,
    },
    naturalmente_excelente: {
      assinatura_dominante: 'x',
      onde_gera_valor: [],
      riscos_de_overuse: [],
    },
    recomendacoes_executivas: {
      onde_performa_melhor: 'x',
      o_que_precisa_do_gestor: [],
      zona_de_desenvolvimento: 'x',
      sinais_de_alerta: [],
      contextos_a_evitar: 'x',
    },
    confiabilidade: { nivel: 'alta', nota_contexto: null, dimensoes_com_hedge: null },
  };
}

beforeAll(() => {
  client = createDbClient(TEST_URL);
  __setSaPdfDbClient(client);
  __setSaPdfNow(() => NOW);
  __setSaPdfRenderer({ renderPdf: (): Promise<Uint8Array> => Promise.resolve(PDF_BYTES) });
  __setSaPdfEnsure({ ensureExpandido: (): Promise<void> => Promise.resolve() });
});

afterAll(async () => {
  __setSaPdfDbClient(null);
  __setSaPdfNow(null);
  __setSaPdfRenderer(null);
  __setSaPdfEnsure(null);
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
    .values({ nomeCompleto: 'Carla Externa', email, consentVersion: '1.0', consentAceitoEm: NOW })
    .$returningId();
  const id = row!.id;
  createdParticipantIds.push(id);
  return id;
}

async function seedAssessment(participantId: number): Promise<number> {
  const [row] = await client.db
    .insert(externalProfileAssessments)
    .values({
      participantId,
      status: 'enviado',
      blocoAtual: 10,
      blocosCompletos: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
      respostas: { '1': 5, '2': 3 },
      confiabilidadeNivel: 'alta',
      ia_att: '2',
      ia_soc: '0',
      ia_acq: '0',
      ia_cons: '0',
      ia_ext: '0',
      enviadoEm: NOW,
      calculadoEm: NOW,
      createdAt: NOW,
      updatedAt: NOW,
    })
    .$returningId();
  return row!.id;
}

async function seedScore(assessmentId: number, participantId: number): Promise<void> {
  await client.db.insert(externalProfileScores).values({
    externalAssessmentId: assessmentId,
    participantId,
    post_assert: '55.00',
    equ_indice: '60.00',
    perfilComportamental: 'Perfil Equilibrado',
    vetorDominante: 'mot_maestria',
    vetorSustentacao: 'mot_lideranca',
    vetorNegligenciado: 'mot_seguranca',
    top3Assinatura: ['ass_sabed', 'ass_coragem', 'ass_humanid'],
    flags: {},
    expandidoJson: minimalExpandido(),
    expandidoGeradoEm: NOW,
  });
}

describe('buildExternalProfileRespostasView', () => {
  it('devolve respostas e metadados do participante', async () => {
    const pid = await seedParticipante('resp-ok@externo.local');
    await seedAssessment(pid);
    const view: ExternalRespostasView | null = await buildExternalProfileRespostasView(
      client.db,
      pid,
    );
    expect(view).not.toBeNull();
    expect(view?.nome).toBe('Carla Externa');
    expect(view?.status).toBe('enviado');
    expect(view?.codigo).toMatch(/^AP-ROIP-\d{8}-\d{4}$/);
    expect(view?.respostas).toEqual({ '1': 5, '2': 3 });
  });

  it('participante sem tentativa -> null', async () => {
    const pid = await seedParticipante('resp-sem@externo.local');
    const view = await buildExternalProfileRespostasView(client.db, pid);
    expect(view).toBeNull();
  });
});

describe('via Super Admin do PDF (DI + regeneracao)', () => {
  it('prepara o HTML consistente com os facades injetados', async () => {
    const pid = await seedParticipante('sa-pdf-ok@externo.local');
    const aid = await seedAssessment(pid);
    await seedScore(aid, pid);

    const { db } = getSaPdfDbClient();
    const now = getSaPdfNow()();
    const prepared = await prepareExternalProfilePdfHtml({
      db,
      participantId: pid,
      now,
      ensureExpandido: getSaPdfEnsure().ensureExpandido,
    });
    expect(prepared.kind).toBe('ok');
    if (prepared.kind === 'ok') {
      const bytes = await getSaPdfRenderer().renderPdf(prepared.html);
      expect(bytes).toEqual(PDF_BYTES);
      expect(prepared.html).toContain('Carla Externa');
    }
  });

  it('participante sem score consistente -> nao_disponivel', async () => {
    const pid = await seedParticipante('sa-pdf-sem@externo.local');
    const { db } = getSaPdfDbClient();
    const prepared = await prepareExternalProfilePdfHtml({
      db,
      participantId: pid,
      now: NOW,
      ensureExpandido: getSaPdfEnsure().ensureExpandido,
    });
    expect(prepared.kind).toBe('nao_disponivel');
  });
});
