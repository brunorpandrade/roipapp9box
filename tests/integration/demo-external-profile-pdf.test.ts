// ROIP APP 9BOX — teste de integracao do endpoint de PDF externo
// (ME-D4b). Contra MySQL real; `pdfRenderer` e o ensure de textos sao
// injetados por stub (nenhum chromium nem IA real). Cobre: download
// consistente com cache presente -> 200 application/pdf; participante sem
// resultado -> 404; e o builder/codigo deterministicos.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { inArray } from 'drizzle-orm';

import { closeDbClient, createDbClient, type RoipDbClient } from '../../src/db/client';
import {
  externalProfileAssessments,
  externalProfileParticipants,
  externalProfileScores,
} from '../../src/db/schema';
import { signExternalProfileToken } from '../../src/server/auth/externalProfileToken';
import type { PdfRendererFacade } from '../../src/server/services/pdfRenderer';
import { buildExternalProfilePdfHtml } from '../../src/server/services/externalProfilePdf';
import { montarCodigoAP } from '../../src/lib/demonstracoes/externalProfileCodigo';
import { POST as pdfPOST } from '../../src/app/api/demo/perfil-individual/pdf/route';
import {
  __setEnsureExternalTexts,
  __setExternalPdfDbClient,
  __setExternalPdfNow,
  __setExternalPdfRenderer,
} from '../../src/app/api/demo/perfil-individual/pdf/internals';

const TEST_URL =
  process.env.DATABASE_URL_TEST ?? 'mysql://root:roip_local_root@127.0.0.1:3306/roip_test';

process.env.JWT_SECRET = 'test-secret-roip-med4b-external-pdf';
process.env.DATABASE_URL = TEST_URL;

const NOW_FIXO = new Date('2026-12-02T10:00:00Z');
const PDF_BYTES = new Uint8Array([0x25, 0x50, 0x44, 0x46]); // "%PDF"

let client: RoipDbClient;
const createdParticipantIds: number[] = [];

const stubRenderer: PdfRendererFacade = {
  renderPdf: (): Promise<Uint8Array> => Promise.resolve(PDF_BYTES),
};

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

beforeAll(async () => {
  client = createDbClient(TEST_URL);
  __setExternalPdfDbClient(client);
  __setExternalPdfNow(() => NOW_FIXO);
  __setExternalPdfRenderer(stubRenderer);
  __setEnsureExternalTexts({ ensureExpandido: (): Promise<void> => Promise.resolve() });
});

afterAll(async () => {
  __setExternalPdfDbClient(null);
  __setExternalPdfNow(null);
  __setExternalPdfRenderer(null);
  __setEnsureExternalTexts(null);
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
      nomeCompleto: 'Mariana Externa',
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
  status: 'enviado' | 'em_andamento',
): Promise<number> {
  const [row] = await client.db
    .insert(externalProfileAssessments)
    .values({
      participantId,
      status,
      blocoAtual: 10,
      blocosCompletos: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
      respostas: {},
      confiabilidadeNivel: 'alta',
      ia_att: '2',
      ia_soc: '0',
      ia_acq: '0',
      ia_cons: '0',
      ia_ext: '0',
      enviadoEm: NOW_FIXO,
      calculadoEm: NOW_FIXO,
      createdAt: NOW_FIXO,
      updatedAt: NOW_FIXO,
    })
    .$returningId();
  return row!.id;
}

async function seedScore(
  assessmentId: number,
  participantId: number,
  comCache: boolean,
): Promise<void> {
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
    ...(comCache ? { expandidoJson: minimalExpandido(), expandidoGeradoEm: NOW_FIXO } : {}),
  });
}

async function callPdf(body: unknown) {
  const req = new Request('http://localhost/api/demo/perfil-individual/pdf', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  return await pdfPOST(req);
}

describe('POST /api/demo/perfil-individual/pdf', () => {
  it('consistente com cache -> 200 application/pdf', async () => {
    const pid = await seedParticipante('pdf-ok@externo.local');
    const aid = await seedAssessment(pid, 'enviado');
    await seedScore(aid, pid, true);
    const token = await signExternalProfileToken({ participantId: pid });
    const res = await callPdf({ externalToken: token });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/pdf');
  });

  it('participante sem resultado consistente -> 404', async () => {
    const pid = await seedParticipante('pdf-sem@externo.local');
    await seedAssessment(pid, 'em_andamento');
    const token = await signExternalProfileToken({ participantId: pid });
    const res = await callPdf({ externalToken: token });
    expect(res.status).toBe(404);
  });

  it('token ausente -> 400', async () => {
    const res = await callPdf({});
    expect(res.status).toBe(400);
  });
});

describe('builder e codigo', () => {
  it('montarCodigoAP formata AP-ROIP-AAAAMMDD-XXXX', () => {
    expect(montarCodigoAP(7, new Date('2026-12-02T10:00:00Z'))).toBe('AP-ROIP-20261202-0007');
  });

  it('buildExternalProfilePdfHtml produz HTML com nome e codigo', async () => {
    const pid = await seedParticipante('pdf-build@externo.local');
    const aid = await seedAssessment(pid, 'enviado');
    await seedScore(aid, pid, true);
    const [score] = await client.db
      .select()
      .from(externalProfileScores)
      .where(inArray(externalProfileScores.participantId, [pid]))
      .limit(1);
    const [assessment] = await client.db
      .select()
      .from(externalProfileAssessments)
      .where(inArray(externalProfileAssessments.id, [aid]))
      .limit(1);
    const html = buildExternalProfilePdfHtml({
      score: score!,
      assessment: assessment!,
      nomeParticipante: 'Mariana Externa',
      now: NOW_FIXO,
    });
    expect(html).toContain('Mariana Externa');
    expect(html).toContain('AP-ROIP-');
    expect(html).toContain('Relatório completo');
  });
});
