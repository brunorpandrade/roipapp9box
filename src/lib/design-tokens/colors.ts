// ROIP APP 9BOX — paleta canonica de cores (ME-055 Bloco A).
//
// Fonte da verdade dos hex canonicos consumida por `tailwind.config.ts`
// (mapeamento a tokens Tailwind) e por componentes que precisam do hex
// em string (SVGs inline, graficos que aceitam cor por prop).
//
// Origem canonica: DOC 05 §2.1 (paleta), §2.3 (derivados hover
// escurecidos 8% e badges especiais L/RH/RF), §2.4 (escala Clima),
// §2.5 (escala Radar NR-1), §2.6 (cores dos nos do organograma).
//
// Nao ha valor arbitrario aqui — todo hex tem origem em ordinal do DOC 05.

// §2.9 semaforo — fonte unica das tres cores de estado (verde/amarelo/
// vermelho). ME 8.06.4 fixou o amarelo em #F2A900 (sem equivalente Tailwind).
// `semantic` (success/warning/danger), `semaforo` e `scoreScale` derivam
// destas tres constantes; nenhum hex de semaforo e repetido como literal.
const SEMAFORO_VERDE = '#16A34A';
const SEMAFORO_AMARELO = '#F2A900';
const SEMAFORO_VERMELHO = '#DC2626';

export const COLORS = {
  // §2.1 paleta primaria
  primary: {
    navy: '#1F3A5F',
    navyHover: '#1e3a8a', // §2.3 hover navy
  },
  accent: {
    teal: '#14B8A6',
    tealHover: '#0D9488', // §2.3 hover teal
  },
  // §2.1 semantica — deriva do semaforo canonico acima.
  semantic: {
    success: SEMAFORO_VERDE,
    warning: SEMAFORO_AMARELO,
    danger: SEMAFORO_VERMELHO,
    dangerHover: '#B91C1C', // §2.3 hover danger
  },
  // §2.9 semaforo — alias semantico nomeado das tres cores de estado,
  // consumido por componentes que exibem o estado verde/amarelo/vermelho.
  // Danger de acao (excluir, erro, campo obrigatorio) usa `semantic.danger`.
  semaforo: {
    verde: SEMAFORO_VERDE,
    amarelo: SEMAFORO_AMARELO,
    vermelho: SEMAFORO_VERMELHO,
  },
  // §2.1 fundos
  background: {
    page: '#F9FAFB',
    card: '#FFFFFF',
    elevated: '#F8FAFC',
  },
  // §2.1 textos
  text: {
    primary: '#111827',
    secondary: '#374151',
    tertiary: '#6B7280',
    quaternary: '#9CA3AF',
  },
  // §2.1 bordas
  border: {
    default: '#E5E7EB',
    divider: '#F3F4F6',
  },
  // §2.1 badges (info/success/warning/danger) + §2.3 badges especiais
  badge: {
    infoBg: '#DBEAFE',
    infoText: '#1E40AF',
    successBg: '#DCFCE7',
    // §2.1 declara duas variantes de texto sucesso (dependem do contraste
    // sobre a badge). Ambas preservadas.
    successText: '#15803D',
    successTextAlt: '#166534',
    warningBg: '#FEF3C7',
    warningText: '#92400E',
    dangerBg: '#FEE2E2',
    dangerText: '#991B1B',
    // §2.1 realce teal em cards ativos (duas variantes de fundo).
    tealClaroBg: '#CCFBF1',
    tealClaroBgAlt: '#F0FDFA',
    tealClaroText: '#0F766E',
    // §2.3 badge RH — nao mapeado em §2.1, canonico exclusivo do padrao
    // de componentes.
    rhBg: '#E6F1FB',
    rhText: '#0C447C',
    // §2.3 badge RF (Responsavel financeiro). Hex coincidem com
    // `successBg`/`successTextAlt` por valor, mas sao canonizados
    // separadamente em §2.3 para badge RF — aliases explicitos
    // (ME-B11.1a, quitacao canonica do debito B15.7).
    rfBg: '#DCFCE7',
    rfText: '#166534',
  },
  // §2.4 escala Clima (0.0-5.9 vermelho, 6.0-7.4 amarelo, 7.5-10 verde)
  // e §2.5 escala Radar NR-1 (0-49 vermelho, 50-65 amarelo, 66-100 verde).
  // Hex identicos aos de `semantic` — sao os mesmos por definicao canonica.
  scoreScale: {
    climateLow: SEMAFORO_VERMELHO,
    climateMid: SEMAFORO_AMARELO,
    climateHigh: SEMAFORO_VERDE,
    nr1Low: SEMAFORO_VERMELHO,
    nr1Mid: SEMAFORO_AMARELO,
    nr1High: SEMAFORO_VERDE,
  },
  // §2.6 nos do organograma
  orgChart: {
    rootBorder: '#1F3A5F',
    clevelBg: '#1F3A5F',
    taticoBg: '#14B8A6',
    operacionalBorder: '#E5E7EB',
  },
} as const;

// Tipo derivado — leitores podem depender do formato exato exportado.
export type ColorsToken = typeof COLORS;
