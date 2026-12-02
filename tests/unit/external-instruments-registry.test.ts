// ROIP APP 9BOX — teste do registry de instrumentos de Demonstracoes
// (ME-D1). Prova que o catalogo estatico expoe o Perfil Individual
// ROIPeople e que a lista e a fonte unica consumida pela pagina
// `/super-admin/demonstracoes` (RV-13).

import { describe, expect, it } from 'vitest';

import {
  listExternalInstruments,
  type ExternalInstrument,
} from '../../src/lib/demonstracoes/externalInstrumentsRegistry';

describe('externalInstrumentsRegistry — catalogo de Demonstracoes', () => {
  it('contem o Perfil Individual ROIPeople como primeiro instrumento', () => {
    const instrumentos = listExternalInstruments();
    expect(instrumentos.length).toBeGreaterThanOrEqual(1);
    const primeiro = instrumentos[0] as ExternalInstrument;
    expect(primeiro.slug).toBe('perfil-individual');
    expect(primeiro.nome).toBe('Perfil Individual ROIPeople');
    expect(primeiro.disponivel).toBe(false);
  });

  it('nao tem slugs duplicados', () => {
    const slugs = listExternalInstruments().map((i) => i.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
  });

  it('o nome do portal nunca usa a palavra "demonstracao" (decisao de Bruno)', () => {
    for (const instrumento of listExternalInstruments()) {
      expect(instrumento.nome.toLowerCase()).not.toContain('demonstra');
    }
  });
});
