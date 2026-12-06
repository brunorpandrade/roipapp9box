// ROIP APP 9BOX — Route Handler `POST
// /api/super-admin/demonstracoes/perfil-individual/link` (ME-D5).
//
// Liga e desliga o link fixo do portal externo (toggle ativar/desativar,
// item 2.15 ponto 6). Materializa o estado no silo (`externalInstrumentState`)
// no primeiro toggle e atualiza nos seguintes. Acesso restrito a Super
// Admin via `getServerSession` + narrowing `kind === 'super_admin'`.
//
// Efeito do desligamento: o `/start` externo recusa novo inicio; quem ja
// esta respondendo com token valido nao e cortado (coerente com a sessao
// deslizante). Projeto paralelo: toca so o silo externo.
//
// Este arquivo exporta apenas POST (Next 15); constantes e DB no internals
// irmao (S366). RV-14: 1 statement por linha, 100 colunas.

import { NextResponse } from 'next/server';

import { getServerSession } from '../../../../../../server/session/serverSession';

import { DEMO_SLUG, getDemonstracoesDbClient, setExternalInstrumentAtivo } from '../internals';

interface LinkBody {
  ativo: unknown;
}

export async function POST(req: Request): Promise<NextResponse> {
  const session = await getServerSession();
  if (session === null) {
    return NextResponse.json({ error: 'sessao_ausente' }, { status: 401 });
  }
  if (session.kind !== 'super_admin') {
    return NextResponse.json({ error: 'acesso_negado' }, { status: 403 });
  }

  let body: LinkBody;
  try {
    body = (await req.json()) as LinkBody;
  } catch {
    return NextResponse.json({ error: 'payload_invalido' }, { status: 400 });
  }
  if (typeof body.ativo !== 'boolean') {
    return NextResponse.json({ error: 'payload_invalido' }, { status: 400 });
  }

  const { db } = getDemonstracoesDbClient();
  const ativo = await setExternalInstrumentAtivo(db, DEMO_SLUG, body.ativo);

  return NextResponse.json({ ativo }, { status: 200 });
}
