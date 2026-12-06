// ROIP APP 9BOX — Route Handler `POST /api/demo/perfil-individual/start`
// (ME-D2, EMENDA CANONICA Opcao A).
//
// Entrada do portal externo do Perfil Individual ROIPeople. A pessoa
// informa nome completo e e-mail e aceita o termo LGPD. Cria o
// participante no silo externo (sem companyId — isolamento B1) e
// registra o consentimento com a versao vigente do termo. A etapa de
// resposta ao instrumento e sua sessao sao da ME seguinte.
//
// Fluxo canonico:
//   a) valida payload: nomeCompleto nao vazio, e-mail valido,
//      consentAceito === true.
//   b) rate limit `{ip}:external-profile-start:anon` (anti-abuso em link
//      publico fixo).
//   c) cria participante (consentVersion = LGPD_TERM_VERSION,
//      consentAceitoEm = agora).
//   d) emite o token de sessao externo (ME-D3b): claim participantId,
//      TTL 60 min, guardado em estado pelo cliente (fluxo de pagina
//      unica) para percorrer o formulario sem sessao de plataforma.
//   e) 201 com { participant: { id, nomeCompleto }, externalToken }.
//
// Este arquivo exporta apenas POST (Next 15); o resto vive em
// `./internals.ts` (S366). RV-14: 1 statement por linha, 100 colunas.

import { NextResponse } from 'next/server';

import { buildRateLimitKey, RATE_LIMITS } from '../../../../../server/auth/rateLimit';
import { signExternalProfileToken } from '../../../../../server/auth/externalProfileToken';
import {
  createExternalParticipant,
  type NewExternalParticipant,
} from '../../../../../server/services/externalProfileParticipants';
import { getExternalInstrumentAtivo } from '../../../../../server/services/externalInstrumentState';
import { LGPD_TERM_VERSION } from '../../../../../lib/env';

import {
  MSG_CONSENT_REQUIRED,
  MSG_INVALID_EMAIL,
  MSG_INVALID_NAME,
  MSG_PORTAL_INATIVO,
  MSG_RATE_LIMIT,
  PORTAL_SLUG,
  getDbClient,
  getRateLimiter,
} from './internals';

const RATE_LIMIT_IP_UNKNOWN = 'unknown';
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface RequestBody {
  nomeCompleto: unknown;
  email: unknown;
  consentAceito: unknown;
}

interface StartSuccess {
  participant: {
    id: number;
    nomeCompleto: string;
  };
  externalToken: string;
}

function extractClientIp(headers: Headers): string {
  const forwarded = headers.get('x-forwarded-for');
  if (forwarded !== null) {
    const first = forwarded.split(',')[0]?.trim();
    if (first !== undefined && first.length > 0) return first;
  }
  const real = headers.get('x-real-ip');
  if (real !== null && real.length > 0) return real;
  return RATE_LIMIT_IP_UNKNOWN;
}

function normalizeName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().replace(/\s+/g, ' ');
  return trimmed.length >= 2 && trimmed.length <= 255 ? trimmed : null;
}

function normalizeEmail(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().toLowerCase();
  if (trimmed.length < 3 || trimmed.length > 255) return null;
  return EMAIL_REGEX.test(trimmed) ? trimmed : null;
}

export async function POST(req: Request): Promise<NextResponse> {
  let body: RequestBody;
  try {
    body = (await req.json()) as RequestBody;
  } catch {
    return NextResponse.json({ msg: MSG_INVALID_NAME }, { status: 400 });
  }

  const nomeCompleto = normalizeName(body.nomeCompleto);
  if (nomeCompleto === null) {
    return NextResponse.json({ msg: MSG_INVALID_NAME }, { status: 400 });
  }

  const email = normalizeEmail(body.email);
  if (email === null) {
    return NextResponse.json({ msg: MSG_INVALID_EMAIL }, { status: 400 });
  }

  if (body.consentAceito !== true) {
    return NextResponse.json({ msg: MSG_CONSENT_REQUIRED }, { status: 400 });
  }

  const { db } = getDbClient();
  const portalAtivo = await getExternalInstrumentAtivo(db, PORTAL_SLUG);
  if (!portalAtivo) {
    return NextResponse.json({ msg: MSG_PORTAL_INATIVO }, { status: 403 });
  }

  const ip = extractClientIp(req.headers);
  const rule = RATE_LIMITS.externalProfileStart;
  const key = buildRateLimitKey(ip, rule.op, 'anon');
  const rateLimiter = getRateLimiter();

  const status = rateLimiter.check(key, rule);
  if (status.blocked) {
    return NextResponse.json(
      { msg: MSG_RATE_LIMIT, retryAfterSeconds: status.retryAfterSeconds },
      { status: 429 },
    );
  }

  const data: NewExternalParticipant = {
    nomeCompleto,
    email,
    consentVersion: LGPD_TERM_VERSION,
    consentAceitoEm: new Date(),
  };
  const id = await createExternalParticipant(db, data);

  rateLimiter.registerFailure(key, rule);

  const externalToken = await signExternalProfileToken({ participantId: id });
  const body201: StartSuccess = { participant: { id, nomeCompleto }, externalToken };
  return NextResponse.json(body201, { status: 201 });
}
