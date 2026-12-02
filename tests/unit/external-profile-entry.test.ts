// ROIP APP 9BOX — teste unit da entrada do portal externo (ME-D2).
// Cobre a parte sem banco: a rota publica e a chave de rate limit.
// A persistencia e o route handler sao cobertos pelo teste de
// integracao external-profile-start (RV-11, MySQL).

import { describe, expect, it } from 'vitest';

import { isPublicRoute } from '../../src/lib/routes/matrix';
import { RATE_LIMITS } from '../../src/server/auth/rateLimit';

describe('portal externo — entrada (ME-D2)', () => {
  it('/perfil-individual e rota publica', () => {
    expect(isPublicRoute('/perfil-individual')).toBe(true);
  });

  it('sub-rotas do portal externo tambem sao publicas (prefixo)', () => {
    expect(isPublicRoute('/perfil-individual/resultado')).toBe(true);
  });

  it('o route handler da entrada e publico sob /api/', () => {
    expect(isPublicRoute('/api/demo/perfil-individual/start')).toBe(true);
  });

  it('a chave de rate limit da entrada externa esta declarada', () => {
    expect(RATE_LIMITS.externalProfileStart.op).toBe('external-profile-start');
    expect(RATE_LIMITS.externalProfileStart.max).toBe(10);
  });
});
