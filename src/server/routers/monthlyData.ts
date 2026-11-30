// ROIP APP 9BOX — sub-router `monthlyData` (ME-036).
//
// Superficie publica canonica do sub-dominio `monthlyData` (DOC 03 §3.11 +
// §3.12 + §4.1..§4.2 + §4.6). Superficie principal de escrita mensal:
// custo/faltas do RH e demanda/executado do lider por variavel. Fecha o
// circuito Eixo X — RH escreve mensal -> motor ME-031 fecha mes -> motor
// ME-033 calcula ROI trimestral -> routers ME-034/ME-035 leem tudo. Ate
// esta ME, faltava a ponta de entrada canonica.
//
// Procedures canonicas (DOC 03 §3.11):
//   - `monthlyData.getMonthlyInputForm` — retorna estrutura consolidada
//     do formulario por aba (`rh` | `lider`) e mes: dados cadastrais,
//     dados ja lancados, status do mes e statusPreenchimento agregado.
//   - `monthlyData.saveMonthlyRHData` — persiste `diasUteis` da empresa
//     e `custoTotalMes`/`faltas` por colaborador. Transacao atomica
//     (S070). Rejeita `status='fechado'` exceto Super Admin (§3.12).
//   - `monthlyData.saveMonthlyLeaderData` — persiste `demanda`/`executado`
//     por liderado direto por variavel. Valida vinculo no mes (S080).
//     Familia 6 (`lideranca_gestao`) forca `demanda=5` no backend e
//     valida `executado` inteiro 1-5. Rejeita variaveis com `peso=0`.
//   - `monthlyData.getLeadersStatus` — lista lideres (isLider=true +
//     >=1 liderado direto no mes; C-levels com liderados) com
//     `statusPreenchimento`. Ordenavel. Escopo empresa (RH/Bruno).
//   - `monthlyData.getPendentLeaders` — lista lideres pendentes
//     (statusPreenchimento='Não preenchido'). Pre-condicao S081: `NOW()`
//     >= dia 5 do mes subsequente (server-time UTC — sem consumo de
//     `companies.timezone` nesta ME; matéria de cron do §4.2 em ME
//     futura). Escopo empresa vs minha_cadeia.
//
// Convencoes canonicas herdadas de ME-034/ME-035:
//   - Factory sem argumentos (`createMonthlyDataRouter()`) — router de
//     escrita direta sem DI de motor (motores sao acionados por
//     `monthlyClosure.closeMonthScheduled`, escopo de ME futura).
//   - Zero SQL cru: 100% Drizzle tipado (RV-12).
//   - Zero code dead (RV-13): cada export tem chamador em
//     `tests/integration/monthlyData-router.test.ts` + acoplamento no
//     `appRouter` em `routers/index.ts`.
//   - Autorizacao cruzada resolvida no handler (super_admin atravessa;
//     demais roles cruzam companyId).
//
// Decisoes de autor RV-08 desta ME (10 canonicas — S069 a S078 mais 3
// residuais S079/S080/S081):
//   - S069 — ME unica (5 procs em um router).
//   - S070 — Transacao atomica em `saveMonthly*Data` via
//     `db.transaction` (L54).
//   - S071 — Reuso do helper S066 no dashboard; MonthlyData usa S080
//     (semantica de vinculo-no-mes, nao vigencia).
//   - S072 — Critério canônico de "vínculo direto no mês":
//     `dataInicio <= ultimo_dia_do_mes` E (`dataFim IS NULL` OU
//     `dataFim >= primeiro_dia_do_mes`).
//   - S073 — 7 mensagens canonicas literais do §3.12, testadas
//     verbatim.
//   - S074 — Escopo estrito ao sub-router `monthlyData`. Nao inclui
//     `monthlyClosure.*` nem `spreadsheets.*` (sub-routers distintos
//     do §3.11).
//   - S075 — Retorno consolidado tipado `MonthlyInputFormResult` com
//     discriminated union por `abaAtiva`.
//   - S076 — Faixa CNPJ dedicada `10000000000700..7XX` para fixtures.
//   - S077 — Hard-fail com `PRECONDITION_FAILED` antes do dia 5 do mes
//     subsequente em `getPendentLeaders`.
//   - S078 — Sem DI factory de motor.
//   - S079 — Novos setters de entrada em `performanceData` /
//     `performanceVariableData` (setters dedicados por dono do dado).
//   - S080 — Novo helper `resolveLeaderLinkAtMonth` em
//     `employeeLeaderHistory` (semantica de vinculo-no-mes canonica).
//   - S081 — Timezone server-time UTC via `NOW()` — precedente
//     ME-034/ME-035.
//
// Chamador exclusivo: `appRouter` (acoplado em `routers/index.ts`).
// Testes: `tests/integration/monthlyData-router.test.ts`.

import { TRPCError } from '@trpc/server';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';

import type { RoipDatabase } from '../../db/client';
import {
  cLevelMembers,
  companyMonthlyData,
  employeeGoals,
  employees,
  monthlyClosureStatus,
  performanceData,
  performanceVariableData,
} from '../../db/schema';
import type { JobFamily } from '../../db/schema';
import {
  activeInMonthWhere,
  monthBounds,
  resolveDesligadosPreviosIds,
} from '../../lib/scope/activeInMonth';
import { getCompanyMonthlyDataByMonth } from '../services/companyMonthlyData';
import { resolveLeaderLinkAtMonth } from '../services/employeeLeaderHistory';
import { listEmployeeVariables } from '../services/employeeVariables';
import { updatePerformanceDataInputRH, type NewPerformanceData } from '../services/performanceData';
import { updatePerformanceVariableInputLeader } from '../services/performanceVariableData';
import { decideRhAllowed, rhAllowedProcedure } from '../auth/rhAllowedProcedure';
import { loadCLevelSessionContext } from '../../lib/session/cLevelSessionContext';
import { roleProcedure, router, type AuthenticatedUser } from '../trpc';
import { assertUserCompanyScope } from '../../lib/scope/userCompanyScope';

// ============================================================
// Mensagens canonicas literais do §3.12 (S073 — testadas verbatim)
// ============================================================

/** §3.12 — `diasUteis` fora do range 1..31. */
export const MSG_DIAS_UTEIS_RANGE = 'Os dias úteis devem estar entre 1 e 31.';

/** §3.12 — `custoTotalMes` <= 0. */
export const MSG_CUSTO_MAIOR_ZERO = 'O custo mensal deve ser maior que zero.';

/** §3.12 — `faltas` > `diasUteis`. */
export const MSG_FALTAS_MAIOR_DIAS_UTEIS =
  'O número de faltas não pode ser maior que os dias úteis do mês.';

/** §3.12 — Familia 6 (`lideranca_gestao`): `executado` fora de 1..5. */
export const MSG_FAMILIA_6_NOTA_INVALIDA = 'A nota deve ser um número inteiro de 1 a 5.';

/** §3.12 — Tentativa de lancamento em variavel com `weight=0`. */
export const MSG_VARIAVEL_PESO_ZERO = 'Esta variável tem peso zero e não recebe lançamento.';

