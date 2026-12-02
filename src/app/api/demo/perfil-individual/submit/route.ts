// ROIP APP 9BOX — Route Handler `POST /api/demo/perfil-individual/submit`
// (ME-D3a, EMENDA CANONICA Opcao A).
//
// Submete o Perfil Individual EXTERNO: aciona o motor externo (5 camadas)
// sobre a tentativa do silo e ramifica consistente vs inconsistente.
// Projeto paralelo ao `/api/portal/submit-profile-assessment`: mesmo
// contrato de resultado, autenticado por `externalProfileToken` (guard por
// participantId), sem companyId e sem placeholder.
//
// Recebe `{ externalToken, assessmentId }`. Verifica o token, valida guard
// cruzado + status `em_andamento`, valida completude (10 blocos + 80
// itens), aciona o motor externo via Facade DI in-band. Segundo submit da
// mesma tentativa retorna 409 (status ja terminal) sem acionar o motor.
//
// S366: este arquivo exporta apenas POST. RV-14: 1 statement por linha.

import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';

import { externalProfileAssessments } from '../../../../../db/schema';
import { verifyExternalProfileToken } from '../../../../../server/auth/externalProfileToken';

import {
  MSG_ASSESSMENT_INCOMPLETO,
  MSG_ASSESSMENT_JA_ENVIADA,
  MSG_ASSESSMENT_NAO_ENCONTRADO,
  MSG_ASSESSMENT_TITULAR_MISMATCH,
  MSG_BODY_MALFORMED,
  MSG_EXPIRED_TOKEN,
  MSG_INVALID_TOKEN,
  MSG_MISSING_TOKEN,
  MSG_UNEXPECTED,
  getDbClient,
  getExternalReportFactory,
  getExternalSubmitEngine,
  getNowFn,
  todosOs10BlocosConcluidos,
  todosOs80Presentes,
  type SubmitExternalSuccess,
} from './internals';

interface RequestBody {
  externalToken: unknown;
  assessmentId: unknown;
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
  if (typeof assessmentId !== 'number' || !Number.isInteger(assessmentId) || assessmentId <= 0) {
    return NextResponse.json({ msg: MSG_BODY_MALFORMED }, { status: 400 });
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
    const [row] = await db
      .select()
      .from(externalProfileAssessments)
      .where(eq(externalProfileAssessments.id, assessmentId))
      .limit(1);
    if (!row) {
      return NextResponse.json({ msg: MSG_ASSESSMENT_NAO_ENCONTRADO }, { status: 404 });
    }
    if (row.participantId !== participantId) {
      return NextResponse.json({ msg: MSG_ASSESSMENT_TITULAR_MISMATCH }, { status: 403 });
    }
    if (row.status !== 'em_andamento') {
      return NextResponse.json({ msg: MSG_ASSESSMENT_JA_ENVIADA }, { status: 409 });
    }

    const blocosCompletos = Array.isArray(row.blocosCompletos)
      ? row.blocosCompletos.filter((v): v is number => typeof v === 'number' && Number.isInteger(v))
      : [];
    const respostas =
      row.respostas !== null && typeof row.respostas === 'object'
        ? (row.respostas as Record<string, unknown>)
        : {};
    if (!todosOs10BlocosConcluidos(blocosCompletos) || !todosOs80Presentes(respostas)) {
      return NextResponse.json({ msg: MSG_ASSESSMENT_INCOMPLETO }, { status: 400 });
    }

    const engine = getExternalSubmitEngine();
    const result = await engine.runExternalAssessment(db, assessmentId, now);

    // Consistente: dispara a geracao dos textos de IA fire-and-forget
    // (uma vez; cache imutavel). O submit nunca espera nem falha por
    // causa da IA. Em caso de falha, o cache fica NULL e a regeneracao
    // futura (ME-D4b, no download) resolve.
    if (result.motivo === 'consistente') {
      const reportFacade = getExternalReportFactory()(db);
      void reportFacade.triggerExternalProfileReport(assessmentId);
    }

    const body200: SubmitExternalSuccess = {
      participantId: result.participantId,
      assessmentId: result.externalAssessmentId,
      motivo: result.motivo,
      status: result.status,
      confiabilidadeNivel: result.confiabilidadeNivel,
      ia_att: result.ia_att,
      ia_soc: result.ia_soc,
      ia_acq: result.ia_acq,
      ia_cons: result.ia_cons,
      ia_ext: result.ia_ext,
      enviadoEm: result.enviadoEm.toISOString(),
    };
    return NextResponse.json(body200, { status: 200 });
  } catch {
    return NextResponse.json({ msg: MSG_UNEXPECTED }, { status: 500 });
  }
}
