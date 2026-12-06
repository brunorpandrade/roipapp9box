// ROIP APP 9BOX — Client da secao Demonstracoes (ME-D1).
//
// Lista o catalogo de instrumentos de Demonstracoes em cards. Nesta ME
// os cards sao informativos: a dashboard por instrumento (link do
// portal, contagens, listas de resultados) nasce nas MEs seguintes,
// quando o silo de dados existir. O selo "Em preparacao" sinaliza
// instrumento ainda sem portal (disponivel=false).
//
// Estilo alinhado ao padrao das telas globais do Super Admin
// (InstrumentosSuperAdminClient): inline styles, tokens de cor locais,
// sem dark mode (RV das telas canonicas).
//
// RV-13 — renderizado por `page.tsx` desta rota; consome a prop
// `instrumentos` (origem: `listExternalInstruments`).
// RV-14 — um statement por linha, largura maxima 100 colunas.

'use client';

import { useState, type CSSProperties, type JSX } from 'react';

import type { ExternalInstrument } from '../../../lib/demonstracoes/externalInstrumentsRegistry';

const NAVY = '#1F3A5F';
const TEAL = '#14B8A6';
const BORDER = '#E5E7EB';
const BG_SOFT = '#F9FAFB';
const SURFACE = '#FFFFFF';
const TEXT_MUTED = '#6B7280';
const TEXT_SOFT = '#9CA3AF';

interface DemonstracoesClientProps {
  readonly instrumentos: readonly ExternalInstrument[];
}

export function DemonstracoesClient(props: DemonstracoesClientProps): JSX.Element {
  return (
    <div style={containerStyle}>
      <header style={headerStyle}>
        <h1 style={titleStyle}>Demonstracoes</h1>
        <p style={subtitleStyle}>
          Instrumentos que voce pode aplicar a pessoas externas as empresas clientes. Cada
          instrumento tera seu proprio portal de acesso e a lista dos testes realizados. Os dados
          dos participantes externos ficam isolados dos dados das empresas clientes.
        </p>
      </header>

      <div style={listGridStyle}>
        {props.instrumentos.map((instrumento) => (
          <InstrumentoCard key={instrumento.slug} instrumento={instrumento} />
        ))}
      </div>
    </div>
  );
}

function InstrumentoCard(props: { readonly instrumento: ExternalInstrument }): JSX.Element {
  const { instrumento } = props;
  const [hover, setHover] = useState<boolean>(false);
  const cardStyle: CSSProperties = {
    ...listCardStyle,
    borderColor: hover ? TEAL : BORDER,
    boxShadow: hover ? '0 4px 12px rgba(17,24,39,0.06)' : 'none',
    cursor: instrumento.disponivel ? 'pointer' : 'default',
    textDecoration: 'none',
  };
  const conteudo = (
    <>
      <div style={cardTextStyle}>
        <div style={cardTituloStyle}>{instrumento.nome}</div>
        <div style={cardSubtituloStyle}>{instrumento.subtitulo}</div>
      </div>
      <span style={instrumento.disponivel ? seloAtivoStyle : seloPreparacaoStyle}>
        {instrumento.disponivel ? 'Ativo' : 'Em preparacao'}
      </span>
    </>
  );
  if (!instrumento.disponivel) {
    return <div style={cardStyle}>{conteudo}</div>;
  }
  return (
    <a
      href={`/super-admin/demonstracoes/${instrumento.slug}`}
      style={cardStyle}
      onMouseOver={() => setHover(true)}
      onMouseOut={() => setHover(false)}
    >
      {conteudo}
    </a>
  );
}

const containerStyle: CSSProperties = {
  padding: 32,
  maxWidth: 1120,
  margin: '0 auto',
  background: BG_SOFT,
  minHeight: '100%',
};

const headerStyle: CSSProperties = {
  marginBottom: 20,
};

const titleStyle: CSSProperties = {
  margin: 0,
  fontSize: 22,
  fontWeight: 700,
  color: NAVY,
};

const subtitleStyle: CSSProperties = {
  margin: '6px 0 0',
  fontSize: 13,
  color: TEXT_MUTED,
  maxWidth: 720,
  lineHeight: 1.5,
};

const listGridStyle: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))',
  gap: 14,
};

const listCardStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'flex-start',
  justifyContent: 'space-between',
  gap: 12,
  background: SURFACE,
  border: `1px solid ${BORDER}`,
  borderRadius: 12,
  padding: '16px 18px',
  transition: 'border-color 0.15s, box-shadow 0.15s',
};

const cardTextStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 4,
};

const cardTituloStyle: CSSProperties = {
  fontSize: 15,
  fontWeight: 600,
  color: NAVY,
};

const cardSubtituloStyle: CSSProperties = {
  fontSize: 12,
  color: TEXT_MUTED,
  lineHeight: 1.4,
};

const seloAtivoStyle: CSSProperties = {
  flexShrink: 0,
  fontSize: 10,
  fontWeight: 600,
  padding: '3px 9px',
  borderRadius: 10,
  background: '#EAF3DE',
  color: '#27500A',
};

const seloPreparacaoStyle: CSSProperties = {
  flexShrink: 0,
  fontSize: 10,
  fontWeight: 600,
  padding: '3px 9px',
  borderRadius: 10,
  background: '#F3F4F6',
  color: TEXT_SOFT,
};
