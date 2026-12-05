// ROIP APP 9BOX — Route Handler `POST /api/demo/perfil-individual/pdf`
// (ME-D4b, EMENDA CANONICA Opcao A).
//
// Regenera e devolve o PDF completo do Perfil Individual EXTERNO sob
// demanda, a partir do cache de IA (sem armazenar o binario, item 2.15).
// Autenticado por `externalProfileToken`. A resolucao do score, o ensure
// do texto e a montagem do HTML ficam em `prepareExternalProfilePdfHtml`
// (imports curtos, fora do route); aqui ficam token, DI e o stream.
//
// S366: este arquivo exporta apenas POST. RV-14: 1 statement por linha.

import { NextResponse } from 'next/server';

import { verifyExternalProfileToken } from '../../../../../server/auth/externalProfileToken';
import { prepareExternalProfilePdfHtml } from '../../../../../server/services/externalProfilePdf';

import {
  MSG_BODY_MALFORMED,
  MSG_EM_PROCESSAMENTO,
  MSG_EXPIRED_TOKEN,
  MSG_INVALID_TOKEN,
  MSG_MISSING_TOKEN,
  MSG_NAO_DISPONIVEL,
  MSG_UNEXPECTED,
  getDbClient,
  getEnsureExternalTexts,
  getNowFn,
  getPdfRenderer,
} from './internals';

interface RequestBody {
  externalToken: unknown;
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
    const prepared = await prepareExternalProfilePdfHtml({
      db,
      participantId,
      now,
      ensureExpandido: getEnsureExternalTexts().ensureExpandido,
    });
    if (prepared.kind === 'nao_disponivel') {
      return NextResponse.json({ msg: MSG_NAO_DISPONIVEL }, { status: 404 });
    }
    if (prepared.kind === 'processando') {
      return NextResponse.json({ msg: MSG_EM_PROCESSAMENTO }, { status: 503 });
    }

    const bytes = await getPdfRenderer().renderPdf(prepared.html);
    const filename = `perfil-individual-roipeople-${participantId}.pdf`;
    return new NextResponse(bytes as unknown as BodyInit, {
      status: 200,
      headers: {
        'content-type': 'application/pdf',
        'content-disposition': `attachment; filename="${filename}"`,
        'cache-control': 'no-store',
      },
    });
  } catch {
    return NextResponse.json({ msg: MSG_UNEXPECTED }, { status: 500 });
  }
}
