// ROIP APP 9BOX — Route Handler `POST /api/demo/perfil-individual/save-block`
// (ME-D3a, EMENDA CANONICA Opcao A).
//
// Escreve o progresso de UM bloco de 8 itens do Perfil Individual EXTERNO.
// Projeto paralelo ao `/api/portal/save-profile-block`: mesma semantica de
// merge canonico + avanco de `blocoAtual` + regra de janela de volta
// unica, mas autenticado por `externalProfileToken` (guard por
// participantId) e gravando no silo. Isolamento B1: sem companyId.
//
// Recebe `{ externalToken, assessmentId, bloco, respostas }`. Verifica o
// token, valida guard cruzado (a tentativa pertence ao participante do
// token) e status `em_andamento`, valida o bloco e a completude dos 8
// itens, grava o UPDATE atomico (merge + blocosCompletos + blocoAtual).
//
// S366: este arquivo exporta apenas POST. RV-14: 1 statement por linha.

import { NextResponse } from 'next/server';

import { verifyExternalProfileToken } from '../../../../../server/auth/externalProfileToken';
import {
  getExternalProfileAssessmentById,
  updateExternalProfileProgresso,
} from '../../../../../server/services/externalProfileAssessments';
import { NUM_BLOCOS_TOTAL } from '../../../../../server/services/individualProfileEngine';

import {
  MSG_ASSESSMENT_NAO_EM_ANDAMENTO,
  MSG_ASSESSMENT_NAO_ENCONTRADO,
  MSG_ASSESSMENT_TITULAR_MISMATCH,
  MSG_BLOCO_FORA_DE_RANGE,
  MSG_BLOCO_INCOMPLETO,
  MSG_BLOCO_JA_COMPLETO_TRAVADO,
  MSG_BODY_MALFORMED,
  MSG_EXPIRED_TOKEN,
  MSG_INVALID_TOKEN,
  MSG_MISSING_TOKEN,
  MSG_UNEXPECTED,
  bloqueEstaCompleto,
  getDbClient,
  getNowFn,
  type SaveExternalBlockSuccess,
} from './internals';

interface RequestBody {
  externalToken: unknown;
  assessmentId: unknown;
  bloco: unknown;
  respostas: unknown;
}

function normalizeRespostas(raw: unknown): Record<string, string | number> | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const rec = raw as Record<string, unknown>;
  const out: Record<string, string | number> = {};
  for (const [k, v] of Object.entries(rec)) {
    if (typeof v === 'string' || typeof v === 'number') out[k] = v;
  }
  return out;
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

  const assessmentId = body.assessmentId;
  const bloco = body.bloco;
  const respostasBloco = normalizeRespostas(body.respostas);
  if (
    typeof assessmentId !== 'number' ||
    !Number.isInteger(assessmentId) ||
    assessmentId <= 0 ||
    typeof bloco !== 'number' ||
    !Number.isInteger(bloco) ||
    respostasBloco === null
  ) {
    return NextResponse.json({ msg: MSG_BODY_MALFORMED }, { status: 400 });
  }

  if (bloco < 1 || bloco > NUM_BLOCOS_TOTAL) {
    return NextResponse.json({ msg: MSG_BLOCO_FORA_DE_RANGE }, { status: 400 });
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
    const row = await getExternalProfileAssessmentById(db, assessmentId);
    if (!row) {
      return NextResponse.json({ msg: MSG_ASSESSMENT_NAO_ENCONTRADO }, { status: 404 });
    }
    if (row.participantId !== participantId) {
      return NextResponse.json({ msg: MSG_ASSESSMENT_TITULAR_MISMATCH }, { status: 403 });
    }
    if (row.status !== 'em_andamento') {
      return NextResponse.json({ msg: MSG_ASSESSMENT_NAO_EM_ANDAMENTO }, { status: 409 });
    }

    if (!bloqueEstaCompleto(bloco, respostasBloco)) {
      return NextResponse.json({ msg: MSG_BLOCO_INCOMPLETO }, { status: 400 });
    }

    const blocosCompletosAtual = Array.isArray(row.blocosCompletos)
      ? row.blocosCompletos.filter((v): v is number => typeof v === 'number' && Number.isInteger(v))
      : [];
    const jaEstavaCompleto = blocosCompletosAtual.includes(bloco);
    if (jaEstavaCompleto && row.blocoAtual !== bloco + 1) {
      return NextResponse.json({ msg: MSG_BLOCO_JA_COMPLETO_TRAVADO }, { status: 409 });
    }

    const respostasAtuais =
      row.respostas !== null && typeof row.respostas === 'object'
        ? (row.respostas as Record<string, unknown>)
        : {};
    const respostasMescladas: Record<string, string | number> = {};
    for (const [k, v] of Object.entries(respostasAtuais)) {
      if (typeof v === 'string' || typeof v === 'number') respostasMescladas[k] = v;
    }
    for (const [k, v] of Object.entries(respostasBloco)) {
      respostasMescladas[k] = v;
    }

    const blocosCompletosNovo = blocosCompletosAtual.includes(bloco)
      ? blocosCompletosAtual
      : [...blocosCompletosAtual, bloco].sort((a, b) => a - b);
    const blocoAtualNovo = Math.min(bloco + 1, NUM_BLOCOS_TOTAL);

    await updateExternalProfileProgresso(db, assessmentId, {
      blocoAtual: blocoAtualNovo,
      blocosCompletos: blocosCompletosNovo,
      respostas: respostasMescladas,
      updatedAt: now,
    });

    const body200: SaveExternalBlockSuccess = {
      participantId,
      assessmentId,
      blocoAtual: blocoAtualNovo,
      blocosCompletos: blocosCompletosNovo,
      totalBlocos: NUM_BLOCOS_TOTAL,
    };
    return NextResponse.json(body200, { status: 200 });
  } catch {
    return NextResponse.json({ msg: MSG_UNEXPECTED }, { status: 500 });
  }
}
