// ROIP APP 9BOX — Route Handler `POST
// /api/super-admin/demonstracoes/perfil-individual/pdf` (ME-D5b).
//
// Regenera e devolve o PDF completo do Perfil Individual externo sob
// demanda (sem armazenar o binario, item 2.15), para o modal do dashboard
// do Super Admin. Reusa `prepareExternalProfilePdfHtml`; a diferenca do
// download externo e a autenticacao (sessao de Super Admin) e o
// `participantId`, que vem do corpo. Acesso restrito via
// `getServerSession` + narrowing `kind === 'super_admin'`.
//
// S366: este arquivo exporta apenas POST. RV-14: 1 statement por linha.

import { NextResponse } from 'next/server';

import { getServerSession } from '../../../../../../server/session/serverSession';
import {
  prepareExternalProfilePdfHtml,
  type PrepareExternalPdfResult,
} from '../../../../../../server/services/externalProfilePdf';

import { getSaPdfDbClient, getSaPdfEnsure, getSaPdfNow, getSaPdfRenderer } from './internals';

interface PdfBody {
  participantId: unknown;
}

export async function POST(req: Request): Promise<NextResponse> {
  const session = await getServerSession();
  if (session === null) {
    return NextResponse.json({ error: 'sessao_ausente' }, { status: 401 });
  }
  if (session.kind !== 'super_admin') {
    return NextResponse.json({ error: 'acesso_negado' }, { status: 403 });
  }

  let body: PdfBody;
  try {
    body = (await req.json()) as PdfBody;
  } catch {
    return NextResponse.json({ error: 'payload_invalido' }, { status: 400 });
  }
  const participantId = body.participantId;
  if (typeof participantId !== 'number' || !Number.isInteger(participantId) || participantId <= 0) {
    return NextResponse.json({ error: 'payload_invalido' }, { status: 400 });
  }

  const now = getSaPdfNow()();
  const { db } = getSaPdfDbClient();

  try {
    const prepared: PrepareExternalPdfResult = await prepareExternalProfilePdfHtml({
      db,
      participantId,
      now,
      ensureExpandido: getSaPdfEnsure().ensureExpandido,
    });
    if (prepared.kind === 'nao_disponivel') {
      return NextResponse.json({ error: 'nao_disponivel' }, { status: 404 });
    }
    if (prepared.kind === 'processando') {
      return NextResponse.json({ error: 'processando' }, { status: 503 });
    }

    const bytes = await getSaPdfRenderer().renderPdf(prepared.html);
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
    return NextResponse.json({ error: 'erro_inesperado' }, { status: 500 });
  }
}
