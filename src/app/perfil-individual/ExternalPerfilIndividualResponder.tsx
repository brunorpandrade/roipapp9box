// ROIP APP 9BOX — casca de resposta do portal EXTERNO do Perfil
// Individual (ME-D3b, EMENDA CANONICA Opcao A).
//
// Projeto paralelo ao `PerfilIndividualFormShell` (portal interno). NAO
// reusa nem toca aquele componente: por decisao de projeto, o portal
// externo e separado da plataforma. Reusa apenas o catalogo canonico do
// instrumento (`perfilIndividualCatalog`, lib compartilhada sem
// comportamento de canal) para manter os mesmos 80 itens, as mesmas
// legendas e a mesma divisao em blocos. A matematica do resultado vive
// no servidor (motor externo, ME-D3a); aqui so fluem as respostas.
//
// Diferencas materiais ante o shell interno:
// - Sessao por `externalToken` (claim participantId) passado em estado,
//   sem reuso de cookie ou storage de plataforma e sem a sessao interna.
// - Endpoints do silo: `/api/demo/perfil-individual/{form-state,
//   save-block,submit}`.
// - Layout de pagina (cartao central ROIPeople), nao modal.
// - Ramificacao de resultado in-loco: inconsistente (baixa
//   confiabilidade) mostra orientacao + refazer; consistente mostra o
//   estado pronto (o PDF completo e o download chegam na ME-D4).
//
// Fluxo: (a) form-state cria/retoma a tentativa; (b) bloco a bloco com
// save-block (merge canonico + volta unica front-only); (c) bloco 10
// envia (save-block + submit) e ramifica pelo motivo.
//
// RV-13: consumido por `PerfilIndividualEntradaClient`.
// RV-14: um statement por linha, largura maxima 100 colunas.

'use client';

import { useCallback, useEffect, useRef, useState, type CSSProperties, type JSX } from 'react';

import {
  itensDoBlocoUx,
  LETRAS_ALTERNATIVAS,
  LIKERT_LEGENDAS,
  PERFIL_INDIVIDUAL_ITENS_POR_BLOCO,
  PERFIL_INDIVIDUAL_TOTAL_BLOCOS,
  PERFIL_INDIVIDUAL_TOTAL_ITENS,
  type PerfilIndividualItem,
} from '../../lib/instruments/perfilIndividualCatalog';
import { COLORS } from '../../lib/design-tokens/colors';

const NAVY = '#1F3A5F';
const TEAL = '#14B8A6';
const TEAL_SEL_BG = '#CCFBF1';
const TEAL_TX = '#0F766E';
const BORDER = '#E5E7EB';
const TEXT_1 = '#111827';
const TEXT_2 = '#374151';
const TEXT_3 = '#6B7280';
const SURFACE = '#FFFFFF';
const WARN = COLORS.semantic.warning;

const FORM_STATE_ENDPOINT = '/api/demo/perfil-individual/form-state';
const SAVE_BLOCK_ENDPOINT = '/api/demo/perfil-individual/save-block';
const SUBMIT_ENDPOINT = '/api/demo/perfil-individual/submit';
const PDF_ENDPOINT = '/api/demo/perfil-individual/pdf';

const MSG_PDF_PROCESSANDO = 'O relatório ainda está sendo gerado. Tente de novo em instantes.';
const MSG_PDF_ERRO = 'Falha ao gerar o PDF. Verifique sua conexão e tente novamente.';

const MSG_CARREGANDO = 'Carregando seu teste…';
const MSG_ERRO_CARREGAR = 'Não foi possível abrir o teste. Tente novamente pelo link.';
const MSG_ERRO_SALVAR = 'Falha ao salvar o bloco. Verifique sua conexão.';
const MSG_ERRO_ENVIAR = 'Falha ao enviar. Verifique sua conexão e tente novamente.';
const MSG_BLOCO_INCOMPLETO = 'Responda os 8 itens do bloco antes de avançar.';
const INSTRUCAO =
  'Responda com base em como você realmente se comporta no trabalho, não como gostaria de' +
  ' ser. Não há respostas certas ou erradas. Use a escala de 1 (Nunca) a 5 (Sempre) para as' +
  ' afirmações de frequência. Quando houver alternativas, escolha a que melhor descreve você.';

