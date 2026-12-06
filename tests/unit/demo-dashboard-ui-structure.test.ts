// ROIP APP 9BOX — teste estrutural da UI do dashboard de Demonstracoes
// (ME-D5c). Sem DOM (readFileSync): protege o contrato da tela — card do
// catalogo clicavel, uso dos quatro endpoints, cards de metrica, link com
// copiar e toggle, modal com os tres botoes e o cruzamento do catalogo em
// "Visualizar respostas".

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

const ROOT = resolve(__dirname, '../..');
const read = (rel: string): string => readFileSync(resolve(ROOT, rel), 'utf-8');

describe('ME-D5c — catalogo linka para o dashboard', () => {
  const src = read('src/app/super-admin/demonstracoes/DemonstracoesClient.tsx');
  it('card disponivel vira link para a sub-rota do instrumento', () => {
    expect(src).toContain('/super-admin/demonstracoes/${instrumento.slug}');
  });
});

describe('ME-D5c — dashboard client', () => {
  const src = read(
    'src/app/super-admin/demonstracoes/perfil-individual/PerfilIndividualDashboardClient.tsx',
  );

  it('consome os quatro endpoints da secao', () => {
    expect(src).toContain('/api/super-admin/demonstracoes/perfil-individual/overview');
    expect(src).toContain('/api/super-admin/demonstracoes/perfil-individual/link');
    expect(src).toContain('/api/super-admin/demonstracoes/perfil-individual/pdf');
    expect(src).toContain('/api/super-admin/demonstracoes/perfil-individual/respostas');
  });

  it('tem os quatro cards de metrica', () => {
    expect(src).toContain('Participantes totais');
    expect(src).toContain('Perfis analisados');
    expect(src).toContain('Perfis inconsistentes');
    expect(src).toContain('Taxa de consistência');
  });

  it('link com copiar e toggle ativar/desativar', () => {
    expect(src).toContain('Copiar link');
    expect(src).toContain('Desativar');
    expect(src).toContain('Ativar');
  });

  it('modal com os tres botoes e a troca de rotulo', () => {
    expect(src).toContain('Baixar PDF');
    expect(src).toContain('Visualizar respostas');
    expect(src).toContain('Ver perfil individual');
  });

  it('cruza o catalogo canonico em Visualizar respostas', () => {
    expect(src).toContain('PERFIL_INDIVIDUAL_CATALOG');
    expect(src).toContain('LIKERT_LEGENDAS');
  });

  it('lista tem a coluna de tempo de resposta (ME-D6)', () => {
    expect(src).toContain('Tempo');
    expect(src).toContain('listaTempoStyle');
  });
});
