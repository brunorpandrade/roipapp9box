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
// - Capa: logo/marca ROIPeople, "Perfil Individual / Relatorio completo",
//   nome, data e codigo AP-ROIP-AAAAMMDD-XXXX, mais o WhatsApp como link
//   clicavel (wa.me) — links clicaveis vivem no fluxo do corpo, nao no
//   rodape corrido (@page content e texto puro).
// - Rodape corrido (todas as paginas): "ROIPeople · Analytics Platform" a
//   esquerda, codigo + confidencialidade ao centro, numeracao a direita.
//
// RV-13: `renderExternalProfilePdfHTML` consumido pelo builder do PDF
//   externo (externalProfilePdf). RV-14: 1 statement por linha, 100 cols.

import { escapeHtml, LAYOUT_BASE_CSS, type LayoutBaseCompany } from './layoutBase';
import {
  renderConteudoSecoes,
  type IndividualProfileTemplateInput,
} from './individualProfileTemplate';

const WHATSAPP_NUMERO_EXIBIDO = '16 99127-2546';
const WHATSAPP_LINK = 'https://wa.me/5516991272546';
const MARCA = 'ROIPeople';
const MARCA_RODAPE = 'ROIPeople · Analytics Platform';

// CSS proprio do externo: capa, marca e o rodape corrido de 3 campos
// (o LAYOUT_BASE_CSS so traz footer-left + numeracao). Vem depois do
// LAYOUT_BASE_CSS no <style>, entao sobrepoe o @page do corpo.
const EXTERNAL_CSS = `
  .doc-footer-center { string-set: docFooterCenter content(); }
  @page {
    @bottom-center {
      content: string(docFooterCenter);
      font-size: 7pt;
      color: #6B7280;
      padding-bottom: 4mm;
    }
  }
  .ext-cover {
    page: cover;
    page-break-after: always;
    height: 247mm;
    display: flex;
    flex-direction: column;
    justify-content: center;
    padding: 0 10mm;
  }
  .ext-brand {
    font-size: 30pt;
    font-weight: 700;
    letter-spacing: 0.01em;
    margin-bottom: 18mm;
  }
  .ext-brand .roi { color: #1F3A5F; }
  .ext-brand .people { color: #14B8A6; }
  .ext-title {
    font-size: 23pt;
    font-weight: 700;
    color: #111827;
    margin: 0 0 2mm;
  }
  .ext-subtitle {
    font-size: 13pt;
    color: #14B8A6;
    font-weight: 600;
    margin: 0 0 16mm;
  }
  .ext-meta { font-size: 11pt; color: #374151; line-height: 1.8; }
  .ext-meta .rotulo { color: #6B7280; display: inline-block; width: 28mm; }
  .ext-codigo {
    margin-top: 14mm;
    font-family: monospace;
    font-size: 10pt;
    color: #6B7280;
  }
  .ext-contato {
    margin-top: 10mm;
    font-size: 11pt;
  }
  .ext-contato a { color: #0F766E; text-decoration: none; font-weight: 600; }
`;

/** Entrada do template externo: o input canonico mais o codigo AP-ROIP. */
export interface ExternalProfilePdfInput {
  readonly templateInput: IndividualProfileTemplateInput;
  readonly codigo: string;
}

function renderExternalCover(input: ExternalProfilePdfInput): string {
  const id = input.templateInput.identificacao;
  return `<section class="ext-cover">
  <div class="ext-brand"><span class="roi">ROI</span><span class="people">People</span></div>
  <div class="ext-title">Perfil Individual</div>
  <div class="ext-subtitle">Relatório completo</div>
  <div class="ext-meta">
    <div><span class="rotulo">Nome</span>${escapeHtml(id.nome)}</div>
    <div><span class="rotulo">Data</span>${escapeHtml(id.dataAplicacao)}</div>
  </div>
  <div class="ext-codigo">${escapeHtml(input.codigo)}</div>
  <div class="ext-contato">
    WhatsApp: <a href="${escapeHtml(WHATSAPP_LINK)}">${escapeHtml(WHATSAPP_NUMERO_EXIBIDO)}</a>
  </div>
</section>`;
}

/**
 * Monta o HTML completo do PDF externo. Reusa o corpo do relatorio
 * interno (identico a plataforma) e aplica capa e rodape do AD2.
 */
export function renderExternalProfilePdfHTML(input: ExternalProfilePdfInput): string {
  const footerCenter = `${input.codigo} · Documento confidencial`;
  const stringSets =
    `<div class="string-set-only doc-footer-left">${escapeHtml(MARCA_RODAPE)}</div>` +
    `<div class="string-set-only doc-footer-center">${escapeHtml(footerCenter)}</div>`;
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
${stringSets}
<main>
${renderExternalCover(input)}
${corpo}
</main>
</body>
</html>`;
}

/** Marca usada por `LayoutBaseCompany` no externo: sempre ROIPeople, sem logo. */
export const EXTERNAL_COMPANY: LayoutBaseCompany = { nomeFantasia: MARCA };
