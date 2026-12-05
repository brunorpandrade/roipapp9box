// ROIP APP 9BOX — builder do PDF do Perfil Individual EXTERNO (ME-D4b).
//
// Monta o `IndividualProfileTemplateInput` a partir do silo externo
// (score + assessment + participante) e devolve o HTML do PDF via
// `renderExternalProfilePdfHTML`. Reusa o mapa canonico dos 24
// subvetores e o `metricasConfiabilidade` (thresholds canonicos), os
// mesmos do router interno — projeto paralelo, dados do silo, sem
// empresa nem hierarquia (identificacao neutra, item 2.15).
//
// Nao renderiza o binario nem toca a rede: isso fica no endpoint, que
// injeta o `PdfRendererFacade`. Aqui so ha montagem deterministica de
// HTML a partir de dados ja persistidos.
//
// RV-13: `buildExternalProfilePdfHtml` e `montarCodigoAP` consumidos pelo
//   endpoint `/api/demo/perfil-individual/pdf` e pelos testes.
// RV-12: zero SQL cru. RV-14: 1 statement por linha, 100 colunas.

import type { RoipDatabase } from '../../db/client';
import { metricasConfiabilidade } from '../../lib/instruments/individualProfileReliabilityLabels';
import type {
  IndividualProfileExpandidoJson,
  IndividualProfileSubvector,
  IndividualProfileTemplateInput,
} from '../pdf-templates/individualProfileTemplate';
import {
  EXTERNAL_COMPANY,
  renderExternalProfilePdfHTML,
} from '../pdf-templates/externalProfilePdfTemplate';
import type { externalProfileAssessments, externalProfileScores } from '../../db/schema/tables';
import { getLatestExternalProfileAssessmentByParticipant } from './externalProfileAssessments';
import { getExternalProfileParticipantById } from './externalProfileParticipants';
import {
  getExternalProfileScoreByAssessment,
  getExternalProfileScoreById,
} from './externalProfileScores';

type ScoreRow = typeof externalProfileScores.$inferSelect;
type AssessmentRow = typeof externalProfileAssessments.$inferSelect;

function nn(v: string | null): number {
  return v === null ? 0 : Number.parseFloat(v);
}

