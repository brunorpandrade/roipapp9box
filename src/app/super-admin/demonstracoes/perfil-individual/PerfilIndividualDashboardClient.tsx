// ROIP APP 9BOX — Client do dashboard do Perfil Individual externo
// (ME-D5c). Consome os endpoints REST da secao (overview, link, pdf,
// respostas) e monta: cards de metricas clicaveis, a lista do card
// selecionado, o card do link (copiar + toggle) e o modal de 90% com o
// PDF em scroll e as respostas. Projeto paralelo: fala so com os
// endpoints do silo; reusa apenas o catalogo canonico (client) para
// cruzar enunciado e alternativa em "Visualizar respostas".
//
// Estilo alinhado as telas globais do Super Admin (inline styles, tokens
// locais, sem dark mode). O estado ativo/inativo usa os selos locais (nao
// o semaforo de desempenho). RV-14: 1 statement por linha, 100 colunas.

'use client';

import { useCallback, useEffect, useState, type CSSProperties, type JSX } from 'react';

import {
  LETRAS_ALTERNATIVAS,
  LIKERT_LEGENDAS,
  PERFIL_INDIVIDUAL_CATALOG,
} from '../../../../lib/instruments/perfilIndividualCatalog';

const NAVY = '#1F3A5F';
const TEAL = '#14B8A6';
const BORDER = '#E5E7EB';
const BG_SOFT = '#F9FAFB';
const SURFACE = '#FFFFFF';
const TEXT_MUTED = '#6B7280';
const TEXT_SOFT = '#9CA3AF';

const OVERVIEW_URL = '/api/super-admin/demonstracoes/perfil-individual/overview';
const LINK_URL = '/api/super-admin/demonstracoes/perfil-individual/link';
const PDF_URL = '/api/super-admin/demonstracoes/perfil-individual/pdf';
const RESPOSTAS_URL = '/api/super-admin/demonstracoes/perfil-individual/respostas';

type CardKey = 'participantes' | 'analisados' | 'inconsistentes' | 'consistentes';

interface Metricas {
  readonly participantesTotais: number;
  readonly perfisAnalisados: number;
  readonly perfisInconsistentes: number;
  readonly taxaConsistencia: number | null;
}

interface ParticipanteItem {
  readonly participantId: number;
  readonly nome: string;
  readonly email: string;
  readonly data: string;
}

interface AnalisadoItem {
  readonly participantId: number;
  readonly assessmentId: number;
  readonly nome: string;
  readonly email: string;
  readonly data: string;
  readonly codigo: string;
  readonly status: 'enviado' | 'inconsistente';
  readonly tempo: string;
}

interface Overview {
  readonly metricas: Metricas;
  readonly participantes: readonly ParticipanteItem[];
  readonly analisados: readonly AnalisadoItem[];
  readonly link: { readonly ativo: boolean; readonly path: string };
}

interface RespostasView {
  readonly nome: string;
  readonly status: string;
  readonly data: string;
  readonly codigo: string;
  readonly respostas: Record<string, string | number>;
}

interface LinhaLista {
  readonly participantId: number;
  readonly nome: string;
  readonly email: string;
  readonly data: string;
  readonly codigo: string;
  readonly tempo: string;
}

interface ModalAlvo {
  readonly participantId: number;
  readonly nome: string;
}

