// ROIP APP 9BOX — registry canonico dos instrumentos da secao
// Demonstracoes (ME-D1 — fundacao do Perfil Individual externo).
//
// EMENDA CANONICA (Opcao A, aprovada por Bruno em 01/12/2026). A secao
// Demonstracoes e o portal externo sao feature nova, fora do DOC 02
// §9/§10 e do DOC 05 §2.7/§3.1 vigentes. Esta ME acrescenta os itens e
// documenta a emenda para consolidacao posterior no Bloco 3. Precedente
// do proprio projeto: CC039 e ME-057b (menu §2.7), ME-B9.10 (DOC 02).
//
// Catalogo ESTATICO — mesmo padrao de `instrumentsDemoRegistry`: os
// instrumentos de Demonstracoes sao conhecidos em codigo, nao sao dado
// de runtime. O estado operacional por instrumento (link ativo,
// contagens de participantes) vive nas tabelas do silo externo, criadas
// nas MEs seguintes, cada tabela com seu consumidor (RV-13).
//
// RV-13 — consumido por `src/app/super-admin/demonstracoes/page.tsx`.
// RV-14 — um statement por linha, largura maxima 100 colunas.

export interface ExternalInstrument {
  /** Slug canonico — segmento de rota sob `/super-admin/demonstracoes`. */
  readonly slug: string;
  /** Nome comercial exibido ao Super Admin e no portal externo. */
  readonly nome: string;
  /** Subtitulo curto do card. */
  readonly subtitulo: string;
  /** false enquanto o portal e os resultados do instrumento nao existem. */
  readonly disponivel: boolean;
}

const EXTERNAL_INSTRUMENTS: readonly ExternalInstrument[] = [
  {
    slug: 'perfil-individual',
    nome: 'Perfil Individual ROIPeople',
    subtitulo: 'Instrumento de perfil comportamental e de competencias.',
    disponivel: false,
  },
];

/** Lista imutavel dos instrumentos de Demonstracoes, na ordem canonica. */
export function listExternalInstruments(): readonly ExternalInstrument[] {
  return EXTERNAL_INSTRUMENTS;
}
