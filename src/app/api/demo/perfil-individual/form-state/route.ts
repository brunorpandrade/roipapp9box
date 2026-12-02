// ROIP APP 9BOX — Route Handler `POST /api/demo/perfil-individual/form-state`
// (ME-D3a, EMENDA CANONICA Opcao A).
//
// Leitura/criacao do estado de preenchimento do Perfil Individual EXTERNO.
// Projeto paralelo ao `/api/portal/profile-form-state`: mesma forma de
// contrato, mas autenticado por `externalProfileToken` (participantId) e
// gravando no silo (externalProfileAssessments). Isolamento B1: sem
// companyId, sem placeholder.
//
// Fluxo: verifica o token; resolve a tentativa mais recente do
// participante. Ausente -> cria `em_andamento` (blocoAtual=1, respostas={},
// blocosCompletos=[]). `em_andamento` -> retoma (idempotente). Terminal
// (enviado/inconsistente) -> 409 (o externo refaz por novo start).
//
// S366: este arquivo exporta apenas POST; o resto em `./internals.ts`.
// RV-14: um statement por linha, largura maxima 100 colunas.

import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';

import { externalProfileAssessments } from '../../../../../db/schema';
import { verifyExternalProfileToken } from '../../../../../server/auth/externalProfileToken';
import {
  getLatestExternalProfileAssessmentByParticipant,
  insertExternalProfileAssessment,
} from '../../../../../server/services/externalProfileAssessments';
import {
  NUM_BLOCOS_TOTAL,
  NUM_ITENS_POR_BLOCO,
} from '../../../../../server/services/individualProfileEngine';

import {
  MSG_BODY_MALFORMED,
  MSG_EXPIRED_TOKEN,
  MSG_INVALID_TOKEN,
  MSG_JA_RESPONDIDO,
  MSG_MISSING_TOKEN,
  MSG_UNEXPECTED,
  getDbClient,
  getNowFn,
  type ExternalFormStateSuccess,
} from './internals';

interface RequestBody {
  externalToken: unknown;
}

function rowToSuccess(
  row: typeof externalProfileAssessments.$inferSelect,
): ExternalFormStateSuccess {
  const blocosCompletos = Array.isArray(row.blocosCompletos)
    ? row.blocosCompletos.filter((v): v is number => typeof v === 'number' && Number.isInteger(v))
    : [];
  const respostas: Record<string, string | number> = {};
  if (row.respostas !== null && typeof row.respostas === 'object') {
    for (const [k, v] of Object.entries(row.respostas as Record<string, unknown>)) {
      if (typeof v === 'string' || typeof v === 'number') respostas[k] = v;
    }
  }
  return {
    participantId: row.participantId,
    assessmentId: row.id,
    blocoAtual: row.blocoAtual,
    blocosCompletos,
    respostas,
    totalBlocos: NUM_BLOCOS_TOTAL,
    itensPorBloco: NUM_ITENS_POR_BLOCO,
  };
}

export async function POST(req: Request): Promise<NextResponse> {
  let body: RequestBody;
  try {
    body = (await req.json()) as RequestBody;
  } catch {
    return NextResponse.json({ msg: MSG_BODY_MALFORMED }, { status: 400 });
  }

  const rawToken = body.externalToken;
  if (typeof rawToken !== 'string' || rawToken.length === 0) {
    return NextResponse.json({ msg: MSG_MISSING_TOKEN }, { status: 400 });
  }

  const verified = await verifyExternalProfileToken(rawToken);
  if (!verified.valid) {
    const msg = verified.reason === 'expired' ? MSG_EXPIRED_TOKEN : MSG_INVALID_TOKEN;
    return NextResponse.json({ msg }, { status: 401 });
  }

  const { participantId } = verified.claims;
  const now = getNowFn()();
  const { db } = getDbClient();

  try {
    const latest = await getLatestExternalProfileAssessmentByParticipant(db, participantId);
    if (latest) {
      if (latest.status !== 'em_andamento') {
        return NextResponse.json({ msg: MSG_JA_RESPONDIDO }, { status: 409 });
      }
      return NextResponse.json(rowToSuccess(latest), { status: 200 });
    }

    const insertedId = await insertExternalProfileAssessment(db, {
      participantId,
      status: 'em_andamento',
      blocoAtual: 1,
      blocosCompletos: [],
      respostas: {},
      createdAt: now,
      updatedAt: now,
    });

    const [created] = await db
      .select()
      .from(externalProfileAssessments)
      .where(eq(externalProfileAssessments.id, insertedId))
      .limit(1);
    if (!created) {
      return NextResponse.json({ msg: MSG_UNEXPECTED }, { status: 500 });
    }
    return NextResponse.json(rowToSuccess(created), { status: 200 });
  } catch {
    return NextResponse.json({ msg: MSG_UNEXPECTED }, { status: 500 });
  }
}