export function PerfilIndividualDashboardClient(): JSX.Element {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [carregando, setCarregando] = useState<boolean>(true);
  const [erro, setErro] = useState<string | null>(null);
  const [cardAtivo, setCardAtivo] = useState<CardKey | null>(null);
  const [origin, setOrigin] = useState<string>('');
  const [copiado, setCopiado] = useState<boolean>(false);
  const [linkBusy, setLinkBusy] = useState<boolean>(false);
  const [modal, setModal] = useState<ModalAlvo | null>(null);

  const carregarOverview = useCallback(async (): Promise<void> => {
    setCarregando(true);
    setErro(null);
    try {
      const res = await fetch(OVERVIEW_URL, { method: 'GET', credentials: 'same-origin' });
      if (!res.ok) {
        throw new Error(`overview ${res.status}`);
      }
      const data = (await res.json()) as Overview;
      setOverview(data);
    } catch {
      setErro('Não foi possível carregar o painel. Tente recarregar a página.');
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    setOrigin(window.location.origin);
    void carregarOverview();
  }, [carregarOverview]);

  const linkCompleto = overview ? `${origin}${overview.link.path}` : '';

  const copiarLink = useCallback(async (): Promise<void> => {
    if (linkCompleto.length === 0) return;
    try {
      await navigator.clipboard.writeText(linkCompleto);
      setCopiado(true);
      window.setTimeout(() => setCopiado(false), 2000);
    } catch {
      setCopiado(false);
    }
  }, [linkCompleto]);

  const alternarLink = useCallback(async (): Promise<void> => {
    if (overview === null || linkBusy) return;
    setLinkBusy(true);
    try {
      const res = await fetch(LINK_URL, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ativo: !overview.link.ativo }),
      });
      if (!res.ok) {
        throw new Error(`link ${res.status}`);
      }
      const data = (await res.json()) as { ativo: boolean };
      setOverview((prev) =>
        prev === null ? prev : { ...prev, link: { ...prev.link, ativo: data.ativo } },
      );
    } catch {
      setErro('Não foi possível alterar o estado do link.');
    } finally {
      setLinkBusy(false);
    }
  }, [overview, linkBusy]);

  if (carregando) {
    return (
      <div style={containerStyle}>
        <p style={subtitleStyle}>Carregando o painel…</p>
      </div>
    );
  }
  if (erro !== null || overview === null) {
    return (
      <div style={containerStyle}>
        <p style={subtitleStyle}>{erro ?? 'Painel indisponível.'}</p>
      </div>
    );
  }

  const linha = montarLinhas(overview, cardAtivo);

  return (
    <div style={containerStyle}>
      <header style={headerStyle}>
        <a href="/super-admin/demonstracoes" style={voltarStyle}>
          ← Demonstrações
        </a>
        <h1 style={titleStyle}>Perfil Individual ROIPeople</h1>
        <p style={subtitleStyle}>
          Acompanhe os participantes externos e os perfis gerados. Os dados ficam isolados dos dados
          das empresas clientes.
        </p>
      </header>

      <section style={linkCardStyle}>
        <div style={linkInfoStyle}>
          <div style={linkLabelStyle}>Link do portal</div>
          <div style={linkUrlStyle}>{linkCompleto}</div>
        </div>
        <div style={linkAcoesStyle}>
          <span style={overview.link.ativo ? seloAtivoStyle : seloInativoStyle}>
            {overview.link.ativo ? 'Ativo' : 'Desativado'}
          </span>
          <button type="button" style={btnSecundarioStyle} onClick={() => void copiarLink()}>
            {copiado ? 'Copiado!' : 'Copiar link'}
          </button>
          <button
            type="button"
            style={btnSecundarioStyle}
            disabled={linkBusy}
            onClick={() => void alternarLink()}
          >
            {overview.link.ativo ? 'Desativar' : 'Ativar'}
          </button>
        </div>
      </section>

      <section style={cardsGridStyle}>
        <CardMetrica
          titulo="Participantes totais"
          valor={String(overview.metricas.participantesTotais)}
          ativo={cardAtivo === 'participantes'}
          onClick={() => setCardAtivo(cardAtivo === 'participantes' ? null : 'participantes')}
        />
        <CardMetrica
          titulo="Perfis analisados"
          valor={String(overview.metricas.perfisAnalisados)}
          ativo={cardAtivo === 'analisados'}
          onClick={() => setCardAtivo(cardAtivo === 'analisados' ? null : 'analisados')}
        />
        <CardMetrica
          titulo="Perfis inconsistentes"
          valor={String(overview.metricas.perfisInconsistentes)}
          ativo={cardAtivo === 'inconsistentes'}
          onClick={() => setCardAtivo(cardAtivo === 'inconsistentes' ? null : 'inconsistentes')}
        />
        <CardMetrica
          titulo="Taxa de consistência"
          valor={
            overview.metricas.taxaConsistencia === null
              ? '—'
              : `${overview.metricas.taxaConsistencia}%`
          }
          ativo={cardAtivo === 'consistentes'}
          onClick={() => setCardAtivo(cardAtivo === 'consistentes' ? null : 'consistentes')}
        />
      </section>

      {cardAtivo !== null ? (
        <ListaResultados
          linhas={linha}
          onAbrir={(id, nome) => setModal({ participantId: id, nome })}
        />
      ) : (
        <p style={dicaStyle}>Clique num card para ver a lista correspondente.</p>
      )}

      {modal !== null ? <ModalPerfil alvo={modal} onFechar={() => setModal(null)} /> : null}
    </div>
  );
}