interface ExternalResponderProps {
  readonly externalToken: string;
  readonly primeiroNome: string;
  readonly onRefazer: () => void;
}

interface FormData {
  readonly assessmentId: number;
  readonly blocosCompletos: readonly number[];
  readonly respostas: Readonly<Record<string, string | number>>;
}

type Fase =
  | { readonly kind: 'carregando' }
  | { readonly kind: 'erro'; readonly msg: string }
  | { readonly kind: 'respondendo'; readonly data: FormData }
  | { readonly kind: 'enviando'; readonly data: FormData }
  | { readonly kind: 'consistente' }
  | { readonly kind: 'inconsistente' };

export function ExternalPerfilIndividualResponder(props: ExternalResponderProps): JSX.Element {
  const { externalToken, primeiroNome, onRefazer } = props;
  const [fase, setFase] = useState<Fase>({ kind: 'carregando' });
  const [respostas, setRespostas] = useState<Record<string, string | number>>({});
  const [blocoUx, setBlocoUx] = useState<number>(1);
  const [voltouUmaVez, setVoltouUmaVez] = useState<boolean>(false);
  const [erroTransiente, setErroTransiente] = useState<string | null>(null);
  const [baixando, setBaixando] = useState<boolean>(false);
  const [erroDownload, setErroDownload] = useState<string | null>(null);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [pdfEstado, setPdfEstado] = useState<
    'ocioso' | 'carregando' | 'ok' | 'processando' | 'erro'
  >('ocioso');
  const bodyRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (bodyRef.current !== null) {
      bodyRef.current.scrollTop = 0;
    }
  }, [blocoUx]);

  // -------- 1) form-state inicial --------

  useEffect(() => {
    let cancelado = false;
    async function iniciar(): Promise<void> {
      try {
        const res = await fetch(FORM_STATE_ENDPOINT, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ externalToken }),
        });
        if (cancelado) return;
        if (res.status !== 200) {
          setFase({ kind: 'erro', msg: MSG_ERRO_CARREGAR });
          return;
        }
        const body = (await res.json()) as {
          assessmentId?: unknown;
          blocoAtual?: unknown;
          blocosCompletos?: unknown;
          respostas?: unknown;
        };
        if (
          typeof body.assessmentId !== 'number' ||
          typeof body.blocoAtual !== 'number' ||
          !Array.isArray(body.blocosCompletos) ||
          typeof body.respostas !== 'object' ||
          body.respostas === null
        ) {
          setFase({ kind: 'erro', msg: MSG_ERRO_CARREGAR });
          return;
        }
        const blocosCompletos = body.blocosCompletos.filter(
          (v): v is number => typeof v === 'number' && Number.isInteger(v),
        );
        const respostasIniciais: Record<string, string | number> = {};
        for (const [k, v] of Object.entries(body.respostas as Record<string, unknown>)) {
          if (typeof v === 'string' || typeof v === 'number') respostasIniciais[k] = v;
        }
        setRespostas(respostasIniciais);
        setBlocoUx(Math.min(Math.max(body.blocoAtual, 1), PERFIL_INDIVIDUAL_TOTAL_BLOCOS));
        setFase({
          kind: 'respondendo',
          data: { assessmentId: body.assessmentId, blocosCompletos, respostas: respostasIniciais },
        });
      } catch {
        if (!cancelado) setFase({ kind: 'erro', msg: MSG_ERRO_CARREGAR });
      }
    }
    void iniciar();
    return () => {
      cancelado = true;
    };
  }, [externalToken]);

  // -------- 2) derivacoes de UI --------

  const itensBloco = itensDoBlocoUx(blocoUx);
  const respondidasNoBloco = itensBloco.filter(
    (it) => respostas[it.id] !== undefined && respostas[it.id] !== null,
  ).length;
  const blocoCompleto = respondidasNoBloco === PERFIL_INDIVIDUAL_ITENS_POR_BLOCO;
  const ehBlocoFinal = blocoUx === PERFIL_INDIVIDUAL_TOTAL_BLOCOS;

  let respondidasTotal = 0;
  for (let n = 1; n <= PERFIL_INDIVIDUAL_TOTAL_ITENS; n += 1) {
    const v = respostas[`ITEM_${String(n).padStart(3, '0')}`];
    if (v !== undefined && v !== null) respondidasTotal += 1;
  }
  const progressoPct = Math.round((respondidasTotal / PERFIL_INDIVIDUAL_TOTAL_ITENS) * 100);

  function responder(item: PerfilIndividualItem, valor: string | number): void {
    setRespostas((prev) => ({ ...prev, [item.id]: valor }));
    setErroTransiente(null);
  }

  function respostasDoBloco(bloco: number): Record<string, string | number> {
    const out: Record<string, string | number> = {};
    for (const it of itensDoBlocoUx(bloco)) {
      const v = respostas[it.id];
      if (v !== undefined && v !== null) out[it.id] = v;
    }
    return out;
  }

  // -------- 3) persistencia --------

  const salvarBloco = useCallback(
    async (assessmentId: number, bloco: number): Promise<boolean> => {
      try {
        const res = await fetch(SAVE_BLOCK_ENDPOINT, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            externalToken,
            assessmentId,
            bloco,
            respostas: respostasDoBloco(bloco),
          }),
        });
        return res.status === 200;
      } catch {
        return false;
      }
    },
    // respostasDoBloco le `respostas` do closure; blocoUx dispara o re-render.
    [externalToken, respostas],
  );

  const handleProximo = useCallback(async (): Promise<void> => {
    if (fase.kind !== 'respondendo') return;
    if (!blocoCompleto || ehBlocoFinal) return;
    setErroTransiente(null);
    setFase({ kind: 'enviando', data: fase.data });
    const ok = await salvarBloco(fase.data.assessmentId, blocoUx);
    if (!ok) {
      setErroTransiente(MSG_ERRO_SALVAR);
      setFase({ kind: 'respondendo', data: fase.data });
      return;
    }
    const novosCompletos = fase.data.blocosCompletos.includes(blocoUx)
      ? fase.data.blocosCompletos
      : [...fase.data.blocosCompletos, blocoUx].sort((a, b) => a - b);
    setFase({
      kind: 'respondendo',
      data: { ...fase.data, blocosCompletos: novosCompletos, respostas },
    });
    setBlocoUx(Math.min(blocoUx + 1, PERFIL_INDIVIDUAL_TOTAL_BLOCOS));
    setVoltouUmaVez(false);
  }, [blocoCompleto, blocoUx, ehBlocoFinal, fase, respostas, salvarBloco]);

  function handleAnterior(): void {
    if (fase.kind !== 'respondendo') return;
    if (blocoUx <= 1 || voltouUmaVez) return;
    setBlocoUx(blocoUx - 1);
    setVoltouUmaVez(true);
    setErroTransiente(null);
  }

  const handleEnviar = useCallback(async (): Promise<void> => {
    if (fase.kind !== 'respondendo') return;
    if (!ehBlocoFinal || !blocoCompleto) return;
    setErroTransiente(null);
    setFase({ kind: 'enviando', data: fase.data });
    const ok = await salvarBloco(fase.data.assessmentId, blocoUx);
    if (!ok) {
      setErroTransiente(MSG_ERRO_SALVAR);
      setFase({ kind: 'respondendo', data: fase.data });
      return;
    }
    try {
      const res = await fetch(SUBMIT_ENDPOINT, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ externalToken, assessmentId: fase.data.assessmentId }),
      });
      if (res.status !== 200) {
        setErroTransiente(MSG_ERRO_ENVIAR);
        setFase({ kind: 'respondendo', data: fase.data });
        return;
      }
      const body = (await res.json()) as { motivo?: unknown };
      if (body.motivo === 'inconsistente_baixa_confiabilidade') {
        setFase({ kind: 'inconsistente' });
        return;
      }
      setFase({ kind: 'consistente' });
    } catch {
      setErroTransiente(MSG_ERRO_ENVIAR);
      setFase({ kind: 'respondendo', data: fase.data });
    }
  }, [blocoCompleto, blocoUx, ehBlocoFinal, externalToken, fase, salvarBloco]);

  // Carrega o PDF uma vez e guarda o blob para exibir embutido e para o
  // download, sem refazer a geracao no servidor a cada clique.
  const carregarPdfInline = useCallback(async (): Promise<void> => {
    setPdfEstado('carregando');
    setErroDownload(null);
    try {
      const res = await fetch(PDF_ENDPOINT, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ externalToken }),
      });
      if (res.status === 503) {
        setPdfEstado('processando');
        return;
      }
      if (!res.ok) {
        setPdfEstado('erro');
        return;
      }
      const blob = await res.blob();
      setPdfUrl(URL.createObjectURL(blob));
      setPdfEstado('ok');
    } catch {
      setPdfEstado('erro');
    }
  }, [externalToken]);

  useEffect(() => {
    if (fase.kind === 'consistente' && pdfEstado === 'ocioso') {
      void carregarPdfInline();
    }
  }, [fase.kind, pdfEstado, carregarPdfInline]);

  useEffect(() => {
    return () => {
      if (pdfUrl !== null) URL.revokeObjectURL(pdfUrl);
    };
  }, [pdfUrl]);

  function baixarBlob(url: string): void {
    const a = document.createElement('a');
    a.href = url;
    a.download = 'perfil-individual-roipeople.pdf';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  async function handleBaixarPdf(): Promise<void> {
    if (pdfUrl !== null) {
      baixarBlob(pdfUrl);
      return;
    }
    setBaixando(true);
    setErroDownload(null);
    try {
      const res = await fetch(PDF_ENDPOINT, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ externalToken }),
      });
      if (!res.ok) {
        setErroDownload(res.status === 503 ? MSG_PDF_PROCESSANDO : MSG_PDF_ERRO);
        setBaixando(false);
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      setPdfUrl(url);
      setPdfEstado('ok');
      baixarBlob(url);
    } catch {
      setErroDownload(MSG_PDF_ERRO);
    }
    setBaixando(false);
  }

  // -------- 4) render --------

  if (fase.kind === 'carregando' || fase.kind === 'enviando') {
    return (
      <div style={pageStyle}>
        <div style={cardCentralStyle}>
          <div style={logoStyle}>
            <span style={{ color: NAVY }}>ROI</span>
            <span style={{ color: TEAL }}>People</span>
          </div>
          <p style={{ color: TEXT_3, fontSize: 13, textAlign: 'center' }}>
            {fase.kind === 'carregando' ? MSG_CARREGANDO : 'Processando suas respostas…'}
          </p>
        </div>
      </div>
    );
  }

  if (fase.kind === 'erro') {
    return (
      <div style={pageStyle}>
        <div style={cardCentralStyle}>
          <div style={resultadoTituloStyle}>Algo deu errado</div>
          <p style={resultadoTextoStyle}>{fase.msg}</p>
          <button type="button" style={botaoPrimarioStyle} onClick={onRefazer}>
            Voltar ao início
          </button>
        </div>
      </div>
    );
  }

  if (fase.kind === 'inconsistente') {
    return (
      <div style={pageStyle}>
        <div style={cardCentralStyle}>
          <div style={{ ...resultadoIconeStyle, color: WARN }}>!</div>
          <div style={resultadoTituloStyle}>Precisamos que você refaça o teste</div>
          <p style={resultadoTextoStyle}>
            Suas respostas apresentaram padrões que reduzem a confiabilidade do resultado. Isso
            costuma acontecer quando o teste é respondido com pressa ou sem atenção a cada
            afirmação.
          </p>
          <p style={resultadoTextoStyle}>
            Reserve alguns minutos sem interrupções, leia cada item com calma e responda conforme o
            seu comportamento real. Assim conseguimos gerar um perfil preciso para você.
          </p>
          <button type="button" style={botaoPrimarioStyle} onClick={onRefazer}>
            Refazer o teste
          </button>
        </div>
      </div>
    );
  }

  if (fase.kind === 'consistente') {
    return (
      <div style={pageStyle}>
        <div style={finWrapStyle}>
          <div style={finHeaderStyle}>
            <div>
              <div style={finTituloStyle}>Seu perfil está pronto, {primeiroNome}!</div>
              <p style={finSubtituloStyle}>
                Seu Perfil Individual foi gerado. Veja o relatório completo abaixo ou baixe em PDF.
              </p>
            </div>
            <button
              type="button"
              style={{ ...botaoPrimarioStyle, opacity: baixando ? 0.6 : 1, whiteSpace: 'nowrap' }}
              disabled={baixando}
              onClick={() => void handleBaixarPdf()}
            >
              {baixando ? 'Gerando…' : 'Baixar PDF'}
            </button>
          </div>
          {erroDownload !== null && <div style={erroTransienteStyle}>{erroDownload}</div>}
          <div style={finViewerStyle}>
            {pdfEstado === 'ok' && pdfUrl !== null ? (
              <iframe title="Perfil Individual ROIPeople" src={pdfUrl} style={finFrameStyle} />
            ) : pdfEstado === 'processando' || pdfEstado === 'erro' ? (
              <div style={finMsgStyle}>
                <p style={resultadoTextoStyle}>
                  {pdfEstado === 'processando' ? MSG_PDF_PROCESSANDO : MSG_PDF_ERRO}
                </p>
                <button
                  type="button"
                  style={botaoSecundarioStyle}
                  onClick={() => void carregarPdfInline()}
                >
                  Tentar de novo
                </button>
              </div>
            ) : (
              <div style={finMsgStyle}>
                <p style={resultadoTextoStyle}>Gerando o seu relatório…</p>
                <p style={{ ...resultadoTextoStyle, fontSize: 11 }}>
                  Na primeira vez pode levar alguns instantes.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // fase.kind === 'respondendo'
  return (
    <div style={pageStyle}>
      <div style={cardFormStyle}>
        <div style={headerStyle}>
          <div style={headerLinhaStyle}>
            <div style={logoStyle}>
              <span style={{ color: '#FFFFFF' }}>ROI</span>
              <span style={{ color: TEAL }}>People</span>
            </div>
            <div style={headerBlocoStyle}>
              Bloco {blocoUx} de {PERFIL_INDIVIDUAL_TOTAL_BLOCOS}
            </div>
          </div>
          <div style={progressoTrilhoStyle}>
            <div style={{ ...progressoBarraStyle, width: `${progressoPct}%` }} />
          </div>
          <div style={progressoLabelStyle}>
            {respondidasTotal} de {PERFIL_INDIVIDUAL_TOTAL_ITENS} respondidas
          </div>
        </div>

        <div ref={bodyRef} style={corpoStyle}>
          {blocoUx === 1 && <div style={instrucaoStyle}>{INSTRUCAO}</div>}
          {itensBloco.map((item) => (
            <ItemExterno
              key={item.id}
              item={item}
              valor={respostas[item.id]}
              onResponder={responder}
            />
          ))}
        </div>

        <div style={footerStyle}>
          {erroTransiente !== null && <div style={erroTransienteStyle}>{erroTransiente}</div>}
          <div style={footerBotoesStyle}>
            <button
              type="button"
              style={{
                ...botaoSecundarioStyle,
                opacity: blocoUx > 1 && !voltouUmaVez ? 1 : 0.4,
                cursor: blocoUx > 1 && !voltouUmaVez ? 'pointer' : 'default',
              }}
              disabled={blocoUx <= 1 || voltouUmaVez}
              onClick={handleAnterior}
            >
              Bloco anterior
            </button>
            {ehBlocoFinal ? (
              <button
                type="button"
                style={{
                  ...botaoPrimarioStyle,
                  opacity: blocoCompleto ? 1 : 0.5,
                  cursor: blocoCompleto ? 'pointer' : 'default',
                }}
                disabled={!blocoCompleto}
                onClick={() => {
                  if (!blocoCompleto) {
                    setErroTransiente(MSG_BLOCO_INCOMPLETO);
                    return;
                  }
                  void handleEnviar();
                }}
              >
                Enviar respostas
              </button>
            ) : (
              <button
                type="button"
                style={{
                  ...botaoPrimarioStyle,
                  opacity: blocoCompleto ? 1 : 0.5,
                  cursor: blocoCompleto ? 'pointer' : 'default',
                }}
                disabled={!blocoCompleto}
                onClick={() => {
                  if (!blocoCompleto) {
                    setErroTransiente(MSG_BLOCO_INCOMPLETO);
                    return;
                  }
                  void handleProximo();
                }}
              >
                Próximo bloco
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================
// Sub-componente de item (3 tipos canonicos — paralelo ao shell interno)
// ============================================================

interface ItemExternoProps {
  readonly item: PerfilIndividualItem;
  readonly valor: string | number | undefined;
  readonly onResponder: (item: PerfilIndividualItem, valor: string | number) => void;
}

function ItemExterno(props: ItemExternoProps): JSX.Element {
  const { item, valor, onResponder } = props;
  return (
    <div style={itemWrapperStyle}>
      <div style={itemEnunciadoStyle}>
        <span style={itemNumeroStyle}>{item.numero}.</span> {item.enunciado}
      </div>
      {item.tipo === 'likert' ? (
        <div style={likertTrilhoStyle}>
          {LIKERT_LEGENDAS.map((leg, idx) => {
            const v = idx + 1;
            const sel = valor === v;
            return (
              <button
                key={v}
                type="button"
                onClick={() => onResponder(item, v)}
                style={opcaoLikertStyle(sel)}
              >
                <span style={{ fontWeight: 700, fontSize: 14 }}>{v}</span>
                <span style={{ fontSize: 10, color: sel ? TEAL_TX : TEXT_3 }}>{leg}</span>
              </button>
            );
          })}
        </div>
      ) : (
        <div style={alternativaContainerStyle}>
          {(item.opcoes ?? []).map((texto, idx) => {
            const letra = LETRAS_ALTERNATIVAS[idx] ?? '?';
            const sel = valor === letra;
            return (
              <button
                key={letra}
                type="button"
                onClick={() => onResponder(item, letra)}
                style={opcaoAlternativaStyle(sel)}
              >
                <span style={alternativaLetraStyle(sel)}>{letra}</span>
                <span style={{ fontSize: 13, color: sel ? TEAL_TX : TEXT_2 }}>{texto}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ============================================================
// Estilos (CSSProperties — light mode, marca ROIPeople)
// ============================================================

const pageStyle: CSSProperties = {
  minHeight: '100vh',
  display: 'flex',
  alignItems: 'flex-start',
  justifyContent: 'center',
  background: 'linear-gradient(180deg, #FFFFFF, #F1F5F9)',
  padding: 20,
};

const cardCentralStyle: CSSProperties = {
  width: '100%',
  maxWidth: 460,
  marginTop: '12vh',
  background: SURFACE,
  border: `1px solid ${BORDER}`,
  borderRadius: 16,
  boxShadow: '0 10px 30px rgba(17,24,39,0.06)',
  padding: '30px 28px',
  display: 'flex',
  flexDirection: 'column',
  gap: 12,
  alignItems: 'center',
  textAlign: 'center',
};

const cardFormStyle: CSSProperties = {
  width: '100%',
  maxWidth: 720,
  marginTop: 24,
  marginBottom: 24,
  background: SURFACE,
  border: `1px solid ${BORDER}`,
  borderRadius: 16,
  boxShadow: '0 10px 30px rgba(17,24,39,0.06)',
  display: 'flex',
  flexDirection: 'column',
  maxHeight: '88vh',
  overflow: 'hidden',
};

const finWrapStyle: CSSProperties = {
  width: '95%',
  maxWidth: 1000,
  marginTop: 24,
  marginBottom: 24,
  display: 'flex',
  flexDirection: 'column',
  gap: 14,
};

const finHeaderStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 16,
  flexWrap: 'wrap',
  background: SURFACE,
  border: `1px solid ${BORDER}`,
  borderRadius: 14,
  boxShadow: '0 10px 30px rgba(17,24,39,0.06)',
  padding: '18px 22px',
};

const finTituloStyle: CSSProperties = { fontSize: 18, fontWeight: 700, color: TEXT_1 };

const finSubtituloStyle: CSSProperties = {
  margin: '4px 0 0',
  fontSize: 13,
  color: TEXT_3,
  maxWidth: 620,
  lineHeight: 1.5,
};

const finViewerStyle: CSSProperties = {
  height: '74vh',
  background: SURFACE,
  border: `1px solid ${BORDER}`,
  borderRadius: 14,
  boxShadow: '0 10px 30px rgba(17,24,39,0.06)',
  overflow: 'hidden',
  display: 'flex',
};

const finFrameStyle: CSSProperties = { width: '100%', height: '100%', border: 'none' };

const finMsgStyle: CSSProperties = {
  margin: 'auto',
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  gap: 12,
  padding: 40,
  textAlign: 'center',
};

const logoStyle: CSSProperties = {
  fontSize: 22,
  fontWeight: 700,
  letterSpacing: '0.01em',
};

const headerStyle: CSSProperties = {
  background: NAVY,
  padding: '16px 22px 14px',
  borderTopLeftRadius: 16,
  borderTopRightRadius: 16,
  flexShrink: 0,
};

const headerLinhaStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  marginBottom: 12,
};

const headerBlocoStyle: CSSProperties = {
  fontSize: 12,
  fontWeight: 600,
  color: 'rgba(255,255,255,0.85)',
};

const progressoTrilhoStyle: CSSProperties = {
  height: 6,
  background: 'rgba(255,255,255,0.18)',
  borderRadius: 999,
  overflow: 'hidden',
};

const progressoBarraStyle: CSSProperties = {
  height: '100%',
  background: TEAL,
  borderRadius: 999,
  transition: 'width 0.25s ease',
};

const progressoLabelStyle: CSSProperties = {
  fontSize: 11,
  color: 'rgba(255,255,255,0.7)',
  marginTop: 6,
};

const corpoStyle: CSSProperties = {
  padding: '18px 22px',
  overflowY: 'auto',
  flexGrow: 1,
};

const instrucaoStyle: CSSProperties = {
  fontSize: 12,
  color: TEXT_3,
  lineHeight: 1.6,
  background: '#F8FAFC',
  border: `1px solid ${BORDER}`,
  borderRadius: 10,
  padding: '12px 14px',
  marginBottom: 16,
};

const itemWrapperStyle: CSSProperties = {
  paddingBottom: 18,
  marginBottom: 18,
  borderBottom: `1px solid ${BORDER}`,
};

const itemEnunciadoStyle: CSSProperties = {
  fontSize: 14,
  color: TEXT_1,
  lineHeight: 1.5,
  marginBottom: 12,
};

const itemNumeroStyle: CSSProperties = {
  fontWeight: 700,
  color: NAVY,
};

const likertTrilhoStyle: CSSProperties = {
  display: 'flex',
  gap: 8,
};

function opcaoLikertStyle(sel: boolean): CSSProperties {
  return {
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: 2,
    padding: '10px 4px',
    borderRadius: 10,
    border: `1px solid ${sel ? TEAL : BORDER}`,
    background: sel ? TEAL_SEL_BG : SURFACE,
    color: sel ? TEAL_TX : TEXT_2,
    cursor: 'pointer',
  };
}

const alternativaContainerStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
};

function opcaoAlternativaStyle(sel: boolean): CSSProperties {
  return {
    display: 'flex',
    alignItems: 'center',
    gap: 10,
    padding: '10px 12px',
    borderRadius: 10,
    border: `1px solid ${sel ? TEAL : BORDER}`,
    background: sel ? TEAL_SEL_BG : SURFACE,
    textAlign: 'left',
    cursor: 'pointer',
  };
}

function alternativaLetraStyle(sel: boolean): CSSProperties {
  return {
    flexShrink: 0,
    width: 26,
    height: 26,
    borderRadius: 8,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontWeight: 700,
    fontSize: 13,
    background: sel ? TEAL : '#F3F4F6',
    color: sel ? '#FFFFFF' : TEXT_3,
  };
}

const footerStyle: CSSProperties = {
  borderTop: `1px solid ${BORDER}`,
  padding: '14px 22px',
  flexShrink: 0,
};

const footerBotoesStyle: CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  gap: 12,
};

const botaoPrimarioStyle: CSSProperties = {
  border: `1px solid ${NAVY}`,
  background: NAVY,
  color: '#FFFFFF',
  fontWeight: 600,
  fontSize: 14,
  padding: '11px 22px',
  borderRadius: 10,
  fontFamily: 'inherit',
};

const botaoSecundarioStyle: CSSProperties = {
  border: `1px solid ${BORDER}`,
  background: SURFACE,
  color: TEXT_2,
  fontWeight: 600,
  fontSize: 14,
  padding: '11px 22px',
  borderRadius: 10,
  fontFamily: 'inherit',
};

const erroTransienteStyle: CSSProperties = {
  background: '#FEE2E2',
  color: '#991B1B',
  fontSize: 12,
  padding: '8px 12px',
  borderRadius: 8,
  marginBottom: 12,
};

const resultadoIconeStyle: CSSProperties = {
  fontSize: 40,
  fontWeight: 700,
  lineHeight: 1,
};

const resultadoTituloStyle: CSSProperties = {
  fontSize: 18,
  fontWeight: 700,
  color: TEXT_1,
};

const resultadoTextoStyle: CSSProperties = {
  fontSize: 13,
  color: TEXT_3,
  lineHeight: 1.6,
};
