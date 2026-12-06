// ROIP APP 9BOX — template do PDF do Perfil Individual EXTERNO (ME-D4b).
//
// Projeto paralelo ao template interno, com acoplamento UNIDIRECIONAL
// canonico: reusa por import o corpo do relatorio (`renderConteudoSecoes`)
// e os utilitarios de layout (`LAYOUT_BASE_CSS`, `escapeHtml`) do template
// interno. O corpo e identico ao da plataforma por construcao (requisito
// do item 2.15). O interno NUNCA importa este arquivo; a direcao e sempre
// interno -> externo (travado pelo teste de unidirecionalidade).
//
// O que e proprio do externo (sem empresa, item 2.15):
// - Capa (ME-D6): marca ROIPeople + tagline, "Perfil Individual /
//   Relatorio completo", bloco de dados (nome, data e o codigo rotulado
//   como "Registro do relatorio"), um texto "Sobre este relatorio" com o
//   uso e as limitacoes, e o contato da administracao com o WhatsApp como
//   link clicavel (wa.me) — links clicaveis vivem no fluxo da pagina, nao
//   no rodape corrido (@page content e texto puro).
// - Rodape corrido (todas as paginas): "ROIPeople · Analytics Platform" a
//   esquerda e "Documento confidencial" ao centro, ambos literais, mais a
//   numeracao a direita (LAYOUT_BASE). O codigo e variavel e nao entra no
//   rodape (o Chromium nao imprime named strings em @page) — vive na capa.
//
// RV-13: `renderExternalProfilePdfHTML` consumido pelo builder do PDF
//   externo (externalProfilePdf). RV-14: 1 statement por linha, 100 cols.

import { escapeHtml, LAYOUT_BASE_CSS, type LayoutBaseCompany } from './layoutBase';
import {
  renderConteudoSecoes,
  type IndividualProfileTemplateInput,
} from './individualProfileTemplate';

const WHATSAPP_NUMERO_EXIBIDO = '16 / 99127-2546';
const WHATSAPP_LINK = 'https://wa.me/5516991272546';
const MARCA = 'ROIPeople';
const MARCA_RODAPE = 'ROIPeople · Analytics Platform';
const RODAPE_CONFIDENCIAL = 'Documento confidencial';

// CSS proprio do externo: capa e rodape corrido. O rodape usa textos
// FIXOS no @page (o Chromium imprime literais e counter() nas margin
// boxes, mas nao os nomes de CSS (named strings) — por isso marca e nota sao
// literais e a numeracao fica por conta do LAYOUT_BASE). O codigo do
// relatorio e variavel, entao vive na capa, nao no rodape. Vem depois do
// LAYOUT_BASE_CSS no <style>, entao sobrepoe o @page do corpo.
const EXTERNAL_CSS = `
  @page {
    @bottom-left {
      content: "${MARCA_RODAPE}";
      font-size: 7pt;
      color: #9CA3AF;
      padding-top: 2mm;
      border-top: none;
    }
    @bottom-center {
      content: "${RODAPE_CONFIDENCIAL}";
      font-size: 7pt;
      color: #9CA3AF;
      padding-top: 2mm;
      border-top: none;
    }
    @bottom-right {
      padding-top: 2mm;
      border-top: none;
    }
  }
  .ext-cover {
    page: cover;
    page-break-after: always;
    height: 247mm;
    display: flex;
    flex-direction: column;
    padding: 10mm 12mm 0;
  }
  .ext-brand { font-size: 20pt; font-weight: 700; letter-spacing: -0.3pt; line-height: 1; }
  .ext-brand .roi { color: #1F3A5F; }
  .ext-brand .people { color: #14B8A6; }
  .ext-tagline {
    font-size: 8pt;
    font-weight: 600;
    letter-spacing: 0.22em;
    color: #94A3B8;
    margin-top: 2mm;
  }
  .ext-rule { height: 0.6mm; width: 18mm; background: #14B8A6; margin-top: 4mm; }
  .ext-title {
    font-size: 22pt;
    font-weight: 600;
    color: #1F2937;
    line-height: 1.1;
    margin: 9mm 0 0;
  }
  .ext-subtitle { font-size: 12pt; font-weight: 600; color: #14B8A6; margin: 2mm 0 0; }
  .ext-meta {
    margin-top: 10mm;
    border-top: 0.3mm solid #E5E7EB;
    padding-top: 5mm;
    display: grid;
    grid-template-columns: max-content 1fr;
    column-gap: 7mm;
    row-gap: 3mm;
    font-size: 9.5pt;
  }
  .ext-meta .rotulo { color: #6B7280; }
  .ext-meta .valor { color: #111827; font-weight: 600; }
  .ext-meta .cod { font-family: monospace; font-weight: 400; color: #374151; white-space: nowrap; }
  .ext-sobre {
    background: #F9FAFB;
    border: 0.3mm solid #E5E7EB;
    border-radius: 2mm;
    padding: 5mm 6mm;
    margin-top: 7mm;
  }
  .ext-sobre-titulo {
    font-size: 9.5pt;
    font-weight: 700;
    color: #1F3A5F;
    margin-bottom: 2.5mm;
    letter-spacing: 0.2pt;
  }
  .ext-sobre p { font-size: 9.5pt; line-height: 1.6; color: #4B5563; margin: 0 0 3mm; }
  .ext-sobre p:last-child { margin: 0; }
  .ext-contato { margin-top: 6mm; font-size: 9pt; color: #374151; }
  .ext-contato a { color: #0F766E; text-decoration: none; font-weight: 600; }
`;