function montarLinhas(overview: Overview, card: CardKey | null): LinhaLista[] {
  if (card === 'participantes') {
    return overview.participantes.map((p) => ({
      participantId: p.participantId,
      nome: p.nome,
      email: p.email,
      data: p.data,
      codigo: '—',
      tempo: '—',
    }));
  }
  if (card === null) {
    return [];
  }
  const filtrados = overview.analisados.filter((a) => {
    if (card === 'inconsistentes') return a.status === 'inconsistente';
    if (card === 'consistentes') return a.status === 'enviado';
    return true;
  });
  return filtrados.map((a) => ({
    participantId: a.participantId,
    nome: a.nome,
    email: a.email,
    data: a.data,
    codigo: a.codigo,
    tempo: a.tempo,
  }));
}

function CardMetrica(props: {
  readonly titulo: string;
  readonly valor: string;
  readonly ativo: boolean;
  readonly onClick: () => void;
}): JSX.Element {
  const [hover, setHover] = useState<boolean>(false);
  const style: CSSProperties = {
    ...cardMetricaStyle,
    borderColor: props.ativo ? TEAL : hover ? TEAL : BORDER,
    boxShadow: hover || props.ativo ? '0 4px 12px rgba(17,24,39,0.06)' : 'none',
  };
  return (
    <button
      type="button"
      style={style}
      onClick={props.onClick}
      onMouseOver={() => setHover(true)}
      onMouseOut={() => setHover(false)}
    >
      <span style={cardMetricaTituloStyle}>{props.titulo}</span>
      <span style={cardMetricaValorStyle}>{props.valor}</span>
    </button>
  );
}

function ListaResultados(props: {
  readonly linhas: readonly LinhaLista[];
  readonly onAbrir: (participantId: number, nome: string) => void;
}): JSX.Element {
  if (props.linhas.length === 0) {
    return <p style={dicaStyle}>Nenhum registro nesta lista ainda.</p>;
  }
  return (
    <div style={listaWrapStyle}>
      <div style={listaHeaderStyle}>
        <span>Nome</span>
        <span>E-mail</span>
        <span>Data</span>
        <span>Código</span>
        <span>Tempo</span>
      </div>
      {props.linhas.map((l) => (
        <div key={`${l.participantId}-${l.codigo}`} style={listaLinhaStyle}>
          <button
            type="button"
            style={listaNomeStyle}
            onClick={() => props.onAbrir(l.participantId, l.nome)}
          >
            {l.nome}
          </button>
          <span style={listaEmailStyle}>{l.email}</span>
          <span style={listaDataStyle}>{l.data}</span>
          <span style={listaCodigoStyle}>{l.codigo}</span>
          <span style={listaTempoStyle}>{l.tempo}</span>
        </div>
      ))}
    </div>
  );
}