/** §3.12 — Tentativa de save de colaboradores sem `diasUteis`. */
export const MSG_FALTA_DIAS_UTEIS =
  'Preencha os dias úteis do mês antes de lançar os dados dos colaboradores.';

/** §3.12 — Tentativa de save em mes fechado (exceto Super Admin). */
export const MSG_MES_FECHADO = 'Este mês está fechado. Solicite a Bruno o desbloqueio.';

// ============================================================
// Schemas Zod canonicos
// ============================================================

/**
 * Zod schema canonico do mes `YYYY-MM` (varchar(7) canonico das tabelas
 * mensais). Reescrito local ao sub-router para desacoplar de outros
 * (RV-13). Aceita 01..12 no segmento de mes.
 */
export const MES_INPUT_SCHEMA_MONTHLY = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, {
  message: 'Mês canônico deve seguir o formato YYYY-MM.',
});

/** Enum canonico de aba do formulario. */
export const ABA_INPUT_SCHEMA_MONTHLY = z.enum(['rh', 'lider']);

/** Enum canonico de tipo de lider (§4.6). */
export const LIDER_TIPO_INPUT_SCHEMA_MONTHLY = z.enum(['employee', 'clevel']);

/** Enum canonico de status do mes. */
export const STATUS_MES_VALUES = ['aberto', 'fechado', 'desbloqueado'] as const;

/**
 * Enum canonico de statusPreenchimento (§3.11 — 3 estados).
 * ME-B9-fechamento CORR1: reexportado do service compartilhado
 * `src/server/services/leaderMonthlyStatus.ts` para permitir consumo
 * canonico pelo painel RH (`loadMesAtualClosureStatus` §5.5). Zero
 * mudanca de superficie publica — `STATUS_PREENCHIMENTO_VALUES` e
 * `StatusPreenchimento` continuam sendo importados desta location
 * pelos callers pre-existentes (RV-13).
 */
export {
  STATUS_PREENCHIMENTO_VALUES,
  type StatusPreenchimento,
} from '../services/leaderMonthlyStatus';

// Import interno para uso local no arquivo — o `export {}` acima re-
// exporta para consumidores externos, mas as referencias internas
// deste arquivo precisam de import direto (constraint TypeScript).
import type { StatusPreenchimento } from '../services/leaderMonthlyStatus';

/** Enum canonico de escopo de `getPendentLeaders` (§3.11). */
export const ESCOPO_PENDENT_LEADERS_VALUES = ['empresa', 'minha_cadeia'] as const;

/** Enum canonico de campos ordenaveis de `getLeadersStatus` (§3.11). */
export const SORT_BY_LEADERS_STATUS_VALUES = [
  'name',
  'departamento',
  'statusPreenchimento',
] as const;

/** Direcao de ordenacao. */
export const SORT_DIR_VALUES = ['asc', 'desc'] as const;

// ============================================================
// Tipos publicos exportados (S075 — discriminated union)
// ============================================================

/** Familia 6 canonica (§3.11 — escala 1..5, forca `demanda=5`). */
export const FAMILIA_6_JOB_FAMILY = 'lideranca_gestao' as const;

/** Estado de status do mes (§4.1). */
export type StatusMes = (typeof STATUS_MES_VALUES)[number];

/**
 * Linha do colaborador no retorno da aba RH de `getMonthlyInputForm`.
 * `custoTotalMes` e `faltas` sao strings/nulos pois refletem o schema
 * (decimal/int nullable). Os campos de identificacao vem de `employees`.
 */
export interface MonthlyInputFormRHRow {
  employeeId: number;
  name: string;
  departamento: string;
  cargo: string;
  custoTotalMes: string | null;
  faltas: number | null;
}

/**
 * Linha da variavel no retorno da aba Lider de `getMonthlyInputForm`.
 * `weight`, `variableName` e `unit` refletem as variaveis vigentes do
 * colaborador (ME-fila6 D3 — `listEmployeeVariables`: snapshot individual
 * de `employeeGoals` quando as 4 metas estao definidas; senao template).
 * `meta` reflete o `employeeGoals.goal` canonicamente
 * configurado pelo RH por `(employeeId, variableIndex)` — `null` quando
 * a meta ainda nao foi configurada (S259 consumida na ME-fila2-seed).
 */
export interface MonthlyInputFormLeaderVariable {
  variableIndex: number;
  variableName: string;
  unit: string;
  weight: string;
  meta: string | null;
  demanda: string | null;
  executado: string | null;
}

/** Linha do liderado no retorno da aba Lider de `getMonthlyInputForm`. */
export interface MonthlyInputFormLeaderRow {
  employeeId: number;
  name: string;
  jobFamily: string;
  familia6: boolean;
  variaveis: MonthlyInputFormLeaderVariable[];
}

/**
 * Resultado canonico de `getMonthlyInputForm` (S075). Discriminated union
 * por `abaAtiva` — a UI renderiza forms distintos para RH e Lider e o
 * backend evita colapsar em objeto opcional. Todos os campos calculados
 * refletem exatamente o estado persistido no momento da consulta.
 */
export type MonthlyInputFormResult =
  | {
      abaAtiva: 'rh';
      companyId: number;
      mes: string;
      status: StatusMes;
      diasUteis: number | null;
      colaboradores: MonthlyInputFormRHRow[];
      statusPreenchimento: StatusPreenchimento;
    }
  | {
      abaAtiva: 'lider';
      companyId: number;
      mes: string;
      status: StatusMes;
      liderId: number;
      liderTipo: 'employee' | 'clevel';
      liderados: MonthlyInputFormLeaderRow[];
      statusPreenchimento: StatusPreenchimento;
    };

/**
 * Resultado canonico de `saveMonthlyRHData` e `saveMonthlyLeaderData`.
 * Contadores auditaveis pos-transacao (S070). O caller da UI usa
 * `colaboradoresGravados`/`variaveisGravadas` para exibir feedback.
 */
export interface SaveMonthlyDataResult {
  ok: true;
  companyId: number;
  mes: string;
  colaboradoresGravados: number;
  variaveisGravadas: number;
}

/** Linha de `getLeadersStatus`. */
export interface LeaderStatusRow {
  liderId: number;
  liderTipo: 'employee' | 'clevel';
  name: string;
  departamento: string;
  cargo: string;
  qtdLiderados: number;
  statusPreenchimento: StatusPreenchimento;
}

/** Linha de `getPendentLeaders` (§4.6). */
export interface PendentLeaderRow {
  liderId: number;
  liderTipo: 'employee' | 'clevel';
  name: string;
  departamento: string;
  cargo: string;
  liderDoLiderNome: string | null;
  liderDoLiderId: number | null;
}

// ============================================================
// Helpers privados
// ============================================================

/**
 * Guard canonico cruzado (§2.4): super_admin atravessa; demais roles
 * cruzam contra o `companyId` do proprio JWT. Reusado por todas as procs
 * do sub-router.
 */
function assertCompanyScope(user: AuthenticatedUser, companyId: number): void {
  assertUserCompanyScope(user, companyId, 'Empresa fora do escopo.');
}

