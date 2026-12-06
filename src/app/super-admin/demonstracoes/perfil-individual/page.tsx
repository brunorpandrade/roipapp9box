// ROIP APP 9BOX — pagina canonica
// `/super-admin/demonstracoes/perfil-individual` (ME-D5c).
//
// Dashboard do instrumento Perfil Individual externo: cards de metricas,
// listas por card, modal de 90% com o PDF e as respostas, link fixo com
// copiar e toggle ativar/desativar. Os dados vem dos endpoints REST da
// secao (overview, link, pdf, respostas), consumidos pelo client.
//
// Server component: guard canonico de Super Admin por defense-in-depth
// (getServerSession + redirect), alem do middleware. Delega a UI ao
// client. RV-14: 1 statement por linha, 100 colunas.

import { redirect } from 'next/navigation';
import type { JSX } from 'react';

import { getServerSession } from '../../../../server/session/serverSession';

import { PerfilIndividualDashboardClient } from './PerfilIndividualDashboardClient';

export default async function PerfilIndividualDashboardPage(): Promise<JSX.Element> {
  const session = await getServerSession();
  if (session === null) {
    redirect('/');
  }
  if (session.kind !== 'super_admin') {
    redirect('/');
  }

  return <PerfilIndividualDashboardClient />;
}
