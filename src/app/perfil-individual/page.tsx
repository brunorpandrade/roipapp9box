// ROIP APP 9BOX — rota publica `/perfil-individual` (ME-D2, EMENDA
// CANONICA Opcao A).
//
// Entrada do portal externo do Perfil Individual ROIPeople. Rota publica
// (link fixo que o Super Admin compartilha). Server component thin —
// delega a interatividade ao client. Sem guard de sessao: a pessoa se
// identifica por nome e e-mail, nao por sessao de plataforma.
//
// RV-13: `PerfilIndividualEntradaPage` (default) consumido pelo runtime
// Next 15; a rota e publica por `PUBLIC_ROUTE_PREFIXES` (matrix.ts).

import type { JSX } from 'react';

import { PerfilIndividualEntradaClient } from './PerfilIndividualEntradaClient';

export default function PerfilIndividualEntradaPage(): JSX.Element {
  return <PerfilIndividualEntradaClient />;
}