function ModalPerfil(props: {
  readonly alvo: ModalAlvo;
  readonly onFechar: () => void;
}): JSX.Element {
  const { alvo } = props;
  const [modo, setModo] = useState<'pdf' | 'respostas'>('pdf');
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [pdfEstado, setPdfEstado] = useState<'carregando' | 'ok' | 'indisponivel' | 'erro'>(
    'carregando',
  );
  const [respostas, setRespostas] = useState<RespostasView | null>(null);
  const [respEstado, setRespEstado] = useState<'ocioso' | 'carregando' | 'ok' | 'erro'>('ocioso');

  const carregarPdf = useCallback(async (): Promise<void> => {
    setPdfEstado('carregando');
    try {
      const res = await fetch(PDF_URL, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ participantId: alvo.participantId }),
      });
      if (res.status === 404 || res.status === 503) {
        setPdfEstado('indisponivel');
        return;
      }
      if (!res.ok) {
        throw new Error(`pdf ${res.status}`);
      }
      const blob = await res.blob();
      setPdfUrl(URL.createObjectURL(blob));
      setPdfEstado('ok');
    } catch {
      setPdfEstado('erro');
    }
  }, [alvo.participantId]);

  useEffect(() => {
    void carregarPdf();
    return () => {
      setPdfUrl((prev) => {
        if (prev !== null) URL.revokeObjectURL(prev);
        return null;
      });
    };
  }, [carregarPdf]);

  const baixarPdf = useCallback((): void => {
    if (pdfUrl === null) return;
    const a = document.createElement('a');
    a.href = pdfUrl;
    a.download = `perfil-individual-roipeople-${alvo.participantId}.pdf`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }, [pdfUrl, alvo.participantId]);

  const verRespostas = useCallback(async (): Promise<void> => {
    setModo('respostas');
    if (respostas !== null) return;
    setRespEstado('carregando');
    try {
      const res = await fetch(RESPOSTAS_URL, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ participantId: alvo.participantId }),
      });
      if (!res.ok) {
        throw new Error(`respostas ${res.status}`);
      }
      const data = (await res.json()) as RespostasView;
      setRespostas(data);
      setRespEstado('ok');
    } catch {
      setRespEstado('erro');
    }
  }, [alvo.participantId, respostas]);

  return (
    <div style={overlayStyle} onClick={props.onFechar}>
      <div style={modalStyle} onClick={(e) => e.stopPropagation()}>
        <header style={modalHeaderStyle}>
          <div style={modalTituloStyle}>{alvo.nome}</div>
          <div style={modalBotoesStyle}>
            {modo === 'pdf' ? (
              <button
                type="button"
                style={btnPrimarioStyle}
                disabled={pdfEstado !== 'ok'}
                onClick={baixarPdf}
              >
                Baixar PDF
              </button>
            ) : null}
            <button
              type="button"
              style={btnSecundarioClaroStyle}
              onClick={() => (modo === 'pdf' ? void verRespostas() : setModo('pdf'))}
            >
              {modo === 'pdf' ? 'Visualizar respostas' : 'Ver perfil individual'}
            </button>
            <button type="button" style={btnFecharStyle} onClick={props.onFechar}>
              ✕
            </button>
          </div>
        </header>
        <div style={modalCorpoStyle}>
          {modo === 'pdf' ? (
            <CorpoPdf estado={pdfEstado} url={pdfUrl} />
          ) : (
            <CorpoRespostas estado={respEstado} view={respostas} />
          )}
        </div>
      </div>
    </div>
  );
}

function CorpoPdf(props: {
  readonly estado: 'carregando' | 'ok' | 'indisponivel' | 'erro';
  readonly url: string | null;
}): JSX.Element {
  if (props.estado === 'carregando') {
    return <p style={modalMsgStyle}>Gerando o PDF…</p>;
  }
  if (props.estado === 'indisponivel') {
    return (
      <p style={modalMsgStyle}>
        PDF indisponível para este participante. Use “Visualizar respostas”.
      </p>
    );
  }
  if (props.estado === 'erro' || props.url === null) {
    return <p style={modalMsgStyle}>Não foi possível gerar o PDF.</p>;
  }
  return <iframe title="Perfil Individual" src={props.url} style={pdfFrameStyle} />;
}

function CorpoRespostas(props: {
  readonly estado: 'ocioso' | 'carregando' | 'ok' | 'erro';
  readonly view: RespostasView | null;
}): JSX.Element {
  if (props.estado === 'carregando') {
    return <p style={modalMsgStyle}>Carregando respostas…</p>;
  }
  if (props.estado === 'erro' || props.view === null) {
    return <p style={modalMsgStyle}>Não foi possível carregar as respostas.</p>;
  }
  const { respostas } = props.view;
  return (
    <div style={respWrapStyle}>
      {PERFIL_INDIVIDUAL_CATALOG.map((item) => {
        const bruto = respostas[item.id];
        return (
          <div key={item.id} style={respLinhaStyle}>
            <div style={respEnunciadoStyle}>
              {item.numero}. {item.enunciado}
            </div>
            <div style={respValorStyle}>{formatarResposta(item.tipo, item.opcoes, bruto)}</div>
          </div>
        );
      })}
    </div>
  );
}

