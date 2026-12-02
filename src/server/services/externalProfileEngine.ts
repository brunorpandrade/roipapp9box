// ROIP APP 9BOX — motor do Perfil Individual EXTERNO (ME-D3a).
//
// Projeto paralelo ao motor interno. REUSA, por import, todas as funcoes
// puras de calculo ja exportadas por `individualProfileEngine.ts` (as 5
// camadas: confiabilidade, pontuacao, agregacao, normalizacao e
// cruzamentos). Nao altera uma linha do `runAssessment` interno nem de
// qualquer caminho da plataforma: apenas as reusa e orquestra sobre as
// tabelas do silo externo (externalProfileAssessments / externalProfileScores).
//
// As metricas sao exatamente as mesmas da plataforma — mesma matematica,
// mesmos cortes de confiabilidade, mesma hierarquia e assinatura. O que
// muda e a persistencia (silo, sem companyId) e a ausencia de placeholder
// (o externo nao tem one-shot nem reteste; refaz por novo start).
//
// A unica duplicacao e a ORQUESTRACAO (a sequencia de chamadas e o loop de
// normalizacao dos 24 subvetores) e a lista `ALL_SUBVECTORS` — autorizadas
// como codigo paralelo do silo. Nenhuma funcao de calculo e copiada.
//
// RV-13: `runExternalAssessment` e `DEFAULT_EXTERNAL_PROFILE_ENGINE`
//   consumidos por `/api/demo/perfil-individual/submit` e pelo teste de
//   integracao do submit externo; `ExternalProfileEngineFacade` e
//   `ExternalProfileEngineResult` consumidos por eles como tipos.
// RV-12: zero SQL cru (persistencia via services tipados).
// RV-14: um statement por linha, largura maxima 100 colunas.

import type { RoipDatabase } from '../../db/client';
import {
  classifyReliability,
  computeBrutoPorSubvetor,
  computeCrossDimensionalFlags,
  computeEquIndice,
  computeIaAcq,
  computeIaAtt,
  computeIaCons,
  computeIaExt,
  computeIaSoc,
  computeMotorHierarchy,
  computePerfilComportamental,
  computeTop3Assinatura,
  normalizeRespostas,
  normalizeSubvector,
  type SubvectorId,
} from './individualProfileEngine';
import {
  getExternalProfileAssessmentById,
  updateExternalProfileResultado,
} from './externalProfileAssessments';
import { insertExternalProfileScore } from './externalProfileScores';

/**
 * Os 24 subvetores canonicos (§9.2), na ordem das colunas do silo. Lista
 * paralela a `SUBVECTOR_RANGE.keys()` do motor interno (autorizada como
 * duplicacao do silo). `normalizeSubvector` encapsula a faixa de cada um;
 * aqui so iteramos as chaves.
 */
const ALL_SUBVECTORS: readonly SubvectorId[] = [
  'post_assert',
  'post_tarefas',
  'post_pessoas',
  'post_pressao',
  'est_abert',
  'est_disc',
  'est_ext',
  'est_amab',
  'est_estab',
  'mot_maestria',
  'mot_lideranca',
  'mot_autonomia',
  'mot_seguranca',
  'mot_proposito',
  'equ_autocons',
  'equ_autogest',
  'equ_leitura',
  'equ_influencia',
  'ass_sabed',
  'ass_coragem',
  'ass_humanid',
  'ass_justica',
  'ass_temper',
  'ass_transc',
];

/** Motivo canonico da execucao do motor externo (espelha o interno). */
export type ExternalProfileEngineMotivo = 'consistente' | 'inconsistente_baixa_confiabilidade';

/** Resultado tipado da execucao do motor externo. */
export interface ExternalProfileEngineResult {
  externalAssessmentId: number;
  participantId: number;
  motivo: ExternalProfileEngineMotivo;
  confiabilidadeNivel: 'alta' | 'moderada' | 'baixa';
  ia_att: number;
  ia_soc: number;
  ia_acq: number;
  ia_cons: number;
  ia_ext: number;
  status: 'enviado' | 'inconsistente';
  calculadoEm: Date;
  enviadoEm: Date;
}

/**
 * Fachada do motor externo (DI — espelha o padrao do motor interno).
 * Producao aponta ao motor real; testes injetam mock.
 */
export interface ExternalProfileEngineFacade {
  runExternalAssessment: (
    db: RoipDatabase,
    externalAssessmentId: number,
    now: Date,
  ) => Promise<ExternalProfileEngineResult>;
}

/** Normaliza os 24 subvetores em uma passada (reusa `normalizeSubvector`). */
function normalizeAllExterno(bruto: Record<SubvectorId, number>): Record<SubvectorId, number> {
  const out: Partial<Record<SubvectorId, number>> = {};
  for (const sv of ALL_SUBVECTORS) {
    out[sv] = normalizeSubvector(sv, bruto[sv]);
  }
  return out as Record<SubvectorId, number>;
}

/**
 * Executa as 5 camadas sobre uma tentativa externa `em_andamento`,
 * espelhando o pipeline consistente vs inconsistente do motor interno:
 *   1. Le a tentativa do silo.
 *   2. Camada 1: 5 indices + classificacao.
 *   3. Se baixa: grava resultado inconsistente, retorna motivo
 *      `inconsistente_baixa_confiabilidade`.
 *   4. Se alta/moderada: Camadas 2-5, insere o vetor de 24 dimensoes +
 *      interpretativos, grava `enviado`.
 *
 * Sem placeholder (o silo externo nao tem one-shot). NUNCA lanca por
 * logica canonica; lanca so por defeito de infraestrutura.
 */
