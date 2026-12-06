// ROIP APP 9BOX — Route Handler `POST
// /api/super-admin/demonstracoes/perfil-individual/respostas` (ME-D5b).
//
// Alimenta o "Visualizar respostas" do modal do dashboard: devolve as
// respostas cruas da ultima tentativa do participante mais nome, status,
// data e codigo. O catalogo canonico (client) cruza enunciado e
// alternativa na UI. Acesso restrito a Super Admin via `getServerSession`
// + narrowing `kind === 'super_admin'`.
//
// Projeto paralelo (item 2.15): le so o silo externo. Este arquivo exporta
// apenas POST (Next 15); constantes e DB no internals irmao da secao
// (S366). RV-14: 1 statement por linha, 100 colunas.

import { NextResponse } from 'next/server';

import { getServerSession } from '../../../../../../server/session/serverSession';

import {
  buildExternalProfileRespostasView,
  getDemonstracoesDbClient,
  type ExternalRespostasView,
} from '../internals';

interface RespostasBody {
  participantId: unknown;
}

export async function POST(req: Request): Promise<NextResponse> {
  const session = await getServerSession();
  if (session === null) {
    return NextResponse.json({ error: 'sessao_ausente' }, { status: 401 });
  }
  if (session.kind !== 'super_admin') {
    return NextResponse.json({ error: 'acesso_negado' }, { status: 403 });
  }

  let body: RespostasBody;
  try {
    body = (await req.json()) as RespostasBody;
  } catch {
    return NextResponse.json({ error: 'payload_invalido' }, { status: 400 });
  }
  const participantId = body.participantId;
  if (typeof participantId !== 'number' || !Number.isInteger(participantId) || participantId <= 0) {
    return NextResponse.json({ error: 'payload_invalido' }, { status: 400 });
  }

  const { db } = getDemonstracoesDbClient();
  const view: ExternalRespostasView | null = await buildExternalProfileRespostasView(
    db,
    participantId,
  );
  if (view === null) {
    return NextResponse.json({ error: 'nao_encontrado' }, { status: 404 });
  }

  return NextResponse.json(view, { status: 200 });
}
