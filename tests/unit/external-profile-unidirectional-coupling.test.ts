// ROIP APP 9BOX — teste de unidirecionalidade do acoplamento do silo
// externo (ME-D4b). Trava a regra canonica: o interno exporta pecas que o
// silo externo consome, mas NENHUM arquivo da plataforma importa do silo
// externo. A direcao e sempre interno -> externo.
//
// Sem banco (readFileSync + varredura de src/). Qualquer `import ... from
// '...externalProfile...'` ou `from '.../perfil-individual/...'` em um
// arquivo FORA do silo reprova.

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

const SRC = resolve(__dirname, '../../src');

// Arquivos/pastas que SAO o silo externo (podem referenciar o silo). Alem
// dos services/auth/pdf com `externalProfile`/`externalInstrument` no
// nome, a ilha inclui o portal publico e a superficie de administracao da
// propria ferramenta na secao Demonstracoes do Super Admin (ME-D5) — esta
// consome o silo por desenho; a regra protege a PLATAFORMA, nao a ilha.
function ehSiloExterno(path: string): boolean {
  const p = path.replace(/\\/g, '/');
  return (
    /externalProfile/i.test(p) ||
    /externalInstrument/i.test(p) ||
    p.includes('/lib/demonstracoes/') ||
    p.includes('/app/perfil-individual/') ||
    p.includes('/app/api/demo/perfil-individual/') ||
    p.includes('/app/super-admin/demonstracoes/') ||
    p.includes('/app/api/super-admin/demonstracoes/')
  );
}

function listarTs(dir: string): string[] {
  const out: string[] = [];
  for (const nome of readdirSync(dir)) {
    const full = resolve(dir, nome);
    if (statSync(full).isDirectory()) {
      out.push(...listarTs(full));
    } else if (/\.tsx?$/.test(nome)) {
      out.push(full);
    }
  }
  return out;
}

// Linha de import/reexport que puxa um modulo do silo externo. O silo e
// sempre importado por caminho contendo `externalProfile` (services,
// auth, pdf-templates). Os caminhos genericos `/perfil-individual/`
// pertencem tambem ao interno (meu-portal, colaborador) e NAO sao
// marcador de silo — por isso a regra olha so `externalProfile`.
const IMPORT_SILO = /(?:import|export)\b[^;]*\bfrom\s+['"][^'"]*externalProfile[^'"]*['"]/;

describe('acoplamento unidirecional interno -> externo', () => {
  const arquivos = listarTs(SRC);

  it('ha arquivos de teste suficientes varridos (sanidade)', () => {
    expect(arquivos.length).toBeGreaterThan(100);
  });

  it('nenhum arquivo FORA do silo importa do silo externo', () => {
    const violacoes: string[] = [];
    for (const arq of arquivos) {
      if (ehSiloExterno(arq)) continue;
      const src = readFileSync(arq, 'utf-8');
      if (IMPORT_SILO.test(src)) {
        violacoes.push(arq.replace(SRC, 'src'));
      }
    }
    expect(violacoes).toEqual([]);
  });

  it('o template interno exporta o corpo reusado (renderConteudoSecoes)', () => {
    const tpl = readFileSync(
      resolve(SRC, 'server/pdf-templates/individualProfileTemplate.ts'),
      'utf-8',
    );
    expect(tpl).toContain('export function renderConteudoSecoes');
  });
});
