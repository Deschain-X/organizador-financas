// Score de risco de crédito (0 a 100) por emissor/devedor. Função pura, sem rede: lê a tabela pesquisada em
// credit-issuers.ts e devolve a nota, a chance de calote em 1 ano e até o vencimento, e de onde veio cada número.
// É a base única do score: a carteira (via buildModel) e o radar de produtos (scoreRadarItem) chamam as mesmas funções.
//
// Método (detalhado na skill "risco-credito-privado"):
// 1. Rating → probabilidade de calote em 1 ano (PD). Escala global: médias da S&P 1981-2024 (BB 0,56%, B 2,93%,
//    CCC/C 26,12%; degraus intermediários interpolados). Escala nacional: brAAA ≈ BB global (o soberano é BB e a
//    tabela de mapeamento da S&P põe brAAA em BB+ e acima), descendo até brCCC ≈ CCC global.
//    Duas notas: vale a pior. Três ou mais: a mediana. Perspectiva/observação negativa: PD × 1,3.
// 2. Mercado → PD implícita: (spread sobre o Tesouro − 1,5 p.p. de prêmio de liquidez) ÷ 60% de perda dado o calote.
// 3. Com as duas fontes, média geométrica das PDs (metade cada). Com uma só, ela sozinha.
// 4. Fatos graves (recuperação judicial/extrajudicial, atraso, Basileia abaixo do mínimo) fixam um piso de PD.
// 5. Score = 153 − 38,9 × log10(PD em pontos-base), entre 0 e 95 (100 só para o Tesouro). Calibração:
//    brAAA/BB ≈ 85, BB- ≈ 75, B ≈ 57, CCC ≈ 20, calote = 0.
import type { Investment } from './types';
import type { RadarItem } from './radar';
import { CREDIT_ISSUERS, CREDIT_RESEARCH_DATE, UNRESOLVED_CODES, type CreditIssuer, type AgencyRating } from './credit-issuers';

export interface CreditScore {
  value: number; // 0-100
  label: string;
  /** Probabilidade de calote em 1 ano (0 a 1). */
  pd: number;
  issuerId: string;
  issuerName: string;
  asOf: string; // AAAA-MM-DD
}

/** O que a carteira mostra: o score e como ele foi formado. */
export interface CreditView extends CreditScore {
  /** Chance de calote até o vencimento, quando o papel tem vencimento. */
  pdToMaturity: number | null;
  /** Rating usado (ex.: "brAA- (S&P, 15/01/2026)") ou a nota-sombra quando não há rating público. */
  ratingBasis: string;
  /** "mercado cobra IPCA + 12,6% (5,2 p.p. acima do Tesouro), ANBIMA 15/12/2026" */
  marketBasis: string | null;
  confidence: CreditIssuer['confidence'];
  flags: string[];
  sources: CreditIssuer['sources'];
  kind: CreditIssuer['kind'];
}

/** Sem score: diz o motivo (ex.: devedor do CRI não identificado em fonte pública). */
export interface CreditMissing {
  value: null;
  reason: string;
}

// ---------- Réguas ----------
/** PD em 1 ano por degrau da escala global (S&P 1981-2024; intermediários interpolados em escala log). */
const GLOBAL_PD: Record<string, number> = {
  AAA: 0.0001, 'AA+': 0.0001, AA: 0.0002, 'AA-': 0.0003, 'A+': 0.0004, A: 0.0005, 'A-': 0.0007,
  'BBB+': 0.001, BBB: 0.0014, 'BBB-': 0.0025, 'BB+': 0.0035, BB: 0.0056, 'BB-': 0.01,
  'B+': 0.018, B: 0.0293, 'B-': 0.06, 'CCC+': 0.15, CCC: 0.2612, 'CCC-': 0.33, CC: 0.4, C: 0.5, D: 1, SD: 1, RD: 1,
};
/** PD em 1 ano por degrau da escala nacional Brasil (brAAA ≈ BB global, brCCC ≈ CCC global). */
const NATIONAL_PD: Record<string, number> = {
  AAA: 0.0056, 'AA+': 0.007, AA: 0.0085, 'AA-': 0.01, 'A+': 0.014, A: 0.018, 'A-': 0.023,
  'BBB+': 0.029, BBB: 0.035, 'BBB-': 0.045, 'BB+': 0.06, BB: 0.08, 'BB-': 0.1,
  'B+': 0.13, B: 0.16, 'B-': 0.2, 'CCC+': 0.23, CCC: 0.2612, 'CCC-': 0.3, CC: 0.4, C: 0.5, D: 1, SD: 1, RD: 1,
};
const MOODYS: Record<string, string> = {
  Aaa: 'AAA', Aa1: 'AA+', Aa2: 'AA', Aa3: 'AA-', A1: 'A+', A2: 'A', A3: 'A-', Baa1: 'BBB+', Baa2: 'BBB', Baa3: 'BBB-',
  Ba1: 'BB+', Ba2: 'BB', Ba3: 'BB-', B1: 'B+', B2: 'B', B3: 'B-', Caa1: 'CCC+', Caa2: 'CCC', Caa3: 'CCC-', Ca: 'CC', C: 'C',
};
const LIQUIDITY_PREMIUM = 1.5; // p.p.
const LGD = 0.6;
const MIN_MARKET_PD = 0.003;
const NEGATIVE_OUTLOOK = 1.3;