/** Entrada do template externo: o input canonico mais o codigo AP-ROIP. */
export interface ExternalProfilePdfInput {
  readonly templateInput: IndividualProfileTemplateInput;
  readonly codigo: string;
}

function renderExternalCover(input: ExternalProfilePdfInput): string {
  const id = input.templateInput.identificacao;
  const link = escapeHtml(WHATSAPP_LINK);
  const numero = escapeHtml(WHATSAPP_NUMERO_EXIBIDO);
  return `<section class="ext-cover">
  <div class="ext-brand"><span class="roi">ROI</span><span class="people">People</span></div>
  <div class="ext-tagline">ANALYTICS PLATFORM</div>
  <div class="ext-rule"></div>
  <div class="ext-title">Perfil Individual</div>
  <div class="ext-subtitle">Relatório completo</div>
  <div class="ext-meta">
    <span class="rotulo">Nome</span><span class="valor">${escapeHtml(id.nome)}</span>
    <span class="rotulo">Data</span><span class="valor">${escapeHtml(id.dataAplicacao)}</span>
    <span class="rotulo">Registro do relatório</span>
    <span class="valor cod">${escapeHtml(input.codigo)}</span>
  </div>
  <div class="ext-sobre">
    <div class="ext-sobre-titulo">Sobre este relatório</div>
    <p>O Perfil Individual é uma ferramenta da Plataforma ROIPeople Analytics Platform. Descreve
    tendências de comportamento, motivação e competências a partir das respostas do próprio
    participante, para autoconhecimento e desenvolvimento.</p>
    <p>Não é um laudo clínico ou psicológico, não mede inteligência nem valor pessoal e não deve ser
    usado isoladamente como critério único de seleção, promoção ou desligamento. Recomenda-se
    interpretá-lo com apoio profissional e validá-lo pela observação prática.</p>
  </div>
  <div class="ext-contato">
    Entre em contato com a equipe ROIPeople no WhatsApp <a href="${link}">${numero}</a>
  </div>
</section>`;
}

/**
 * Monta o HTML completo do PDF externo. Reusa o corpo do relatorio
 * interno (identico a plataforma) e aplica capa e rodape do AD2.
 */
export function renderExternalProfilePdfHTML(input: ExternalProfilePdfInput): string {
  const corpo = renderConteudoSecoes(input.templateInput).join('\n\n');
  const nome = escapeHtml(input.templateInput.identificacao.nome);
  const title = `Perfil Individual ROIPeople — ${nome}`;

  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8" />
<title>${title}</title>
<style>${LAYOUT_BASE_CSS}${EXTERNAL_CSS}</style>
</head>
<body>
<main>
${renderExternalCover(input)}
${corpo}
</main>
</body>
</html>`;
}

/** Marca usada por `LayoutBaseCompany` no externo: sempre ROIPeople, sem logo. */
export const EXTERNAL_COMPANY: LayoutBaseCompany = { nomeFantasia: MARCA };
