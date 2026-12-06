// ROIP APP 9BOX — util puro do silo externo: formatacao de data e do
// codigo canonico do documento do Perfil Individual externo (ME-D5).
//
// Ponto unico (L125): o codigo AP aparece no PDF (ME-D4b) e nas listas do
// dashboard de Demonstracoes (ME-D5). Extraido aqui para ambos
// consumirem a mesma formatacao, sem copia. Deterministico, sem acesso a
// banco nem rede.
//
// RV-13 — `montarCodigoAP` consumido por `externalProfilePdf` e pelo
//   service de dashboard; `toYmd` consumido pelo builder do PDF.
// RV-14 — 1 statement por linha, 100 colunas.

/** Data em AAAA-MM-DD (UTC); string vazia para data nula ou invalida. */
export function toYmd(d: Date | null): string {
  if (d === null || Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

/**
 * Codigo canonico do documento externo: AP-ROIP-AAAAMMDD-XXXX, com a data
 * de envio e o id do participante em 4 digitos. Deterministico.
 */
export function montarCodigoAP(participantId: number, enviadoEm: Date | null): string {
  const ymd = toYmd(enviadoEm).replace(/-/g, '');
  const data = ymd.length === 8 ? ymd : '00000000';
  return `AP-ROIP-${data}-${String(participantId).padStart(4, '0')}`;
}
