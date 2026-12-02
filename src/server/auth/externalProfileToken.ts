// ROIP APP 9BOX — modulo do `externalProfileToken` (ME-D3a).
//
// Token de sessao do portal EXTERNO do Perfil Individual (secao
// Demonstracoes). Projeto paralelo ao portal do colaborador: reusa as
// metricas e o motor ja definidos, mas nao compartilha a sessao de
// plataforma nem o `portalToken`. Isolamento B1: o claim NAO carrega
// `companyId`, `titularType` nem `titularId` — carrega apenas
// `participantId`, que referencia o silo `externalProfileParticipants`.
// Nenhum caminho interno da plataforma depende deste modulo.
//
// Mesma chave `JWT_SECRET` HS256 e mesma dependencia `jose` do
// `portalToken`, mas `kind: 'external-profile'` distinto — a verificacao
// recusa qualquer token que nao seja externo, e os endpoints internos
// (que so aceitam `kind: 'portal'`) jamais aceitam um token externo.
//
// Semantica de sessao: o token e emitido no `start` do participante e
// guardado no `sessionStorage` do navegador (duracao "ate fechamento da
// aba", espelhando o portal do colaborador). O JWT tem `exp` por
// seguranca: TTL 60 min, suficiente para os 80 itens do instrumento
// (mesma folga do `PORTAL_SESSION_TTL_SECONDS_PLATFORM_TEMP`).
//
// RV-12: zero SQL. RV-14: um statement por linha, 100 colunas.

import { jwtVerify, SignJWT } from 'jose';

/**
 * TTL do token externo (segundos). 60 min cobre a mediana de resposta
 * do Perfil Individual (80 itens em 10 blocos) com folga, alinhado ao
 * `PORTAL_SESSION_TTL_SECONDS_PLATFORM_TEMP` do portal interno.
 */
export const EXTERNAL_PROFILE_TOKEN_TTL_SECONDS = 60 * 60;

/** Claims de entrada para emissao do token externo. */
interface ExternalProfileTokenInput {
  participantId: number;
}

/** Claims verificados do token externo. */
interface ExternalProfileTokenClaims {
  kind: 'external-profile';
  participantId: number;
  expiresAtEpochSeconds: number;
}

/** Resultado: valido com claims ou invalido com motivo. */
type ExternalProfileVerifyResult =
  | { valid: true; claims: ExternalProfileTokenClaims }
  | { valid: false; reason: 'expired' | 'malformed' };

function getSecretKey(): Uint8Array {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length === 0) {
    throw new Error('JWT_SECRET ausente no ambiente — configure .env (ver .env.example)');
  }
  return new TextEncoder().encode(secret);
}

/**
 * Emite o token externo. Claims: `sub` = participantId, `kind:
 * 'external-profile'`, `iat`, `exp` = now + TTL. Captura `agora` em
 * segundos uma unica vez para iat e exp (padrao do `portalToken`,
 * evita drift de 1s entre `setIssuedAt` e `setExpirationTime`).
 */
export async function signExternalProfileToken(input: ExternalProfileTokenInput): Promise<string> {
  const agoraEpochSec = Math.floor(Date.now() / 1000);
  return new SignJWT({
    kind: 'external-profile',
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(String(input.participantId))
    .setIssuedAt(agoraEpochSec)
    .setExpirationTime(agoraEpochSec + EXTERNAL_PROFILE_TOKEN_TTL_SECONDS)
    .sign(getSecretKey());
}

/**
 * Verifica assinatura e expiracao. Nunca lanca — retorna invalidacao
 * discriminada. Claims fora do formato canonico (ou `kind` que nao seja
 * `external-profile`) caem em `malformed`.
 */
export async function verifyExternalProfileToken(
  token: string,
): Promise<ExternalProfileVerifyResult> {
  let payload: Record<string, unknown>;
  try {
    const result = await jwtVerify(token, getSecretKey(), { algorithms: ['HS256'] });
    payload = result.payload;
  } catch (err) {
    const code = (err as { code?: string }).code;
    if (code === 'ERR_JWT_EXPIRED') {
      return { valid: false, reason: 'expired' };
    }
    return { valid: false, reason: 'malformed' };
  }

  if (payload.kind !== 'external-profile') {
    return { valid: false, reason: 'malformed' };
  }
  const sub = typeof payload.sub === 'string' ? Number.parseInt(payload.sub, 10) : Number.NaN;
  const exp = payload.exp;
  if (!Number.isInteger(sub) || sub <= 0 || typeof exp !== 'number') {
    return { valid: false, reason: 'malformed' };
  }
  return {
    valid: true,
    claims: {
      kind: 'external-profile',
      participantId: sub,
      expiresAtEpochSeconds: exp,
    },
  };
}
