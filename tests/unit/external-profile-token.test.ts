// ROIP APP 9BOX — teste unitario do `externalProfileToken` (ME-D3a).
// Cobre emissao, verificacao, TTL, expiracao e recusa de `kind` errado
// (um token do portal interno nunca e aceito como externo, e vice-versa).

import { describe, expect, it } from 'vitest';
import { SignJWT } from 'jose';

process.env.JWT_SECRET = 'test-secret-roip-med3a-external-token-unit';

import {
  EXTERNAL_PROFILE_TOKEN_TTL_SECONDS,
  signExternalProfileToken,
  verifyExternalProfileToken,
} from '../../src/server/auth/externalProfileToken';

const SECRET = new TextEncoder().encode(process.env.JWT_SECRET);

describe('externalProfileToken', () => {
  it('TTL canonico de 60 minutos', () => {
    expect(EXTERNAL_PROFILE_TOKEN_TTL_SECONDS).toBe(60 * 60);
  });

  it('sign -> verify devolve o participantId', async () => {
    const token = await signExternalProfileToken({ participantId: 42 });
    const result = await verifyExternalProfileToken(token);
    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.claims.kind).toBe('external-profile');
      expect(result.claims.participantId).toBe(42);
    }
  });

  it('token com kind do portal interno -> malformed', async () => {
    const portalLike = await new SignJWT({ kind: 'portal', companyId: 1, titularType: 'employee' })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject('42')
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(SECRET);
    const result = await verifyExternalProfileToken(portalLike);
    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.reason).toBe('malformed');
    }
  });

  it('string invalida -> malformed', async () => {
    const result = await verifyExternalProfileToken('nao.e.um.jwt');
    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.reason).toBe('malformed');
    }
  });

  it('token expirado -> expired', async () => {
    const past = Math.floor(Date.now() / 1000) - 10;
    const expired = await new SignJWT({ kind: 'external-profile' })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject('42')
      .setIssuedAt(past - 60)
      .setExpirationTime(past)
      .sign(SECRET);
    const result = await verifyExternalProfileToken(expired);
    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.reason).toBe('expired');
    }
  });
});