export async function runExternalAssessment(
  db: RoipDatabase,
  externalAssessmentId: number,
  now: Date,
): Promise<ExternalProfileEngineResult> {
  const assessment = await getExternalProfileAssessmentById(db, externalAssessmentId);
  if (!assessment) {
    throw new Error(`runExternalAssessment: tentativa nao encontrada (id=${externalAssessmentId})`);
  }
  const respostas = normalizeRespostas(assessment.respostas);
  const enviadoEm = now;

  // -------- Camada 1 --------
  const iaAtt = computeIaAtt(respostas);
  const iaSoc = computeIaSoc(respostas);
  const iaAcq = computeIaAcq(respostas);
  const iaCons = computeIaCons(respostas);
  const iaExt = computeIaExt(respostas);
  const nivel = classifyReliability([
    iaAtt.alerta,
    iaSoc.alerta,
    iaAcq.alerta,
    iaCons.alerta,
    iaExt.alerta,
  ]);

  const iaAttStr = String(iaAtt.score);
  const iaSocStr = String(iaSoc.score);
  const iaAcqStr = String(iaAcq.score);
  const iaConsStr = String(iaCons.score);
  const iaExtStr = String(iaExt.score);

  // -------- Caminho inconsistente --------
  if (nivel === 'baixa') {
    await updateExternalProfileResultado(db, externalAssessmentId, {
      status: 'inconsistente',
      confiabilidadeNivel: 'baixa',
      ia_att: iaAttStr,
      ia_soc: iaSocStr,
      ia_acq: iaAcqStr,
      ia_cons: iaConsStr,
      ia_ext: iaExtStr,
      calculadoEm: now,
      enviadoEm,
    });
    return {
      externalAssessmentId,
      participantId: assessment.participantId,
      motivo: 'inconsistente_baixa_confiabilidade',
      confiabilidadeNivel: 'baixa',
      ia_att: iaAtt.score,
      ia_soc: iaSoc.score,
      ia_acq: iaAcq.score,
      ia_cons: iaCons.score,
      ia_ext: iaExt.score,
      status: 'inconsistente',
      calculadoEm: now,
      enviadoEm,
    };
  }

  // -------- Camadas 2-5 (consistente) --------
  const bruto = computeBrutoPorSubvetor(respostas);
  const norm = normalizeAllExterno(bruto);
  const perfilComportamental = computePerfilComportamental(norm);
  const hierarchy = computeMotorHierarchy(norm);
  const topAssinatura = computeTop3Assinatura(norm);
  const flags = computeCrossDimensionalFlags(
    norm,
    hierarchy.vetorDominante,
    topAssinatura.top3,
    hierarchy.empateMot,
    topAssinatura.equilAss,
  );
  const equIndice = computeEquIndice(norm);

  await updateExternalProfileResultado(db, externalAssessmentId, {
    status: 'enviado',
    confiabilidadeNivel: nivel,
    ia_att: iaAttStr,
    ia_soc: iaSocStr,
    ia_acq: iaAcqStr,
    ia_cons: iaConsStr,
    ia_ext: iaExtStr,
    calculadoEm: now,
    enviadoEm,
  });

  await insertExternalProfileScore(db, {
    externalAssessmentId,
    participantId: assessment.participantId,
    post_assert: String(norm.post_assert),
    post_tarefas: String(norm.post_tarefas),
    post_pessoas: String(norm.post_pessoas),
    post_pressao: String(norm.post_pressao),
    est_abert: String(norm.est_abert),
    est_disc: String(norm.est_disc),
    est_ext: String(norm.est_ext),
    est_amab: String(norm.est_amab),
    est_estab: String(norm.est_estab),
    mot_maestria: String(norm.mot_maestria),
    mot_lideranca: String(norm.mot_lideranca),
    mot_autonomia: String(norm.mot_autonomia),
    mot_seguranca: String(norm.mot_seguranca),
    mot_proposito: String(norm.mot_proposito),
    equ_autocons: String(norm.equ_autocons),
    equ_autogest: String(norm.equ_autogest),
    equ_leitura: String(norm.equ_leitura),
    equ_influencia: String(norm.equ_influencia),
    equ_indice: String(equIndice),
    ass_sabed: String(norm.ass_sabed),
    ass_coragem: String(norm.ass_coragem),
    ass_humanid: String(norm.ass_humanid),
    ass_justica: String(norm.ass_justica),
    ass_temper: String(norm.ass_temper),
    ass_transc: String(norm.ass_transc),
    perfilComportamental,
    vetorDominante: hierarchy.vetorDominante,
    vetorSustentacao: hierarchy.vetorSustentacao,
    vetorNegligenciado: hierarchy.vetorNegligenciado,
    top3Assinatura: topAssinatura.top3,
    flags,
  });

  return {
    externalAssessmentId,
    participantId: assessment.participantId,
    motivo: 'consistente',
    confiabilidadeNivel: nivel,
    ia_att: iaAtt.score,
    ia_soc: iaSoc.score,
    ia_acq: iaAcq.score,
    ia_cons: iaCons.score,
    ia_ext: iaExt.score,
    status: 'enviado',
    calculadoEm: now,
    enviadoEm,
  };
}

/** DI default canonica (espelha `DEFAULT_INDIVIDUAL_PROFILE_ENGINE`). */
export const DEFAULT_EXTERNAL_PROFILE_ENGINE: ExternalProfileEngineFacade = {
  runExternalAssessment,
};
