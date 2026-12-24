// Radar de produtos de renda fixa: taxas do dia de fontes públicas, comparadas na mesma régua (bruto e líquido ao ano).
// Só informação: ordena por rentabilidade estimada, sem recomendar nada.

export type RadarGroup = 'Tesouro' | 'Bancários' | 'Crédito privado';
export type RadarKind =
  | 'Tesouro Selic'
  | 'Tesouro Prefixado'
  | 'Tesouro IPCA+'
  | 'Tesouro Renda+'
  | 'Tesouro Educa+'
  | 'CDB'
  | 'LCI'
  | 'LCA'
  | 'LC'
  | 'RDB'
  | 'Debênture'
  | 'Debênture incentivada';

/** Como a taxa é dada: % do CDI, CDI + spread, prefixada, IPCA + juro real. */
export type RateBasis = 'cdi_pct' | 'cdi_plus' | 'pre' | 'ipca';

export interface RadarItem {
  id: string;
  group: RadarGroup;
  kind: RadarKind;
  name: string;
  issuer: string;
  /** Código do papel quando existe (debêntures: AALM12). */
  code?: string;
  basis: RateBasis;
  /** Número da taxa na base acima (105 = 105% do CDI; 1,6 = CDI + 1,6%; 14,3 = 14,3% a.a.; 7,5 = IPCA + 7,5%). */
  rate: number;
  /** A taxa como a fonte escreve. */
  rateText: string;
  maturity: string; // AAAA-MM-DD
  /** Quando a fonte só dá a faixa de prazo (Open Finance: "até 1 ano"); aí maturity é uma data aproximada no fim da faixa. */
  maturityLabel?: string;
  /** Faixa das taxas praticadas, quando a fonte informa a distribuição ("100% a 110% do CDI"). */
  rateRange?: string;
  /** Onde comprar (banco ou corretora que distribui), quando difere da fonte. */
  distributor?: string;
  /** CNPJ do emissor, só dígitos, quando a fonte informa (Open Finance). */
  issuerCnpj?: string;
  /** Score de risco do emissor (0 a 100), preenchido na importação pela função de score. */
  score?: { value: number; label?: string } | null;
  taxFree: boolean;
  minInvestment?: number | null;
  /** Prazo médio em dias úteis (debêntures ANBIMA). */
  duration?: number | null;
  source: string;
  /** Data do dado na fonte. */
  asOf: string;
}

export interface RadarSource {
  name: string;
  url: string;
  ok: boolean;
  asOf?: string | null;
  count: number;
  error?: string | null;
}

export interface Radar {
  updatedAt: string | null;
  sources: RadarSource[];
  items: RadarItem[];
  /** Frases de resumo da prateleira bancária da XP (taxas máximas por produto). */
  highlights: string[];
}

export const EMPTY_RADAR: Radar = { updatedAt: null, sources: [], items: [], highlights: [] };

/** Tabela regressiva do IR em renda fixa, pelo prazo até o vencimento. */
export function irRate(days: number): number {
  if (days <= 180) return 0.225;
  if (days <= 360) return 0.2;
  if (days <= 720) return 0.175;
  return 0.15;
}

export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);

/** Custódia da B3 no Tesouro (0,20% a.a.; o Selic é isento até R$ 10 mil, aqui cobrado sempre). */
export const TESOURO_CUSTODY = 0.2;

export interface RadarMetrics {
  /** Rentabilidade bruta estimada ao ano, em %. */
  gross: number;
  /** Líquida de IR (e da custódia no Tesouro), em %. */
  net: number;
  /** Quanto um CDB tributado teria de pagar para empatar (só muda nos isentos). */
  grossEquivalent: number;
  /** Bruto equivalente como % do CDI. */
  pctCdi: number;
  days: number;
  term: 'curto' | 'medio' | 'longo';
  /** Spread muito acima do mercado: costuma indicar risco de crédito alto. */
  highSpread: boolean;
}

export function radarMetrics(i: RadarItem, cdi: number, ipca: number, today: string): RadarMetrics {
  const gross =
    i.basis === 'cdi_pct' ? (cdi * i.rate) / 100
    : i.basis === 'cdi_plus' ? ((1 + cdi / 100) * (1 + i.rate / 100) - 1) * 100
    : i.basis === 'ipca' ? ((1 + ipca / 100) * (1 + i.rate / 100) - 1) * 100
    : i.rate;
  const days = Math.max(1, daysBetween(today, i.maturity));
  const ir = irRate(days);
  const custody = i.group === 'Tesouro' ? TESOURO_CUSTODY : 0;
  const net = i.taxFree ? gross - custody : (gross - custody) * (1 - ir);
  const grossEquivalent = i.taxFree ? gross / (1 - ir) : gross;
  const years = days / 365;
  const highSpread =
    (i.basis === 'cdi_plus' && i.rate >= 5) ||
    (i.basis === 'ipca' && i.rate >= 12) ||
    (i.basis === 'cdi_pct' && i.rate >= 150) ||
    (i.basis === 'pre' && i.rate >= cdi + 8);
  return {
    gross,
    net,
    grossEquivalent,
    pctCdi: cdi > 0 ? (grossEquivalent / cdi) * 100 : 0,
    days,
    term: years <= 2 ? 'curto' : years <= 6 ? 'medio' : 'longo',
    highSpread,
  };
}

/** "13,80%" → 13.8 */
export const num = (s: string) => {
  const m = String(s).replace(/\./g, '').match(/-?\d+(,\d+)?/);
  return m ? Number(m[0].replace(',', '.')) : NaN;
};

/** Lê uma taxa escrita por extenso: "105% do CDI", "CDI + 1,2%", "DI + 1,6%", "IPCA + 7,40%", "14,35% a.a.", "SELIC + 0,11%". */
export function parseRateText(text: string): { basis: RateBasis; rate: number } | null {
  const t = text.replace(/\s+/g, ' ').trim().toUpperCase().replace(/IPC-A/g, 'IPCA').replace(/IGP-M/g, 'IGPM');
  const n = num(t);
  if (!Number.isFinite(n)) return null;
  if (/IPCA|IGP/.test(t)) return { basis: 'ipca', rate: num(t.replace(/^.*?(IPCA|IGPM)\s*\+?/, '')) };
  if (/(CDI|DI|SELIC)\s*\+/.test(t)) return { basis: 'cdi_plus', rate: num(t.replace(/^.*?\+/, '')) };
  if (/%\s*(DO\s*)?(CDI|DI)\b/.test(t)) return { basis: 'cdi_pct', rate: n };
  return { basis: 'pre', rate: n };
}

export const KIND_ORDER: RadarKind[] = [
  'Tesouro Selic', 'Tesouro Prefixado', 'Tesouro IPCA+', 'Tesouro Renda+', 'Tesouro Educa+',
  'CDB', 'LC', 'RDB', 'LCI', 'LCA', 'Debênture', 'Debênture incentivada',
];
export const GROUP_ORDER: RadarGroup[] = ['Tesouro', 'Bancários', 'Crédito privado'];
