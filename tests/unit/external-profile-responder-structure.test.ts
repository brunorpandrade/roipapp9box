// ROIP APP 9BOX — teste estrutural (L129) da ME-D3b: UI do fluxo de
// resposta do portal EXTERNO do Perfil Individual.
//
// Protege contra regressao silenciosa do contrato de UI do portal
// externo, sem banco (readFileSync). Garante: a casca externa existe e
// e paralela (nao importa o FormShell interno), fala com os 3 endpoints
// do silo, reusa o catalogo canonico, ramifica o resultado
// (consistente/inconsistente), e a entrada religa start -> token ->
// responder.

import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

const REPO_ROOT = resolve(__dirname, '../..');

function readSrc(rel: string): string {
  return readFileSync(resolve(REPO_ROOT, rel), 'utf-8');
}

const RESPONDER = 'src/app/perfil-individual/ExternalPerfilIndividualResponder.tsx';
const ENTRADA = 'src/app/perfil-individual/PerfilIndividualEntradaClient.tsx';
const START = 'src/app/api/demo/perfil-individual/start/route.ts';

describe('ME-D3b — arquivos canonicos da UI externa', () => {
  it.each([RESPONDER, ENTRADA, START])('arquivo %s existe', (path) => {
    expect(existsSync(resolve(REPO_ROOT, path))).toBe(true);
  });
});

describe('ME-D3b — casca externa paralela (nao toca a plataforma)', () => {
  const src = readSrc(RESPONDER);

  it('NAO importa o PerfilIndividualFormShell interno (projeto paralelo)', () => {
    expect(src).not.toContain('components/instruments/PerfilIndividualFormShell');
    expect(src).not.toContain('import { PerfilIndividualFormShell');
  });

  it('reusa o catalogo canonico do instrumento', () => {
    expect(src).toContain("from '../../lib/instruments/perfilIndividualCatalog'");
    expect(src).toContain('itensDoBlocoUx');
  });

  it('fala com os 3 endpoints do silo externo', () => {
    expect(src).toContain('/api/demo/perfil-individual/form-state');
    expect(src).toContain('/api/demo/perfil-individual/save-block');
    expect(src).toContain('/api/demo/perfil-individual/submit');
  });

  it('autentica por externalToken e nao chama endpoints internos do portal', () => {
    expect(src).toContain('externalToken');
    expect(src).not.toContain('/api/portal/');
  });

  it('ramifica o resultado consistente vs inconsistente', () => {
    expect(src).toContain('inconsistente_baixa_confiabilidade');
    expect(src).toContain("kind: 'consistente'");
    expect(src).toContain("kind: 'inconsistente'");
  });
});

describe('ME-D3b — religacao da entrada externa', () => {
  const src = readSrc(ENTRADA);

  it('renderiza a casca de resposta apos o start', () => {
    expect(src).toContain('ExternalPerfilIndividualResponder');
    expect(src).toContain("phase === 'responder'");
  });

  it('captura o externalToken da resposta do start', () => {
    expect(src).toContain('externalToken');
    expect(src).toContain('setExternalToken');
  });

  it('oferece refazer (volta ao inicio no caso inconsistente)', () => {
    expect(src).toContain('onRefazer');
    expect(src).toContain('function refazer');
  });
});

describe('ME-D3b — start emite o token de sessao externo', () => {
  const src = readSrc(START);

  it('assina e retorna o externalToken no corpo 201', () => {
    expect(src).toContain('signExternalProfileToken');
    expect(src).toContain('externalToken');
  });
});
