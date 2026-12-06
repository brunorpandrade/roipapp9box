// ROIP APP 9BOX — Route Handler `GET
// /api/super-admin/demonstracoes/perfil-individual/overview` (ME-D5).
//
// Alimenta o dashboard da secao Demonstracoes: metricas dos cards, listas
// de participantes e de perfis analisados, e o estado do link (ativo e
// path fixo do portal externo). Acesso restrito a Super Admin via
// `getServerSession` + narrowing `kind === 'super_admin'`
// (defense-in-depth ao middleware `/api/super-admin/`).
//
// Projeto paralelo (item 2.15): le so o silo externo; nenhum companyId,
// nenhuma tabela de tenant. A URL absoluta do link e montada no client a
// partir do `path` (window.location.origin), sem depender de env de host.
//
// Este arquivo exporta apenas GET (Next 15); constantes e DB no internals
// irmao (S366). RV-14: 1 statement por linha, 100 colunas.

import { NextResponse } from 'next/server';

import { getServerSession } from '../../../../../../server/session/serverSession';

import {
  DEMO_SLUG,
  buildExternalProfileDashboardOverview,
  getDemonstracoesDbClient,
  getExternalInstrumentAtivo,
  type ExternalDashboardOverview,
} from '../internals';

const PORTAL_PATH = '/perfil-individual';

export async function GET(): Promise<NextResponse> {
  const session = await getServerSession();
  if (session === null) {
    return NextResponse.json({ error: 'sessao_ausente' }, { status: 401 });
  }
  if (session.kind !== 'super_admin') {
    return NextResponse.json({ error: 'acesso_negado' }, { status: 403 });
  }

  const { db } = getDemonstracoesDbClient();
  const overview: ExternalDashboardOverview = await buildExternalProfileDashboardOverview(db);
  const ativo = await getExternalInstrumentAtivo(db, DEMO_SLUG);

  return NextResponse.json(
    {
      metricas: overview.metricas,
      participantes: overview.participantes,
      analisados: overview.analisados,
      link: { ativo, path: PORTAL_PATH },
    },
    { status: 200 },
  );
}