/**
 * Resolve o status canonico do mes (companyId, mes). Retorna 'aberto'
 * quando nao existe linha em `monthlyClosureStatus` (default canonico
 * do schema — o INSERT so ocorre no primeiro `monthlyClosure.unlockMonth`
 * ou no fechamento automatico do dia 11).
 */
async function resolveMonthStatus(
  db: RoipDatabase,
  companyId: number,
  mes: string,
): Promise<StatusMes> {
  const rows = await db
    .select({ status: monthlyClosureStatus.status })
    .from(monthlyClosureStatus)
    .where(and(eq(monthlyClosureStatus.companyId, companyId), eq(monthlyClosureStatus.mes, mes)))
    .limit(1);
  return rows[0]?.status ?? 'aberto';
}

/**
 * Verifica se o instante `now` esta em ou apos as 00:00 UTC do dia 5 do
 * mes SUBSEQUENTE ao `mes` de referencia (S081 — server-time UTC).
 */
function isPastDay5OfNextMonth(mes: string, now: Date): boolean {
  const [anoStr, mesStr] = mes.split('-');
  const ano = Number(anoStr);
  const mesNum = Number(mesStr);
  // mesNum e 1..12; o mes subsequente e (mesNum) em base 0-indexed do JS.
  const day5NextMonth = Date.UTC(ano, mesNum, 5, 0, 0, 0);
  return now.getTime() >= day5NextMonth;
}

/**
 * Lista os liderados diretos do lider (liderId, liderTipo) no mes de
 * referencia (semantica S080). Retorna employeeIds que estao ativos em
 * `employees` no momento — inativos nao aparecem na lista de
 * preenchimento (§3.13; UI so mostra ativos no formulario).
 */
// ============================================================
// Helpers canonicos §3.11 — ME-B9-fechamento CORR1
// ============================================================
//
// `listDirectLedInMonth` e `computeStatusForLeader` foram extraidas
// para service compartilhado `src/server/services/leaderMonthlyStatus.ts`
// (RV-14) para permitir reuso canonico pelo painel RH
// (`loadMesAtualClosureStatus` §5.5 — D-B9F-CARD-LIDERES-DIVERGENTE
// ENCERRADO). Wrappers locais preservados abaixo mantem a superficie
// interna do router intacta bit-a-bit — zero mudanca nos callsites.

import {
  computeStatusForLeader as computeStatusForLeaderService,
  listDirectLedInMonth as listDirectLedInMonthService,
} from '../services/leaderMonthlyStatus';

async function listDirectLedInMonth(
  db: RoipDatabase,
  companyId: number,
  liderId: number,
  liderTipo: 'employee' | 'clevel',
  mes: string,
): Promise<number[]> {
  return listDirectLedInMonthService(db, companyId, liderId, liderTipo, mes);
}

/**
 * Calcula o statusPreenchimento canonico da aba RH de um mes:
 *   - `Preenchido` — todos os colaboradores ativos tem custoTotalMes E
 *     faltas E `companyMonthlyData.diasUteis`.
 *   - `Não preenchido` — nenhum dado presente.
 *   - `Parcial` — caso intermediario.
 */
function computeStatusRH(
  colaboradoresTotal: number,
  colaboradoresComDados: number,
  diasUteisPresente: boolean,
): StatusPreenchimento {
  if (colaboradoresTotal === 0) {
    // Empresa sem colaboradores ativos — statusPreenchimento canonico e
    // "Preenchido" se diasUteis presente, "Não preenchido" caso
    // contrario. Nao ha 3o estado — nao ha dado a preencher.
    return diasUteisPresente ? 'Preenchido' : 'Não preenchido';
  }
  if (colaboradoresComDados === 0 && !diasUteisPresente) {
    return 'Não preenchido';
  }
  if (colaboradoresComDados === colaboradoresTotal && diasUteisPresente) {
    return 'Preenchido';
  }
  return 'Parcial';
}

/**
 * Calcula o statusPreenchimento canonico da aba Lider para um lider no
 * mes. Requer que TODAS as variaveis com peso>0 de TODOS os liderados
 * diretos tenham `demanda` E `executado` para ser `Preenchido`.
 */
function computeStatusLeader(totalCellsRequired: number, cellsFilled: number): StatusPreenchimento {
  if (totalCellsRequired === 0) {
    // Lider sem liderados no mes — sem dado a preencher, retornar
    // "Não preenchido" para acionar o filtro de pendencias apenas
    // quando ha liderados de fato.
    return 'Não preenchido';
  }
  if (cellsFilled === 0) {
    return 'Não preenchido';
  }
  if (cellsFilled === totalCellsRequired) {
    return 'Preenchido';
  }
  return 'Parcial';
}

// ============================================================
// Factory canonica do sub-router
// ============================================================

/**
 * Factory canonica do sub-router `monthlyData`. Sem parametros —
 * simetria com `createDashboardRouter`, `createEconomicDiagnosisRouter` e
 * `createQuarterlyCalculationRouter`. As procs nao consomem motor
 * determinístico (motores sao acionados por `monthlyClosure.*`, escopo
 * de ME futura do §3.11).
 */