function toYmd(d: Date | null): string {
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

function montarSubvetores(score: ScoreRow): IndividualProfileSubvector[] {
  return [
    { bloco: 'Postura', rotulo: 'Assertividade e decisão', valor: nn(score.post_assert) },
    { bloco: 'Postura', rotulo: 'Orientação a tarefas', valor: nn(score.post_tarefas) },
    { bloco: 'Postura', rotulo: 'Orientação a pessoas', valor: nn(score.post_pessoas) },
    { bloco: 'Postura', rotulo: 'Comportamento sob pressão', valor: nn(score.post_pressao) },
    { bloco: 'Estrutura', rotulo: 'Abertura à experiência', valor: nn(score.est_abert) },
    { bloco: 'Estrutura', rotulo: 'Disciplina e autogestão', valor: nn(score.est_disc) },
    { bloco: 'Estrutura', rotulo: 'Extroversão', valor: nn(score.est_ext) },
    { bloco: 'Estrutura', rotulo: 'Amabilidade', valor: nn(score.est_amab) },
    { bloco: 'Estrutura', rotulo: 'Estabilidade emocional', valor: nn(score.est_estab) },
    { bloco: 'Motor', rotulo: 'Maestria', valor: nn(score.mot_maestria) },
    { bloco: 'Motor', rotulo: 'Liderança', valor: nn(score.mot_lideranca) },
    { bloco: 'Motor', rotulo: 'Autonomia', valor: nn(score.mot_autonomia) },
    { bloco: 'Motor', rotulo: 'Segurança', valor: nn(score.mot_seguranca) },
    { bloco: 'Motor', rotulo: 'Propósito', valor: nn(score.mot_proposito) },
    { bloco: 'Equilíbrio', rotulo: 'Autoconsciência', valor: nn(score.equ_autocons) },
    { bloco: 'Equilíbrio', rotulo: 'Autogestão emocional', valor: nn(score.equ_autogest) },
    { bloco: 'Equilíbrio', rotulo: 'Leitura do outro', valor: nn(score.equ_leitura) },
    { bloco: 'Equilíbrio', rotulo: 'Influência e condução', valor: nn(score.equ_influencia) },
    { bloco: 'Equilíbrio', rotulo: 'Índice geral de equilíbrio', valor: nn(score.equ_indice) },
    { bloco: 'Assinatura', rotulo: 'Sabedoria', valor: nn(score.ass_sabed) },
    { bloco: 'Assinatura', rotulo: 'Coragem', valor: nn(score.ass_coragem) },
    { bloco: 'Assinatura', rotulo: 'Humanidade', valor: nn(score.ass_humanid) },
    { bloco: 'Assinatura', rotulo: 'Justiça', valor: nn(score.ass_justica) },
    { bloco: 'Assinatura', rotulo: 'Temperança', valor: nn(score.ass_temper) },
    { bloco: 'Assinatura', rotulo: 'Transcendência', valor: nn(score.ass_transc) },
  ];
}

/**
 * Monta o HTML do PDF externo a partir dos dados do silo. Exige o
 * `expandidoJson` ja em cache (o endpoint garante antes de chamar). O
 * nome vem do participante; cargo, departamento e lider ficam neutros
 * (sem empresa). A confiabilidade e reclassificada dos 5 scores do
 * assessment pelos thresholds canonicos.
 */
export function buildExternalProfilePdfHtml(args: {
  score: ScoreRow;
  assessment: AssessmentRow;
  nomeParticipante: string;
  now: Date;
}): string {
  const { score, assessment, nomeParticipante } = args;
  const dataAplicacao = toYmd(assessment.enviadoEm);
  const confiabilidadeMetricas = metricasConfiabilidade({
    ia_att: assessment.ia_att,
    ia_soc: assessment.ia_soc,
    ia_acq: assessment.ia_acq,
    ia_cons: assessment.ia_cons,
    ia_ext: assessment.ia_ext,
  });

  const templateInput: IndividualProfileTemplateInput = {
    company: EXTERNAL_COMPANY,
    identificacao: {
      nome: nomeParticipante,
      cargo: '',
      nivelHierarquico: 'tatico',
      departamento: '',
      liderDireto: 'Não se aplica',
      dataAplicacao,
    },
    expandido: score.expandidoJson as IndividualProfileExpandidoJson,
    subvetores: montarSubvetores(score),
    generatedAtDate: toYmd(args.now),
    confiabilidadeMetricas,
  };

  const codigo = montarCodigoAP(score.participantId, assessment.enviadoEm);
  return renderExternalProfilePdfHTML({ templateInput, codigo });
}

/** Resultado da preparacao do HTML do PDF externo (uso interno + route). */
type PrepareExternalPdfResult =
  { kind: 'ok'; html: string } | { kind: 'nao_disponivel' } | { kind: 'processando' };

/**
 * Resolve o score consistente do participante, garante o texto Expandido
 * em cache (via `ensureExpandido` injetado) e monta o HTML. Concentra a
 * orquestracao e os acessos ao silo fora do route handler (imports
 * curtos, mesmo diretorio). Nao renderiza o binario.
 */
export async function prepareExternalProfilePdfHtml(args: {
  db: RoipDatabase;
  participantId: number;
  now: Date;
  ensureExpandido: (db: RoipDatabase, externalScoreId: number) => Promise<void>;
}): Promise<PrepareExternalPdfResult> {
  const { db, participantId, now } = args;
  const assessment = await getLatestExternalProfileAssessmentByParticipant(db, participantId);
  if (!assessment || assessment.status !== 'enviado') {
    return { kind: 'nao_disponivel' };
  }
  let score = await getExternalProfileScoreByAssessment(db, assessment.id);
  if (!score) {
    return { kind: 'nao_disponivel' };
  }
  if (score.expandidoJson === null) {
    await args.ensureExpandido(db, score.id);
    score = await getExternalProfileScoreById(db, score.id);
  }
  if (!score || score.expandidoJson === null) {
    return { kind: 'processando' };
  }
  const participant = await getExternalProfileParticipantById(db, participantId);
  const html = buildExternalProfilePdfHtml({
    score,
    assessment,
    nomeParticipante: participant?.nomeCompleto ?? 'Participante',
    now,
  });
  return { kind: 'ok', html };
}
