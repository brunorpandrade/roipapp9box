// ROIP APP 9BOX — Client da entrada do portal externo do Perfil
// Individual (ME-D2). Formulario de identificacao: nome completo,
// e-mail e aceite do termo LGPD. Ao enviar, chama
// POST /api/demo/perfil-individual/start e mostra a confirmacao. A etapa
// de resposta ao instrumento e sua sessao sao da ME seguinte.
//
// Marca ROIPeople propria (nao reusa o PortalLayout do colaborador, que
// carrega identidade de empresa cliente). Light mode, inline styles.
// RV-14: um statement por linha, largura maxima 100 colunas.

'use client';

import { useState, type CSSProperties, type JSX } from 'react';

import { ExternalPerfilIndividualResponder } from './ExternalPerfilIndividualResponder';

const NAVY = '#1F3A5F';
const TEAL = '#14B8A6';
const BORDER = '#D1D5DB';
const SURFACE = '#FFFFFF';
const TEXT_MUTED = '#6B7280';
const TEXT_SOFT = '#9CA3AF';
const DANGER_BG = '#FEE2E2';
const DANGER_TX = '#991B1B';

const START_ENDPOINT = '/api/demo/perfil-individual/start';

type Phase = 'form' | 'loading' | 'responder';

export function PerfilIndividualEntradaClient(): JSX.Element {
  const [nome, setNome] = useState<string>('');
  const [email, setEmail] = useState<string>('');
  const [consent, setConsent] = useState<boolean>(false);
  const [phase, setPhase] = useState<Phase>('form');
  const [erro, setErro] = useState<string | null>(null);
  const [nomeConfirmado, setNomeConfirmado] = useState<string>('');
  const [externalToken, setExternalToken] = useState<string>('');

  const podeEnviar = nome.trim().length >= 2 && email.trim().length >= 3 && consent;

  async function enviar(): Promise<void> {
    setErro(null);
    setPhase('loading');
    try {
      const resp = await fetch(START_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nomeCompleto: nome,
          email,
          consentAceito: consent,
        }),
      });
      if (!resp.ok) {
        const data = (await resp.json().catch(() => ({}))) as { msg?: string };
        setErro(data.msg ?? 'Nao foi possivel registrar. Tente novamente.');
        setPhase('form');
        return;
      }
      const data = (await resp.json()) as {
        participant: { nomeCompleto: string };
        externalToken: string;
      };
      setNomeConfirmado(data.participant.nomeCompleto);
      setExternalToken(data.externalToken);
      setPhase('responder');
    } catch {
      setErro('Sem conexao. Verifique sua internet.');
      setPhase('form');
    }
  }

  function refazer(): void {
    setExternalToken('');
    setConsent(false);
    setErro(null);
    setPhase('form');
  }

  if (phase === 'responder' && externalToken.length > 0) {
    return (
      <ExternalPerfilIndividualResponder
        externalToken={externalToken}
        primeiroNome={nomeConfirmado.split(' ')[0] ?? nomeConfirmado}
        onRefazer={refazer}
      />
    );
  }

  return (
    <div style={outerStyle}>
      <div style={cardStyle}>
        <div style={logoStyle}>
          <span style={{ color: NAVY }}>ROI</span>
          <span style={{ color: TEAL }}>People</span>
        </div>
        <div style={submarcaStyle}>Perfil Individual</div>

        {erro !== null && <div style={erroStyle}>{erro}</div>}
        <div style={fieldStyle}>
          <label style={labelStyle}>Nome completo</label>
          <input
            style={inputStyle}
            type="text"
            value={nome}
            placeholder="Seu nome completo"
            disabled={phase === 'loading'}
            onChange={(e) => setNome(e.target.value)}
          />
        </div>
        <div style={fieldStyle}>
          <label style={labelStyle}>E-mail</label>
          <input
            style={inputStyle}
            type="email"
            value={email}
            placeholder="voce@exemplo.com"
            disabled={phase === 'loading'}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <label style={consentStyle}>
          <input
            type="checkbox"
            checked={consent}
            disabled={phase === 'loading'}
            onChange={(e) => setConsent(e.target.checked)}
          />
          <span style={consentTextoStyle}>
            Autorizo o tratamento dos meus dados pessoais (nome e e-mail) e das respostas deste
            instrumento para gerar e disponibilizar o meu resultado, conforme a LGPD.
          </span>
        </label>
        <button
          style={{
            ...botaoStyle,
            opacity: podeEnviar && phase !== 'loading' ? 1 : 0.5,
            cursor: podeEnviar && phase !== 'loading' ? 'pointer' : 'default',
          }}
          disabled={!podeEnviar || phase === 'loading'}
          onClick={() => {
            void enviar();
          }}
        >
          {phase === 'loading' ? 'Enviando…' : 'Iniciar o teste'}
        </button>
        <div style={rodapeStyle}>Acesso por convite · ROIPeople · Analytics Platform</div>
      </div>
    </div>
  );
}

const outerStyle: CSSProperties = {
  minHeight: '100vh',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  background: 'linear-gradient(180deg, #FFFFFF, #F1F5F9)',
  padding: 20,
};

const cardStyle: CSSProperties = {
  width: '100%',
  maxWidth: 440,
  background: SURFACE,
  border: `1px solid #E5E7EB`,
  borderRadius: 16,
  boxShadow: '0 10px 30px rgba(17,24,39,0.06)',
  padding: '26px 26px 22px',
};

const logoStyle: CSSProperties = {
  textAlign: 'center',
  fontSize: 26,
  fontWeight: 700,
  letterSpacing: '0.01em',
};

const submarcaStyle: CSSProperties = {
  textAlign: 'center',
  fontSize: 13,
  color: TEXT_MUTED,
  marginBottom: 20,
};

const fieldStyle: CSSProperties = {
  marginBottom: 14,
};

const labelStyle: CSSProperties = {
  display: 'block',
  fontSize: 11,
  color: TEXT_MUTED,
  marginBottom: 4,
};

const inputStyle: CSSProperties = {
  width: '100%',
  padding: '10px 12px',
  border: `1px solid ${BORDER}`,
  borderRadius: 10,
  fontSize: 14,
  fontFamily: 'inherit',
};

const consentStyle: CSSProperties = {
  display: 'flex',
  gap: 8,
  alignItems: 'flex-start',
  background: '#F8FAFC',
  border: `1px solid #E5E7EB`,
  borderRadius: 10,
  padding: '10px 12px',
  margin: '6px 0 16px',
};

const consentTextoStyle: CSSProperties = {
  fontSize: 11,
  color: TEXT_MUTED,
  lineHeight: 1.5,
};

const botaoStyle: CSSProperties = {
  width: '100%',
  border: `1px solid ${NAVY}`,
  background: NAVY,
  color: '#FFFFFF',
  fontWeight: 600,
  fontSize: 14,
  padding: '11px 16px',
  borderRadius: 10,
  fontFamily: 'inherit',
};

const rodapeStyle: CSSProperties = {
  textAlign: 'center',
  color: TEXT_SOFT,
  fontSize: 10,
  marginTop: 14,
};

const erroStyle: CSSProperties = {
  background: DANGER_BG,
  color: DANGER_TX,
  fontSize: 12,
  padding: '9px 12px',
  borderRadius: 8,
  marginBottom: 14,
};
