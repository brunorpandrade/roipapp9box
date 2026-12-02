// ROIP APP 9BOX — pagina canonica `/super-admin/demonstracoes` (ME-D1).
//
// Secao Demonstracoes do painel do Super Admin: catalogo dos
// instrumentos que podem ser aplicados a pessoas externas (fora das
// empresas clientes). Hoje apenas o Perfil Individual ROIPeople. As MEs
// seguintes acrescentam, por instrumento, o portal externo, o fluxo de
// resposta, o PDF e a dashboard de resultados.
//
// EMENDA CANONICA (Opcao A): rota, item de menu e mensagem AccessDenied
// desta secao sao acrescimos a §2.7 (menu) e a §9/§10 (DOC 02),
// consolidaveis no Bloco 3. Ver docblock do registry.
//
// Server component: guard canonico de Super Admin por defense-in-depth
// (getServerSession + redirect), alem do bloqueio do middleware via
// matriz. Delega a UI a `DemonstracoesClient`.
//
// RV-13 — rota consumida pelo item "Demonstracoes" de
// `MENU_SUPER_ADMIN_GLOBAL`; o Client consome `listExternalInstruments`.
// RV-14 — um statement por linha, largura maxima 100 colunas.

import { redirect } from 'next/navigation';
import type { JSX } from 'react';

import { getServerSession } from '../../../server/session/serverSession';
import { listExternalInstruments } from '../../../lib/demonstracoes/externalInstrumentsRegistry';

import { DemonstracoesClient } from './DemonstracoesClient';

export default async function DemonstracoesPage(): Promise<JSX.Element> {
  const session = await getServerSession();
  if (session === null) {
    redirect('/');
  }
  if (session.kind !== 'super_admin') {
    redirect('/');
  }

  return <DemonstracoesClient instrumentos={listExternalInstruments()} />;
}
