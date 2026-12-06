// ROIP APP 9BOX — teste estrutural do PDF externo (ME-D4b). Sem banco
// (readFileSync). Protege o contrato: template externo reusa o corpo
// interno e o CSS base, aplica capa e rodape do AD2; o endpoint monta via
// o orquestrador e faz stream de PDF; a tela de resultado liga o download.

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

const ROOT = resolve(__dirname, '../..');
const read = (rel: string): string => readFileSync(resolve(ROOT, rel), 'utf-8');

describe('ME-D4b — template do PDF externo', () => {
  const src = read('src/server/pdf-templates/externalProfilePdfTemplate.ts');

  it('reusa o corpo interno e o CSS base (acoplamento unidirecional)', () => {
    expect(src).toContain('renderConteudoSecoes');
    expect(src).toContain('LAYOUT_BASE_CSS');
    expect(src).toContain('individualProfileTemplate');
  });

  it('aplica a capa e o rodape do AD2 (marca, relatorio completo, WhatsApp)', () => {
    expect(src).toContain('Perfil Individual');
    expect(src).toContain('Relatório completo');
    expect(src).toContain('wa.me/5516991272546');
    expect(src).toContain('Documento confidencial');
  });
});

describe('ME-D4b — endpoint de download', () => {
  const src = read('src/app/api/demo/perfil-individual/pdf/route.ts');

  it('monta via orquestrador e faz stream application/pdf', () => {
    expect(src).toContain('prepareExternalProfilePdfHtml');
    expect(src).toContain('renderPdf');
    expect(src).toContain('application/pdf');
    expect(src).toContain('content-disposition');
  });
});

describe('codigo canonico AP-ROIP (ponto unico)', () => {
  const src = read('src/lib/demonstracoes/externalProfileCodigo.ts');

  it('monta o codigo no formato AP-ROIP-AAAAMMDD-XXXX', () => {
    expect(src).toContain('AP-ROIP-');
    expect(src).toContain('padStart(4');
  });
});

describe('ME-D4b — download na tela de resultado', () => {
  const src = read('src/app/perfil-individual/ExternalPerfilIndividualResponder.tsx');

  it('liga o botao de download ao endpoint do PDF', () => {
    expect(src).toContain('/api/demo/perfil-individual/pdf');
    expect(src).toContain('Baixar PDF');
    expect(src).toContain('handleBaixarPdf');
  });

  it('exibe o relatorio embutido na tela consistente (ME-D6)', () => {
    expect(src).toContain('<iframe');
    expect(src).toContain('carregarPdfInline');
  });
});

describe('ME-D6 — capa redesenhada do PDF externo', () => {
  const src = read('src/server/pdf-templates/externalProfilePdfTemplate.ts');

  it('tem logo com tagline, bloco Sobre e registro do relatorio na capa', () => {
    expect(src).toContain('ext-tagline');
    expect(src).toContain('ext-sobre');
    expect(src).toContain('Registro do relatório');
    expect(src).toContain('Sobre este relatório');
  });

  it('rodape usa textos fixos, nao named strings', () => {
    expect(src).toContain('Documento confidencial');
    expect(src).not.toContain('string-set');
  });

  it('rodape externo sem linha fragmentada (ME-D7)', () => {
    expect(src).toContain('border-top: none');
  });
});