export function createMonthlyDataRouter() {
  return router({
    // ============================================================
    // Proc 1 — getMonthlyInputForm (§3.11)
    // ============================================================
    getMonthlyInputForm: roleProcedure(['super_admin', 'rh', 'rh_lider', 'clevel', 'lider'])
      .input(
        z.object({
          companyId: z.number().int().positive(),
          mes: MES_INPUT_SCHEMA_MONTHLY,
          aba: ABA_INPUT_SCHEMA_MONTHLY,
          liderId: z.number().int().positive().optional(),
          liderTipo: LIDER_TIPO_INPUT_SCHEMA_MONTHLY.optional(),
        }),
      )
      .query(async ({ ctx, input }): Promise<MonthlyInputFormResult> => {
        assertCompanyScope(ctx.user, input.companyId);

        const status = await resolveMonthStatus(ctx.db, input.companyId, input.mes);

        if (input.aba === 'rh') {
          // ME-B9.8-PATCH4 — aba RH: RH/RH-Lider/Super Admin livres;
          // tambem admite C-level com cLevelMembers.isRH=true (ex. Michelle,
          // COO Embrastec operando como RH nativo — ME 3.5 Dispatch 2).
          // Decisao canonica delegada a `decideRhAllowed` (fonte unica com
          // `rhAllowedProcedure`). I/O em cLevelMembers so quando role='clevel'.
          let clevelIsRH: boolean | null = null;
          if (ctx.user.role === 'clevel') {
            const cctx = await loadCLevelSessionContext(
              ctx.db,
              ctx.user.companyId,
              ctx.user.userId,
            );
            clevelIsRH = cctx === null ? null : cctx.isRH;
          }
          if (decideRhAllowed(ctx.user, clevelIsRH) === 'forbid') {
            throw new TRPCError({
              code: 'FORBIDDEN',
              message: 'Aba RH restrita a RH e Bruno.',
            });
          }

          // Dias uteis da empresa (companyMonthlyData — fonte canonica).
          const cmd = await getCompanyMonthlyDataByMonth(ctx.db, input.companyId, input.mes);
          const diasUteis = cmd?.diasUteis ?? null;

          // Colaboradores canonicamente elegiveis no mes M (S260 §3.11):
          // - admitidos ate o ultimo dia de M
          // - NAO desligados antes do primeiro dia de M
          // Substitui filtro por `status='ativo'` (pre-ME-fila2-seed), que
          // gerava dois defeitos: (1) colaboradores admitidos apos M
          // apareciam em M com campos vazios; (2) colaboradores desligados
          // antes do fim de M somiam retroativamente de M.
          const bounds = monthBounds(input.mes);
          const desligadosPreviosIds = await resolveDesligadosPreviosIds(
            ctx.db,
            input.companyId,
            bounds.firstDay,
          );
          const emps = await ctx.db
            .select({
              id: employees.id,
              name: employees.name,
              departamento: employees.departamento,
              descricaoCBO: employees.descricaoCBO,
            })
            .from(employees)
            .where(activeInMonthWhere(input.companyId, bounds, desligadosPreviosIds))
            .orderBy(asc(employees.name));

          // Dados ja lancados por colaborador no mes.
          const empIds = emps.map((e) => e.id);
          const dataByEmp = new Map<
            number,
            { custoTotalMes: string | null; faltas: number | null }
          >();
          if (empIds.length > 0) {
            const perfRows = await ctx.db
              .select({
                employeeId: performanceData.employeeId,
                custoTotalMes: performanceData.custoTotalMes,
                faltas: performanceData.faltas,
              })
              .from(performanceData)
              .where(
                and(
                  eq(performanceData.companyId, input.companyId),
                  eq(performanceData.mes, input.mes),
                  inArray(performanceData.employeeId, empIds),
                ),
              );
            for (const r of perfRows) {
              dataByEmp.set(r.employeeId, { custoTotalMes: r.custoTotalMes, faltas: r.faltas });
            }
          }

          const colaboradores: MonthlyInputFormRHRow[] = emps.map((e) => {
            const d = dataByEmp.get(e.id);
            return {
              employeeId: e.id,
              name: e.name,
              departamento: e.departamento,
              cargo: e.descricaoCBO,
              custoTotalMes: d?.custoTotalMes ?? null,
              faltas: d?.faltas ?? null,
            };
          });

          const colaboradoresComDados = colaboradores.filter(
            (c) => c.custoTotalMes !== null && c.faltas !== null,
          ).length;
          const statusPreenchimento = computeStatusRH(
            colaboradores.length,
            colaboradoresComDados,
            diasUteis !== null,
          );

          return {
            abaAtiva: 'rh',
            companyId: input.companyId,
            mes: input.mes,
            status,
            diasUteis,
            colaboradores,
            statusPreenchimento,
          };
        }

        // Aba Lider — precisa de liderId e liderTipo.
        if (input.liderId === undefined || input.liderTipo === undefined) {
          throw new TRPCError({
            code: 'BAD_REQUEST',
            message: 'Aba Líder requer liderId e liderTipo.',
          });
        }

        // Autorizacao por perfil na aba Lider (§3.11):
        //   - RH, RH-Lider, Super Admin: qualquer liderId da empresa;
        //   - Lider: liderId = ctx.user.userId E liderTipo = 'employee';
        //   - C-level: liderId = ctx.user.userId E liderTipo = 'clevel'.
        if (ctx.user.role === 'lider') {
          if (input.liderTipo !== 'employee' || input.liderId !== ctx.user.userId) {
            throw new TRPCError({
              code: 'FORBIDDEN',
              message: 'Líder só acessa a própria aba.',
            });
          }
        }
        if (ctx.user.role === 'clevel') {
          if (input.liderTipo !== 'clevel' || input.liderId !== ctx.user.userId) {
            throw new TRPCError({
              code: 'FORBIDDEN',
              message: 'C-level só acessa a própria aba.',
            });
          }
        }

        // Liderados diretos no mes.
        const liderados = await listDirectLedInMonth(
          ctx.db,
          input.companyId,
          input.liderId,
          input.liderTipo,
          input.mes,
        );

        // Dados basicos dos liderados.
        const liderRows: MonthlyInputFormLeaderRow[] = [];
        let totalCellsRequired = 0;
        let cellsFilled = 0;

        if (liderados.length > 0) {
          const empRows = await ctx.db
            .select({
              id: employees.id,
              name: employees.name,
              jobFamily: employees.jobFamily,
            })
            .from(employees)
            .where(inArray(employees.id, liderados))
            .orderBy(asc(employees.name));

          // ME-fila6 D3 — variaveis vigentes por colaborador (snapshot
          // individual quando as 4 metas estao definidas; senao template).
          const variablesByEmployee = await listEmployeeVariables(
            ctx.db,
            input.companyId,
            empRows.map((e) => ({ id: e.id, jobFamily: e.jobFamily })),
          );

          // Buscar performanceData de todos os liderados no mes.
          const perfRows = await ctx.db
            .select({
              id: performanceData.id,
              employeeId: performanceData.employeeId,
            })
            .from(performanceData)
            .where(
              and(
                eq(performanceData.companyId, input.companyId),
                eq(performanceData.mes, input.mes),
                inArray(
                  performanceData.employeeId,
                  empRows.map((e) => e.id),
                ),
              ),
            );
          const perfByEmp = new Map<number, number>();
          for (const p of perfRows) {
            perfByEmp.set(p.employeeId, p.id);
          }

          // Buscar variaveis ja lancadas.
          const perfIds = Array.from(perfByEmp.values());
          const perfVarByPerf = new Map<
            number,
            Map<number, { demanda: string | null; executado: string | null }>
          >();
          if (perfIds.length > 0) {
            const varRows = await ctx.db
              .select({
                performanceDataId: performanceVariableData.performanceDataId,
                variableIndex: performanceVariableData.variableIndex,
                demanda: performanceVariableData.demanda,
                executado: performanceVariableData.executado,
              })
              .from(performanceVariableData)
              .where(inArray(performanceVariableData.performanceDataId, perfIds));
            for (const v of varRows) {
              let inner = perfVarByPerf.get(v.performanceDataId);
              if (!inner) {
                inner = new Map();
                perfVarByPerf.set(v.performanceDataId, inner);
              }
              inner.set(v.variableIndex, { demanda: v.demanda, executado: v.executado });
            }
          }

          // Buscar metas canonicas dos liderados (S259 consumida na
          // ME-fila2-seed). `employeeGoals.goal` eh a fonte canonica da
          // coluna Meta §14.14. Indexado por `(employeeId, variableIndex)`.
          const goalsByEmpVar = new Map<string, string>();
          const empIds = empRows.map((e) => e.id);
          if (empIds.length > 0) {
            const goalRows = await ctx.db
              .select({
                employeeId: employeeGoals.employeeId,
                variableIndex: employeeGoals.variableIndex,
                goal: employeeGoals.goal,
              })
              .from(employeeGoals)
              .where(inArray(employeeGoals.employeeId, empIds));
            for (const g of goalRows) {
              goalsByEmpVar.set(`${g.employeeId}:${g.variableIndex}`, g.goal);
            }
          }

          for (const emp of empRows) {
            const vars = variablesByEmployee.get(emp.id) ?? [];
            const perfId = perfByEmp.get(emp.id);
            const varsFilled = perfId !== undefined ? perfVarByPerf.get(perfId) : undefined;
            const variaveis: MonthlyInputFormLeaderVariable[] = vars.map((v) => {
              const filled = varsFilled?.get(v.variableIndex);
              const isPesoZero = Number(v.weight) === 0;
              // Contabilizacao de statusPreenchimento canonico: apenas
              // variaveis com peso>0 entram no total.
              if (!isPesoZero) {
                totalCellsRequired += 1;
                if (filled && filled.demanda !== null && filled.executado !== null) {
                  cellsFilled += 1;
                }
              }
              const meta = goalsByEmpVar.get(`${emp.id}:${v.variableIndex}`) ?? null;
              return {
                variableIndex: v.variableIndex,
                variableName: v.variableName,
                unit: v.unit,
                weight: v.weight,
                meta,
                demanda: filled?.demanda ?? null,
                executado: filled?.executado ?? null,
              };
            });
            liderRows.push({
              employeeId: emp.id,
              name: emp.name,
              jobFamily: emp.jobFamily,
              familia6: emp.jobFamily === FAMILIA_6_JOB_FAMILY,
              variaveis,
            });
          }
        }

        const statusPreenchimento = computeStatusLeader(totalCellsRequired, cellsFilled);

        return {
          abaAtiva: 'lider',
          companyId: input.companyId,
          mes: input.mes,
          status,
          liderId: input.liderId,
          liderTipo: input.liderTipo,
          liderados: liderRows,
          statusPreenchimento,
        };
      }),

    // ============================================================
    // Proc 2 — saveMonthlyRHData (§3.11 + §3.12)
    // ============================================================
    saveMonthlyRHData: rhAllowedProcedure()
      .input(
        z.object({
          companyId: z.number().int().positive(),
          mes: MES_INPUT_SCHEMA_MONTHLY,
          diasUteis: z.number().int().optional(),
          colaboradores: z
            .array(
              z.object({
                employeeId: z.number().int().positive(),
                custoTotalMes: z.string().min(1).optional(),
                faltas: z.number().int().min(0).optional(),
              }),
            )
            .optional(),
        }),
      )
      .mutation(async ({ ctx, input }): Promise<SaveMonthlyDataResult> => {
        assertCompanyScope(ctx.user, input.companyId);

        // Guard canonico de estado do mes (§3.12 — mes fechado bloqueia
        // exceto Super Admin).
        const status = await resolveMonthStatus(ctx.db, input.companyId, input.mes);
        if (status === 'fechado' && ctx.user.role !== 'super_admin') {
          throw new TRPCError({
            code: 'FORBIDDEN',
            message: MSG_MES_FECHADO,
          });
        }

        // Pelo menos um dos dois campos deve estar presente.
        const hasDiasUteis = input.diasUteis !== undefined;
        const hasColaboradores =
          input.colaboradores !== undefined && input.colaboradores.length > 0;
        if (!hasDiasUteis && !hasColaboradores) {
          throw new TRPCError({
            code: 'BAD_REQUEST',
            message: 'Nada a salvar: informe diasUteis ou colaboradores.',
          });
        }

        // Validacao canonica de diasUteis (§3.12).
        if (hasDiasUteis) {
          const d = input.diasUteis!;
          if (d < 1 || d > 31) {
            throw new TRPCError({
              code: 'BAD_REQUEST',
              message: MSG_DIAS_UTEIS_RANGE,
            });
          }
        }

        // Validacao canonica dos colaboradores (§3.12).
        if (hasColaboradores) {
          // ME-1.28 — `diasUteis` so e exigido quando algum colaborador do
          // payload traz `faltas` (custo e validado contra `diasUteis`;
          // custo isolado nao depende dele). Resolve de input ou base.
          const algumComFaltas = input.colaboradores!.some((c) => c.faltas !== undefined);
          let effectiveDiasUteis: number | null = null;
          if (hasDiasUteis) {
            effectiveDiasUteis = input.diasUteis!;
          } else {
            const cmd = await getCompanyMonthlyDataByMonth(ctx.db, input.companyId, input.mes);
            effectiveDiasUteis = cmd?.diasUteis ?? null;
          }
          if (algumComFaltas && effectiveDiasUteis === null) {
            throw new TRPCError({
              code: 'BAD_REQUEST',
              message: MSG_FALTA_DIAS_UTEIS,
            });
          }

          // Validacao por colaborador — cada campo so quando informado.
          for (const c of input.colaboradores!) {
            if (c.custoTotalMes !== undefined && Number(c.custoTotalMes) <= 0) {
              throw new TRPCError({
                code: 'BAD_REQUEST',
                message: MSG_CUSTO_MAIOR_ZERO,
              });
            }
            if (c.faltas !== undefined && effectiveDiasUteis !== null) {
              if (c.faltas > effectiveDiasUteis) {
                throw new TRPCError({
                  code: 'BAD_REQUEST',
                  message: MSG_FALTAS_MAIOR_DIAS_UTEIS,
                });
              }
            }
          }

          // Cross-scope: garantir que todos os employeeIds pertencem a
          // companyId (evita vazamento entre empresas).
          const empIds = input.colaboradores!.map((c) => c.employeeId);
          const empRows = await ctx.db
            .select({ id: employees.id })
            .from(employees)
            .where(and(eq(employees.companyId, input.companyId), inArray(employees.id, empIds)));
          if (empRows.length !== empIds.length) {
            throw new TRPCError({
              code: 'FORBIDDEN',
              message: 'Colaborador fora do escopo da empresa.',
            });
          }
        }

        // Transacao atomica S070.
        let colaboradoresGravados = 0;
        await ctx.db.transaction(async (tx) => {
          if (hasDiasUteis) {
            const cmd = await getCompanyMonthlyDataByMonth(tx, input.companyId, input.mes);
            if (cmd === undefined) {
              await tx.insert(companyMonthlyData).values({
                companyId: input.companyId,
                mes: input.mes,
                diasUteis: input.diasUteis,
              });
            } else {
              await tx
                .update(companyMonthlyData)
                .set({ diasUteis: input.diasUteis })
                .where(
                  and(
                    eq(companyMonthlyData.companyId, input.companyId),
                    eq(companyMonthlyData.mes, input.mes),
                  ),
                );
            }
          }

          if (hasColaboradores) {
            for (const c of input.colaboradores!) {
              // ME-1.28 — colaborador sem nenhum campo de dado e no-op.
              if (c.custoTotalMes === undefined && c.faltas === undefined) {
                continue;
              }
              const pdRows = await tx
                .select({ id: performanceData.id })
                .from(performanceData)
                .where(
                  and(
                    eq(performanceData.companyId, input.companyId),
                    eq(performanceData.employeeId, c.employeeId),
                    eq(performanceData.mes, input.mes),
                  ),
                )
                .limit(1);
              if (pdRows.length === 0) {
                // ME-1.28 — insere apenas os campos informados; omitidos
                // assumem o default do schema (custoTotalMes null, faltas 0).
                const values: NewPerformanceData = {
                  companyId: input.companyId,
                  employeeId: c.employeeId,
                  mes: input.mes,
                };
                if (c.custoTotalMes !== undefined) {
                  values.custoTotalMes = c.custoTotalMes;
                }
                if (c.faltas !== undefined) {
                  values.faltas = c.faltas;
                }
                await tx.insert(performanceData).values(values);
              } else {
                // S079 — setter dedicado por dono do dado ("input RH").
                await updatePerformanceDataInputRH(tx, input.companyId, c.employeeId, input.mes, {
                  custoTotalMes: c.custoTotalMes,
                  faltas: c.faltas,
                });
              }
              colaboradoresGravados += 1;
            }
          }
        });

        return {
          ok: true,
          companyId: input.companyId,
          mes: input.mes,
          colaboradoresGravados,
          variaveisGravadas: 0,
        };
      }),

    // ============================================================
    // Proc 3 — saveMonthlyLeaderData (§3.11 + §3.12 + S080)
    // ============================================================
    saveMonthlyLeaderData: roleProcedure(['super_admin', 'rh', 'rh_lider', 'clevel', 'lider'])
      .input(
        z.object({
          companyId: z.number().int().positive(),
          mes: MES_INPUT_SCHEMA_MONTHLY,
          liderId: z.number().int().positive(),
          liderTipo: LIDER_TIPO_INPUT_SCHEMA_MONTHLY,
          liderados: z
            .array(
              z.object({
                employeeId: z.number().int().positive(),
                variaveis: z
                  .array(
                    z.object({
                      variableIndex: z.number().int().min(0),
                      demanda: z.string().min(1),
                      executado: z.string().min(1),
                    }),
                  )
                  .min(1),
              }),
            )
            .min(1),
        }),
      )
      .mutation(async ({ ctx, input }): Promise<SaveMonthlyDataResult> => {
        assertCompanyScope(ctx.user, input.companyId);

        // Autorizacao por perfil (§3.11):
        //   - Lider: liderId=ctx.user.userId E liderTipo='employee';
        //   - C-level: liderId=ctx.user.userId E liderTipo='clevel';
        //   - RH/RH-Lider/Super Admin: qualquer liderId da empresa.
        if (ctx.user.role === 'lider') {
          if (input.liderTipo !== 'employee' || input.liderId !== ctx.user.userId) {
            throw new TRPCError({
              code: 'FORBIDDEN',
              message: 'Líder só salva a própria aba.',
            });
          }
        }
        if (ctx.user.role === 'clevel') {
          if (input.liderTipo !== 'clevel' || input.liderId !== ctx.user.userId) {
            throw new TRPCError({
              code: 'FORBIDDEN',
              message: 'C-level só salva a própria aba.',
            });
          }
        }

        // Guard canonico de estado do mes (§3.12).
        const status = await resolveMonthStatus(ctx.db, input.companyId, input.mes);
        if (status === 'fechado' && ctx.user.role !== 'super_admin') {
          throw new TRPCError({
            code: 'FORBIDDEN',
            message: MSG_MES_FECHADO,
          });
        }

        // Para cada liderado: valida vinculo direto no mes (S080) e
        // resolve jobFamily. Cross-scope companyId ja garantido pelo
        // vinculo (employees.companyId).
        const liderCache = new Map<
          number,
          { jobFamily: JobFamily; familia6: boolean; ativoEmpresa: boolean }
        >();
        for (const l of input.liderados) {
          const link = await resolveLeaderLinkAtMonth(ctx.db, l.employeeId, input.mes);
          if (link === undefined) {
            throw new TRPCError({
              code: 'FORBIDDEN',
              message: 'Liderado sem vínculo no mês.',
            });
          }
          const okVinculo =
            input.liderTipo === 'employee'
              ? link.liderId === input.liderId
              : link.clevelId === input.liderId;
          if (!okVinculo) {
            throw new TRPCError({
              code: 'FORBIDDEN',
              message: 'Liderado fora da cadeia direta do líder no mês.',
            });
          }

          const empRows = await ctx.db
            .select({
              id: employees.id,
              companyId: employees.companyId,
              jobFamily: employees.jobFamily,
            })
            .from(employees)
            .where(eq(employees.id, l.employeeId))
            .limit(1);
          const emp = empRows[0];
          if (!emp) {
            throw new TRPCError({
              code: 'NOT_FOUND',
              message: 'Liderado não encontrado.',
            });
          }
          if (emp.companyId !== input.companyId) {
            throw new TRPCError({
              code: 'FORBIDDEN',
              message: 'Liderado fora do escopo da empresa.',
            });
          }
          liderCache.set(l.employeeId, {
            jobFamily: emp.jobFamily,
            familia6: emp.jobFamily === FAMILIA_6_JOB_FAMILY,
            ativoEmpresa: true,
          });
        }

        // ME-fila6 D3 — variaveis vigentes por liderado (snapshot individual
        // quando as 4 metas estao definidas; senao template da familia).
        const variablesByEmployee = await listEmployeeVariables(
          ctx.db,
          input.companyId,
          [...liderCache.entries()].map(([id, info]) => ({ id, jobFamily: info.jobFamily })),
        );
        function getVarsMap(employeeId: number) {
          const map = new Map<number, { weight: string; variableName: string; unit: string }>();
          for (const v of variablesByEmployee.get(employeeId) ?? []) {
            map.set(v.variableIndex, {
              weight: v.weight,
              variableName: v.variableName,
              unit: v.unit,
            });
          }
          return map;
        }

        // Validacao canonica de cada variavel do input (§3.12).
        // Percorremos ANTES da transacao para evitar rollback custoso em
        // casos ruins (mesma familia de precedente RV-04 do ME-035).
        for (const l of input.liderados) {
          const info = liderCache.get(l.employeeId)!;
          const varsMap = getVarsMap(l.employeeId);
          for (const v of l.variaveis) {
            const varMeta = varsMap.get(v.variableIndex);
            if (!varMeta) {
              throw new TRPCError({
                code: 'BAD_REQUEST',
                message: 'Variável canônica desconhecida para a família do liderado.',
              });
            }
            if (Number(varMeta.weight) === 0) {
              throw new TRPCError({
                code: 'BAD_REQUEST',
                message: MSG_VARIAVEL_PESO_ZERO,
              });
            }
            if (info.familia6) {
              // Familia 6 (`lideranca_gestao`): executado inteiro 1..5.
              const exec = Number(v.executado);
              if (!Number.isInteger(exec) || exec < 1 || exec > 5) {
                throw new TRPCError({
                  code: 'BAD_REQUEST',
                  message: MSG_FAMILIA_6_NOTA_INVALIDA,
                });
              }
            } else {
              // Regra geral (§3.12): demanda > 0, executado >= 0.
              if (Number(v.demanda) <= 0) {
                throw new TRPCError({
                  code: 'BAD_REQUEST',
                  message: 'A demanda deve ser maior que zero.',
                });
              }
              if (Number(v.executado) < 0) {
                throw new TRPCError({
                  code: 'BAD_REQUEST',
                  message: 'O executado não pode ser negativo.',
                });
              }
            }
          }
        }

        // Transacao atomica S070.
        let variaveisGravadas = 0;
        await ctx.db.transaction(async (tx) => {
          for (const l of input.liderados) {
            const info = liderCache.get(l.employeeId)!;
            // Garantir linha de performanceData (a variavel referencia
            // performanceDataId — nao ha como gravar sem pai).
            const pdRows = await tx
              .select({ id: performanceData.id })
              .from(performanceData)
              .where(
                and(
                  eq(performanceData.companyId, input.companyId),
                  eq(performanceData.employeeId, l.employeeId),
                  eq(performanceData.mes, input.mes),
                ),
              )
              .limit(1);
            let perfDataId: number;
            if (pdRows.length === 0) {
              const [insertedRow] = await tx
                .insert(performanceData)
                .values({
                  companyId: input.companyId,
                  employeeId: l.employeeId,
                  mes: input.mes,
                })
                .$returningId();
              if (!insertedRow) {
                throw new Error(
                  'saveMonthlyLeaderData: insert de performanceData retornou sem id.',
                );
              }
              perfDataId = insertedRow.id;
            } else {
              const first = pdRows[0];
              if (!first) {
                throw new Error(
                  'saveMonthlyLeaderData: linha de performanceData sumiu entre SELECT e uso.',
                );
              }
              perfDataId = first.id;
            }

            const varsMap = getVarsMap(l.employeeId);
            for (const v of l.variaveis) {
              const varMeta = varsMap.get(v.variableIndex)!;
              // Familia 6: forca demanda=5 no backend, ignora valor do
              // input (§3.11).
              const demandaFinal = info.familia6 ? '5' : v.demanda;

              const existRows = await tx
                .select({ id: performanceVariableData.id })
                .from(performanceVariableData)
                .where(
                  and(
                    eq(performanceVariableData.performanceDataId, perfDataId),
                    eq(performanceVariableData.variableIndex, v.variableIndex),
                  ),
                )
                .limit(1);
              if (existRows.length === 0) {
                await tx.insert(performanceVariableData).values({
                  performanceDataId: perfDataId,
                  variableIndex: v.variableIndex,
                  demanda: demandaFinal,
                  executado: v.executado,
                  peso: varMeta.weight,
                });
              } else {
                // S079 — setter dedicado por dono do dado ("input lider").
                await updatePerformanceVariableInputLeader(tx, perfDataId, v.variableIndex, {
                  demanda: demandaFinal,
                  executado: v.executado,
                });
              }
              variaveisGravadas += 1;
            }
          }
        });

        return {
          ok: true,
          companyId: input.companyId,
          mes: input.mes,
          colaboradoresGravados: input.liderados.length,
          variaveisGravadas,
        };
      }),

    // ============================================================
    // Proc 4 — getLeadersStatus (§3.11 — RH/Bruno)
    // ============================================================
    getLeadersStatus: rhAllowedProcedure()
      .input(
        z.object({
          companyId: z.number().int().positive(),
          mes: MES_INPUT_SCHEMA_MONTHLY,
          sortBy: z.enum(SORT_BY_LEADERS_STATUS_VALUES).optional(),
          sortDir: z.enum(SORT_DIR_VALUES).optional(),
        }),
      )
      .query(async ({ ctx, input }): Promise<LeaderStatusRow[]> => {
        assertCompanyScope(ctx.user, input.companyId);

        const sortBy = input.sortBy ?? 'name';
        const sortDir = input.sortDir ?? 'asc';

        // Coletar lideres candidatos: employees isLider=true da empresa +
        // cLevelMembers da empresa. Depois filtrar por "tem >=1 liderado
        // direto no mes".
        const empLeaders = await ctx.db
          .select({
            id: employees.id,
            name: employees.name,
            departamento: employees.departamento,
            descricaoCBO: employees.descricaoCBO,
            isLider: employees.isLider,
            status: employees.status,
          })
          .from(employees)
          .where(and(eq(employees.companyId, input.companyId), eq(employees.status, 'ativo')));

        const clevelLeaders = await ctx.db
          .select({
            id: cLevelMembers.id,
            name: cLevelMembers.name,
            departamento: cLevelMembers.departamento,
            cargo: cLevelMembers.cargo,
            status: cLevelMembers.status,
          })
          .from(cLevelMembers)
          .where(
            and(eq(cLevelMembers.companyId, input.companyId), eq(cLevelMembers.status, 'ativo')),
          );

        const results: LeaderStatusRow[] = [];

        for (const l of empLeaders) {
          if (!l.isLider) continue;
          const liderados = await listDirectLedInMonth(
            ctx.db,
            input.companyId,
            l.id,
            'employee',
            input.mes,
          );
          if (liderados.length === 0) continue;
          const statusPreenchimento = await computeStatusForLeader(
            ctx.db,
            input.companyId,
            input.mes,
            liderados,
          );
          results.push({
            liderId: l.id,
            liderTipo: 'employee',
            name: l.name,
            departamento: l.departamento,
            cargo: l.descricaoCBO,
            qtdLiderados: liderados.length,
            statusPreenchimento,
          });
        }

        for (const l of clevelLeaders) {
          const liderados = await listDirectLedInMonth(
            ctx.db,
            input.companyId,
            l.id,
            'clevel',
            input.mes,
          );
          if (liderados.length === 0) continue;
          const statusPreenchimento = await computeStatusForLeader(
            ctx.db,
            input.companyId,
            input.mes,
            liderados,
          );
          results.push({
            liderId: l.id,
            liderTipo: 'clevel',
            name: l.name,
            departamento: l.departamento,
            cargo: l.cargo,
            qtdLiderados: liderados.length,
            statusPreenchimento,
          });
        }

        // Ordenacao canonica.
        results.sort((a, b) => {
          let cmp = 0;
          if (sortBy === 'name') cmp = a.name.localeCompare(b.name);
          else if (sortBy === 'departamento') cmp = a.departamento.localeCompare(b.departamento);
          else if (sortBy === 'statusPreenchimento')
            cmp = a.statusPreenchimento.localeCompare(b.statusPreenchimento);
          return sortDir === 'asc' ? cmp : -cmp;
        });

        return results;
      }),

    // ============================================================
    // Proc 5 — getPendentLeaders (§3.11 + §4.6 + S077 + S081)
    // ============================================================
    getPendentLeaders: roleProcedure(['super_admin', 'rh', 'rh_lider', 'clevel', 'lider'])
      .input(
        z.object({
          companyId: z.number().int().positive(),
          mes: MES_INPUT_SCHEMA_MONTHLY,
          escopo: z.enum(ESCOPO_PENDENT_LEADERS_VALUES),
          liderId: z.number().int().positive().optional(),
          liderTipo: LIDER_TIPO_INPUT_SCHEMA_MONTHLY.optional(),
        }),
      )
      .query(async ({ ctx, input }): Promise<PendentLeaderRow[]> => {
        assertCompanyScope(ctx.user, input.companyId);

        // Autorizacao canonica por escopo (§3.11):
        //   - escopo='empresa': RH/RH-Lider/Super Admin;
        //   - escopo='minha_cadeia': Lider e C-level com liderId=proprio.
        if (input.escopo === 'empresa') {
          // ME-B9.8-PATCH4 — mesma ampliacao da aba RH do getMonthlyInputForm:
          // admite C-level com cLevelMembers.isRH=true (Michelle). Delegado
          // a `decideRhAllowed` canonico (fonte unica).
          let clevelIsRH: boolean | null = null;
          if (ctx.user.role === 'clevel') {
            const cctx = await loadCLevelSessionContext(
              ctx.db,
              ctx.user.companyId,
              ctx.user.userId,
            );
            clevelIsRH = cctx === null ? null : cctx.isRH;
          }
          if (decideRhAllowed(ctx.user, clevelIsRH) === 'forbid') {
            throw new TRPCError({
              code: 'FORBIDDEN',
              message: 'Escopo empresa restrito a RH e Bruno.',
            });
          }
        } else {
          // escopo='minha_cadeia'
          if (input.liderId === undefined || input.liderTipo === undefined) {
            throw new TRPCError({
              code: 'BAD_REQUEST',
              message: 'Escopo minha_cadeia requer liderId e liderTipo.',
            });
          }
          if (ctx.user.role === 'lider') {
            if (input.liderTipo !== 'employee' || input.liderId !== ctx.user.userId) {
              throw new TRPCError({
                code: 'FORBIDDEN',
                message: 'Líder só consulta a própria cadeia.',
              });
            }
          } else if (ctx.user.role === 'clevel') {
            if (input.liderTipo !== 'clevel' || input.liderId !== ctx.user.userId) {
              throw new TRPCError({
                code: 'FORBIDDEN',
                message: 'C-level só consulta a própria cadeia.',
              });
            }
          }
          // super_admin/rh/rh_lider passam com qualquer (liderId, liderTipo).
        }

        // Pre-condicao canonica S077: NOW() >= dia 5 do mes subsequente
        // (S081 — server-time UTC).
        if (!isPastDay5OfNextMonth(input.mes, new Date())) {
          throw new TRPCError({
            code: 'PRECONDITION_FAILED',
            message: 'Lista de pendências só fica disponível a partir do dia 5 do mês subsequente.',
          });
        }

        // Coletar lideres candidatos.
        const empLeaders = await ctx.db
          .select({
            id: employees.id,
            name: employees.name,
            departamento: employees.departamento,
            descricaoCBO: employees.descricaoCBO,
            isLider: employees.isLider,
            status: employees.status,
          })
          .from(employees)
          .where(and(eq(employees.companyId, input.companyId), eq(employees.status, 'ativo')));

        const clevelLeaders = await ctx.db
          .select({
            id: cLevelMembers.id,
            name: cLevelMembers.name,
            departamento: cLevelMembers.departamento,
            cargo: cLevelMembers.cargo,
            status: cLevelMembers.status,
          })
          .from(cLevelMembers)
          .where(
            and(eq(cLevelMembers.companyId, input.companyId), eq(cLevelMembers.status, 'ativo')),
          );

        const results: PendentLeaderRow[] = [];

        for (const l of empLeaders) {
          if (!l.isLider) continue;
          // Escopo minha_cadeia: filtrar so lideres cujo lider-do-lider
          // (no mes) e o requester.
          if (input.escopo === 'minha_cadeia') {
            const linkOfLider = await resolveLeaderLinkAtMonth(ctx.db, l.id, input.mes);
            if (!linkOfLider) continue;
            const okDireto =
              input.liderTipo === 'employee'
                ? linkOfLider.liderId === input.liderId
                : linkOfLider.clevelId === input.liderId;
            if (!okDireto) continue;
          }

          const liderados = await listDirectLedInMonth(
            ctx.db,
            input.companyId,
            l.id,
            'employee',
            input.mes,
          );
          if (liderados.length === 0) continue;
          const statusPreenchimento = await computeStatusForLeader(
            ctx.db,
            input.companyId,
            input.mes,
            liderados,
          );
          if (statusPreenchimento !== 'Não preenchido') continue;

          const linkLider = await resolveLeaderLinkAtMonth(ctx.db, l.id, input.mes);
          let liderDoLiderNome: string | null = null;
          let liderDoLiderId: number | null = null;
          if (linkLider) {
            if (linkLider.liderId !== null) {
              const parentRows = await ctx.db
                .select({ name: employees.name })
                .from(employees)
                .where(eq(employees.id, linkLider.liderId))
                .limit(1);
              liderDoLiderNome = parentRows[0]?.name ?? null;
              liderDoLiderId = linkLider.liderId;
            } else if (linkLider.clevelId !== null) {
              const parentRows = await ctx.db
                .select({ name: cLevelMembers.name })
                .from(cLevelMembers)
                .where(eq(cLevelMembers.id, linkLider.clevelId))
                .limit(1);
              liderDoLiderNome = parentRows[0]?.name ?? null;
              liderDoLiderId = linkLider.clevelId;
            }
          }

          results.push({
            liderId: l.id,
            liderTipo: 'employee',
            name: l.name,
            departamento: l.departamento,
            cargo: l.descricaoCBO,
            liderDoLiderNome,
            liderDoLiderId,
          });
        }

        for (const l of clevelLeaders) {
          // C-level nao tem lider-do-lider canonico (§4.6 nao vincula
          // C-level a lider); no escopo minha_cadeia, C-levels nunca
          // aparecem em cadeia descendente.
          if (input.escopo === 'minha_cadeia') continue;

          const liderados = await listDirectLedInMonth(
            ctx.db,
            input.companyId,
            l.id,
            'clevel',
            input.mes,
          );
          if (liderados.length === 0) continue;
          const statusPreenchimento = await computeStatusForLeader(
            ctx.db,
            input.companyId,
            input.mes,
            liderados,
          );
          if (statusPreenchimento !== 'Não preenchido') continue;

          results.push({
            liderId: l.id,
            liderTipo: 'clevel',
            name: l.name,
            departamento: l.departamento,
            cargo: l.cargo,
            liderDoLiderNome: null,
            liderDoLiderId: null,
          });
        }

        results.sort((a, b) => a.name.localeCompare(b.name));
        return results;
      }),
  });
}

// ============================================================
// Helper compartilhado (fora do factory — reusado por 2 procs)
// ============================================================

/**
 * Calcula o `statusPreenchimento` canonico de um lider com uma lista de
 * liderados diretos no mes. Usado por `getLeadersStatus` e por
 * `getPendentLeaders`.
 */
async function computeStatusForLeader(
  db: RoipDatabase,
  companyId: number,
  mes: string,
  liderados: number[],
): Promise<StatusPreenchimento> {
  return computeStatusForLeaderService(db, companyId, mes, liderados);
}