function formatarResposta(
  tipo: 'likert' | 'ef' | 'cenario',
  opcoes: readonly string[] | undefined,
  bruto: string | number | undefined,
): string {
  if (bruto === undefined || bruto === null) {
    return 'Sem resposta';
  }
  if (tipo === 'likert') {
    const n = Number(bruto);
    const legenda = LIKERT_LEGENDAS[n - 1];
    return legenda === undefined ? String(bruto) : `${n} — ${legenda}`;
  }
  const idx = LETRAS_ALTERNATIVAS.indexOf(String(bruto));
  if (idx >= 0 && opcoes !== undefined && opcoes[idx] !== undefined) {
    return `${String(bruto)} — ${opcoes[idx]}`;
  }
  return String(bruto);
}

const containerStyle: CSSProperties = {
  padding: 32,
  maxWidth: 1120,
  margin: '0 auto',
  background: BG_SOFT,
  minHeight: '100%',
};

const headerStyle: CSSProperties = { marginBottom: 20 };

const voltarStyle: CSSProperties = {
  fontSize: 12,
  color: TEXT_MUTED,
  textDecoration: 'none',
  display: 'inline-block',
  marginBottom: 10,
};

const titleStyle: CSSProperties = { margin: 0, fontSize: 22, fontWeight: 700, color: NAVY };

const subtitleStyle: CSSProperties = {
  margin: '6px 0 0',
  fontSize: 13,
  color: TEXT_MUTED,
  maxWidth: 720,
  lineHeight: 1.5,
};

const linkCardStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 16,
  background: SURFACE,
  border: `1px solid ${BORDER}`,
  borderRadius: 12,
  padding: '14px 18px',
  marginBottom: 18,
  flexWrap: 'wrap',
};

const linkInfoStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 2,
  minWidth: 260,
};
const linkLabelStyle: CSSProperties = {
  fontSize: 10,
  fontWeight: 700,
  textTransform: 'uppercase',
  letterSpacing: '0.06em',
  color: TEXT_SOFT,
};
const linkUrlStyle: CSSProperties = { fontSize: 13, color: NAVY, wordBreak: 'break-all' };
const linkAcoesStyle: CSSProperties = { display: 'flex', alignItems: 'center', gap: 8 };

const cardsGridStyle: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
  gap: 14,
  marginBottom: 18,
};

const cardMetricaStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'flex-start',
  gap: 6,
  background: SURFACE,
  border: `1px solid ${BORDER}`,
  borderRadius: 12,
  padding: '16px 18px',
  cursor: 'pointer',
  transition: 'border-color 0.15s, box-shadow 0.15s',
  textAlign: 'left',
};
const cardMetricaTituloStyle: CSSProperties = {
  fontSize: 11,
  fontWeight: 700,
  textTransform: 'uppercase',
  letterSpacing: '0.05em',
  color: TEXT_MUTED,
};
const cardMetricaValorStyle: CSSProperties = { fontSize: 28, fontWeight: 700, color: NAVY };

const dicaStyle: CSSProperties = { fontSize: 12, color: TEXT_SOFT, marginTop: 4 };

const listaWrapStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  background: SURFACE,
  border: `1px solid ${BORDER}`,
  borderRadius: 12,
  overflow: 'hidden',
};
const listaGridColunas = '1.3fr 1.5fr 0.8fr 1.1fr 0.8fr';
const listaLinhaStyle: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: listaGridColunas,
  gap: 12,
  alignItems: 'center',
  padding: '10px 16px',
  borderTop: `1px solid ${BG_SOFT}`,
  fontSize: 13,
};
const listaHeaderStyle: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: listaGridColunas,
  gap: 12,
  padding: '10px 16px',
  fontSize: 10,
  fontWeight: 700,
  textTransform: 'uppercase',
  letterSpacing: '0.05em',
  color: TEXT_SOFT,
  background: BG_SOFT,
};
const listaTempoStyle: CSSProperties = { color: TEXT_MUTED };
const listaNomeStyle: CSSProperties = {
  background: 'none',
  border: 'none',
  padding: 0,
  textAlign: 'left',
  color: TEAL,
  fontWeight: 600,
  fontSize: 13,
  cursor: 'pointer',
};
const listaEmailStyle: CSSProperties = { color: TEXT_MUTED };
const listaDataStyle: CSSProperties = { color: TEXT_MUTED };
const listaCodigoStyle: CSSProperties = { color: TEXT_SOFT, fontFamily: 'monospace', fontSize: 12 };

const seloBaseStyle: CSSProperties = {
  flexShrink: 0,
  fontSize: 10,
  fontWeight: 600,
  padding: '3px 9px',
  borderRadius: 10,
};
const seloAtivoStyle: CSSProperties = { ...seloBaseStyle, background: '#EAF3DE', color: '#27500A' };
const seloInativoStyle: CSSProperties = {
  ...seloBaseStyle,
  background: '#F3F4F6',
  color: TEXT_SOFT,
};

const btnSecundarioStyle: CSSProperties = {
  fontSize: 12,
  fontWeight: 600,
  padding: '6px 12px',
  borderRadius: 8,
  border: `1px solid ${BORDER}`,
  background: SURFACE,
  color: NAVY,
  cursor: 'pointer',
};

const overlayStyle: CSSProperties = {
  position: 'fixed',
  inset: 0,
  background: 'rgba(0,0,0,0.5)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  zIndex: 50,
  padding: 16,
};
const modalStyle: CSSProperties = {
  width: '90%',
  height: '90vh',
  background: SURFACE,
  borderRadius: 14,
  boxShadow: '0 20px 60px rgba(0,0,0,0.2)',
  display: 'flex',
  flexDirection: 'column',
  overflow: 'hidden',
};
const modalHeaderStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 12,
  background: NAVY,
  padding: '12px 18px',
};
const modalTituloStyle: CSSProperties = { color: SURFACE, fontSize: 14, fontWeight: 700 };
const modalBotoesStyle: CSSProperties = { display: 'flex', alignItems: 'center', gap: 8 };
const btnPrimarioStyle: CSSProperties = {
  fontSize: 12,
  fontWeight: 600,
  padding: '6px 14px',
  borderRadius: 8,
  border: 'none',
  background: TEAL,
  color: SURFACE,
  cursor: 'pointer',
};
const btnSecundarioClaroStyle: CSSProperties = {
  fontSize: 12,
  fontWeight: 600,
  padding: '6px 14px',
  borderRadius: 8,
  border: '1px solid rgba(255,255,255,0.3)',
  background: 'rgba(255,255,255,0.1)',
  color: SURFACE,
  cursor: 'pointer',
};
const btnFecharStyle: CSSProperties = {
  width: 28,
  height: 28,
  borderRadius: 8,
  border: '1px solid rgba(255,255,255,0.3)',
  background: 'rgba(255,255,255,0.1)',
  color: SURFACE,
  cursor: 'pointer',
};
const modalCorpoStyle: CSSProperties = { flex: 1, overflow: 'auto', background: BG_SOFT };
const modalMsgStyle: CSSProperties = { padding: 32, fontSize: 13, color: TEXT_MUTED };
const pdfFrameStyle: CSSProperties = { width: '100%', height: '100%', border: 'none' };

const respWrapStyle: CSSProperties = { display: 'flex', flexDirection: 'column', padding: '8px 0' };
const respLinhaStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 3,
  padding: '10px 20px',
  borderTop: `1px solid ${BORDER}`,
};
const respEnunciadoStyle: CSSProperties = { fontSize: 13, color: NAVY, lineHeight: 1.4 };
const respValorStyle: CSSProperties = { fontSize: 13, color: TEAL, fontWeight: 600 };
