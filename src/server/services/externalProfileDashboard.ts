// ROIP APP 9BOX — service do silo externo: metricas e listas do dashboard
// da secao Demonstracoes (ME-D5). Agrega sobre o silo (participantes,
// tentativas, scores) para alimentar os cards e as listas do Super Admin.
// Isolamento B1: le so as tabelas do silo externo; nenhuma tabela de
// tenant de cliente, nenhum companyId.
//
// Semantica (item 2.15, ponto 7):
// - participantesTotais: total de participantes que entraram pelo portal.
// - perfisAnalisados: tentativas submetidas e pontuadas (enviado +
//   inconsistente); so essas passam pelo motor e tem score/codigo.
// - perfisInconsistentes: tentativas de baixa confiabilidade.
// - taxaConsistencia: consistentes sobre analisados, em %, arredondada;
//   null quando nao ha analisados (a UI mostra traco).
//
// RV-13 — `buildExternalProfileDashboardOverview` consumido pelo endpoint
//   de overview; `buildExternalProfileRespostasView` pelo endpoint de
//   respostas; ambos pelos testes de integracao.
// RV-12 — 100% Drizzle tipado. RV-14 — 1 statement por linha, 100 colunas.

import { count, desc, eq, inArray } from 'drizzle-orm';

import type { RoipDatabase } from '../../db/client';
import { montarCodigoAP, toYmd } from '../../lib/demonstracoes/externalProfileCodigo';
import { externalProfileAssessments, externalProfileParticipants } from '../../db/schema/tables';
import { getLatestExternalProfileAssessmentByParticipant } from './externalProfileAssessments';
import { getExternalProfileParticipantById } from './externalProfileParticipants';

/** Item de participante (card "participantes totais"). */
interface ExternalParticipantItem {
  readonly participantId: number;
  readonly nome: string;
  readonly email: string;
  readonly data: string;
}

/** Item de perfil analisado (cards de analisados, inconsistentes e taxa). */
interface ExternalAnalyzedItem {
  readonly participantId: number;
  readonly assessmentId: number;
  readonly nome: string;
  readonly email: string;
  readonly data: string;
  readonly codigo: string;
  readonly status: 'enviado' | 'inconsistente';
  readonly tempo: string;
}

/**
 * Tempo total do inicio da tentativa ao envio, legivel. Inclui pausas
 * (do createdAt ao enviadoEm, nao o tempo ativo). Traco quando falta
 * algum dos marcos.
 */
function formatarTempoResposta(createdAt: Date | null, enviadoEm: Date | null): string {
  if (createdAt === null || enviadoEm === null) return '—';
  const ms = enviadoEm.getTime() - createdAt.getTime();
  if (Number.isNaN(ms) || ms < 0) return '—';
  const min = Math.floor(ms / 60000);
  if (min < 1) return 'menos de 1 min';
  if (min < 60) return `${min} min`;
  const horas = Math.floor(min / 60);
  const restoMin = min % 60;
  if (horas < 24) return restoMin === 0 ? `${horas} h` : `${horas} h ${restoMin} min`;
  const dias = Math.floor(horas / 24);
  const restoHoras = horas % 24;
  return restoHoras === 0 ? `${dias} d` : `${dias} d ${restoHoras} h`;
}

/** Metricas dos cards. */
interface ExternalDashboardMetricas {
  readonly participantesTotais: number;
  readonly perfisAnalisados: number;
  readonly perfisInconsistentes: number;
  readonly taxaConsistencia: number | null;
}

/** Overview completo do instrumento (metricas + listas). */
export interface ExternalDashboardOverview {
  readonly metricas: ExternalDashboardMetricas;
  readonly participantes: readonly ExternalParticipantItem[];
  readonly analisados: readonly ExternalAnalyzedItem[];
}

/**
 * Monta o overview do dashboard de Demonstracoes a partir do silo. Tres
 * consultas tipadas: contagem de participantes, lista de participantes e
 * join tentativa+participante das tentativas pontuadas. O codigo AP e a
 * data vem do util unico `externalProfileCodigo`.
 */