/** "brAA-", "AA(bra)", "AA-.br", "Ba1", "BB+" → degrau no padrão S&P ("AA-", "BB+"). */
export function normalizeRating(r: string): string | null {
  const t = r.trim().replace(/^br/i, '').replace(/\(bra\)$/i, '').replace(/\.br$/i, '').trim();
  if (MOODYS[t]) return MOODYS[t];
  const up = t.toUpperCase();
  return up in GLOBAL_PD ? up : null;
}

export function ratingPd(r: AgencyRating): number | null {
  const n = normalizeRating(r.rating);
  if (!n) return null;
  const base = r.scale === 'global' ? GLOBAL_PD[n] : NATIONAL_PD[n];
  return /negativ|observa|watch|revis/i.test(r.outlook ?? '') ? Math.min(1, base * NEGATIVE_OUTLOOK) : base;
}

/** Duas notas: a pior. Três ou mais: a mediana. */
export function combine(pds: number[]): number | null {
  if (!pds.length) return null;
  const s = [...pds].sort((a, b) => a - b);
  if (s.length <= 2) return s[s.length - 1];
  return s[Math.floor(s.length / 2)];
}

export function marketPd(spreadPp: number): number {
  return Math.max(MIN_MARKET_PD, (spreadPp - LIQUIDITY_PREMIUM) / 100 / LGD);
}

export function pdToScore(pd: number): number {
  if (pd >= 1) return 0;
  const bps = Math.max(1, pd * 10_000);
  return Math.max(0, Math.min(95, Math.round(153 - 38.9 * Math.log10(bps))));
}

export function scoreLabel(v: number): string {
  if (v >= 95) return 'Risco muito baixo';
  if (v >= 80) return 'Risco baixo';
  if (v >= 70) return 'Risco baixo a moderado';
  if (v >= 60) return 'Risco moderado';
  if (v >= 45) return 'Risco elevado';
  if (v >= 25) return 'Risco alto';
  return 'Risco muito alto';
}

const pctBr = (x: number, d = 1) => `${(x * 100).toFixed(d).replace('.', ',')}%`;
const dateBr = (d: string) => (/^\d{4}-\d{2}-\d{2}$/.test(d) ? d.split('-').reverse().join('/') : d);
const BASIS_TEXT: Record<string, string> = { ipca: 'IPCA +', pre: 'prefixado', cdi_plus: 'CDI +', cdi_pct: '% do CDI' };

interface Computed {
  pd: number;
  ratingBasis: string;
  marketBasis: string | null;
}

function compute(issuer: CreditIssuer): Computed {
  if (issuer.kind === 'soberano') return { pd: 0, ratingBasis: 'Título público federal (referência sem risco de crédito em reais)', marketBasis: null };
  const rated = issuer.ratings.map((r) => ({ r, pd: ratingPd(r) })).filter((x): x is { r: AgencyRating; pd: number } => x.pd !== null);
  let rpd = combine(rated.map((x) => x.pd));
  let ratingBasis = rated.length
    ? rated.map(({ r }) => `${r.rating} (${r.agency}${r.outlook ? `, ${r.outlook}` : ''}, ${dateBr(r.date)})`).join('; ')
    : '';
  if (rpd === null && issuer.shadow) {
    rpd = NATIONAL_PD[issuer.shadow.notch] ?? null;
    ratingBasis = `Sem rating público encontrado. Nota-sombra ${issuer.shadow.notch} (escala nacional): ${issuer.shadow.reason}`;
  }
  const m = issuer.market ?? [];
  let mpd: number | null = null;
  let marketBasis: string | null = null;
  if (m.length) {
    const spread = m.reduce((s, x) => s + x.spread, 0) / m.length;
    mpd = marketPd(spread);
    marketBasis = m
      .map((x) => `${x.code}: ${x.kind === 'emissão' ? 'emitido a' : 'mercado cobra'} ${x.basis === 'cdi_pct' ? `${x.rate.toString().replace('.', ',')}% do CDI` : `${BASIS_TEXT[x.basis]} ${x.rate.toFixed(2).replace('.', ',')}%`} (${x.spread.toFixed(1).replace('.', ',')} p.p. acima do Tesouro/CDI, ${x.source} ${dateBr(x.date)})`)
      .join('; ');
  }
  let pd = rpd !== null && mpd !== null ? Math.exp(0.5 * Math.log(rpd) + 0.5 * Math.log(mpd)) : (rpd ?? mpd ?? NATIONAL_PD.BBB);
  if (issuer.floorPd) pd = Math.max(pd, issuer.floorPd.pd);
  return { pd: Math.min(1, pd), ratingBasis: ratingBasis || 'Sem rating público encontrado', marketBasis };
}

const cache = new Map<string, Computed>();
function computed(issuer: CreditIssuer): Computed {
  let c = cache.get(issuer.id);
  if (!c) cache.set(issuer.id, (c = compute(issuer)));
  return c;
}

function scoreOf(issuer: CreditIssuer): CreditScore {
  const c = computed(issuer);
  const value = issuer.kind === 'soberano' ? 100 : pdToScore(c.pd);
  return { value, label: issuer.kind === 'soberano' ? 'Tesouro' : scoreLabel(value), pd: c.pd, issuerId: issuer.id, issuerName: issuer.name, asOf: issuer.asOf };
}

// ---------- Busca do emissor ----------
const norm = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const byCode = new Map<string, CreditIssuer>();
const byCnpj = new Map<string, CreditIssuer>();
for (const i of CREDIT_ISSUERS) {
  for (const c of i.codes ?? []) byCode.set(c.toUpperCase(), i);
  for (const c of i.cnpj ?? []) byCnpj.set(c.replace(/\D/g, ''), i);
}
export function findIssuer(q: { name?: string | null; cnpj?: string | null; code?: string | null }): CreditIssuer | null {
  const code = q.code?.trim().toUpperCase();
  if (code && byCode.has(code)) return byCode.get(code)!;
  const cnpj = q.cnpj?.replace(/\D/g, '');
  if (cnpj && byCnpj.has(cnpj)) return byCnpj.get(cnpj)!;
  const name = q.name ? norm(q.name) : '';
  if (!name) return null;
  return CREDIT_ISSUERS.find((i) => i.match?.test(name)) ?? null;
}

export function scoreIssuer(q: { name?: string | null; cnpj?: string | null; code?: string | null }): CreditScore | null {
  const i = findIssuer(q);
  return i ? scoreOf(i) : null;
}

/** Títulos que não são crédito (ações, FII, multimercado, ouro, fundos de ações): sem score. */
const NOT_CREDIT = /\bFII\b|MULTIMERCADO|\bFIM\b(?!.*\bCP\b)|\bK10\b|EQUITIES|\bGOLD\b|\bSPDR\b|\bACOES\b|^CAIXA US/;

/** Score de uma aplicação da carteira, com o detalhe para o relatório. */
export function creditOf(inv: Pick<Investment, 'name' | 'assetClass' | 'code' | 'dueDate'> & { ref?: string | null }, today: string): CreditView | CreditMissing | null {
  const name = norm(inv.name);
  if (inv.assetClass === 'Ações' || NOT_CREDIT.test(name)) return null;
  const ref = inv.ref?.trim().toUpperCase();
  if (ref && UNRESOLVED_CODES[ref]) return { value: null, reason: UNRESOLVED_CODES[ref] };
  const issuer = findIssuer({ code: ref ?? inv.code, name: inv.name });
  if (!issuer) {
    if (/^(CRI|CRA)\b|SECURITIZ/.test(name)) return { value: null, reason: 'Devedor do papel ainda não identificado na pesquisa' };
    return null;
  }
  const s = scoreOf(issuer);
  const c = computed(issuer);
  const years = inv.dueDate ? Math.max(0, (Date.parse(inv.dueDate) - Date.parse(today)) / (365.25 * 86_400_000)) : null;
  const pdToMaturity = years !== null && issuer.kind !== 'soberano' ? 1 - (1 - s.pd) ** years : null;
  return { ...s, pdToMaturity, ratingBasis: c.ratingBasis, marketBasis: c.marketBasis, confidence: issuer.confidence, flags: issuer.flags, sources: issuer.sources, kind: issuer.kind };
}

/** Para o radar de produtos: mesma régua, mesmo emissor. */
export function scoreRadarItem(item: RadarItem): { value: number; label?: string } | null {
  if (item.group === 'Tesouro') return { value: 100, label: 'Tesouro' };
  const s = scoreIssuer({ name: item.issuer, cnpj: item.issuerCnpj, code: item.code });
  return s ? { value: s.value, label: s.label } : null;
}

export const CREDIT_METHOD = {
  researchDate: CREDIT_RESEARCH_DATE,
  text:
    'Score de 0 a 100 a partir da chance de calote em 1 ano. Junta o rating das agências (convertido pela taxa histórica de calote da S&P, 1981-2024) com o prêmio que o mercado cobra hoje sobre o Tesouro (ANBIMA). 85 ≈ rating máximo no Brasil (brAAA), 57 ≈ B global, 20 ≈ CCC, 0 = calote. Informação, não recomendação.',
  pct: pctBr,
};