export async function buildExternalProfileDashboardOverview(
  db: RoipDatabase,
): Promise<ExternalDashboardOverview> {
  const totalRows = await db.select({ total: count() }).from(externalProfileParticipants);
  const participantesTotais = totalRows[0]?.total ?? 0;

  const participantesRows = await db
    .select({
      participantId: externalProfileParticipants.id,
      nome: externalProfileParticipants.nomeCompleto,
      email: externalProfileParticipants.email,
      createdAt: externalProfileParticipants.createdAt,
    })
    .from(externalProfileParticipants)
    .orderBy(desc(externalProfileParticipants.createdAt));

  const participantes: ExternalParticipantItem[] = participantesRows.map((r) => ({
    participantId: r.participantId,
    nome: r.nome,
    email: r.email,
    data: toYmd(r.createdAt),
  }));

  const analisadosRows = await db
    .select({
      participantId: externalProfileAssessments.participantId,
      assessmentId: externalProfileAssessments.id,
      status: externalProfileAssessments.status,
      enviadoEm: externalProfileAssessments.enviadoEm,
      createdAt: externalProfileAssessments.createdAt,
      nome: externalProfileParticipants.nomeCompleto,
      email: externalProfileParticipants.email,
    })
    .from(externalProfileAssessments)
    .innerJoin(
      externalProfileParticipants,
      eq(externalProfileAssessments.participantId, externalProfileParticipants.id),
    )
    .where(inArray(externalProfileAssessments.status, ['enviado', 'inconsistente']))
    .orderBy(desc(externalProfileAssessments.enviadoEm));

  const analisados: ExternalAnalyzedItem[] = analisadosRows.map((r) => {
    const status = r.status === 'inconsistente' ? 'inconsistente' : 'enviado';
    return {
      participantId: r.participantId,
      assessmentId: r.assessmentId,
      nome: r.nome,
      email: r.email,
      data: toYmd(r.enviadoEm),
      codigo: montarCodigoAP(r.participantId, r.enviadoEm),
      status,
      tempo: formatarTempoResposta(r.createdAt, r.enviadoEm),
    };
  });

  const perfisAnalisados = analisados.length;
  const perfisInconsistentes = analisados.filter((a) => a.status === 'inconsistente').length;
  const consistentes = perfisAnalisados - perfisInconsistentes;
  const taxaConsistencia =
    perfisAnalisados === 0 ? null : Math.round((consistentes / perfisAnalisados) * 100);

  return {
    metricas: {
      participantesTotais,
      perfisAnalisados,
      perfisInconsistentes,
      taxaConsistencia,
    },
    participantes,
    analisados,
  };
}

/** Respostas cruas de um participante mais os metadados de cabecalho. */
export interface ExternalRespostasView {
  readonly nome: string;
  readonly status: 'em_andamento' | 'enviado' | 'inconsistente';
  readonly data: string;
  readonly codigo: string;
  readonly respostas: unknown;
}

/**
 * Monta a visao "Visualizar respostas" do Super Admin: a ultima tentativa
 * do participante com suas respostas cruas (o catalogo canonico, client,
 * cruza enunciado e alternativa na UI) mais nome, status, data e codigo.
 * Retorna null quando o participante nao tem tentativa.
 */
export async function buildExternalProfileRespostasView(
  db: RoipDatabase,
  participantId: number,
): Promise<ExternalRespostasView | null> {
  const assessment = await getLatestExternalProfileAssessmentByParticipant(db, participantId);
  if (!assessment) {
    return null;
  }
  const participant = await getExternalProfileParticipantById(db, participantId);
  return {
    nome: participant?.nomeCompleto ?? 'Participante',
    status: assessment.status,
    data: toYmd(assessment.enviadoEm),
    codigo: montarCodigoAP(participantId, assessment.enviadoEm),
    respostas: assessment.respostas,
  };
}
