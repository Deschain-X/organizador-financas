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
import { cnpjRoot, marketFor, type CreditMarket, type MarketObs } from './credit-market';

export interface CreditScore {
  value: number; // 0-100
  label: string;
  /** Probabilidade de calote em 1 ano (0 a 1). */
  pd: number;
  issuerId: string;
  issuerName: string;
  asOf: string; // AAAA-MM-DD
  /** pesquisa = rating e fatos pesquisados (credit-issuers.ts); mercado = estimado só pela taxa, emissor ainda na fila. */
  method: 'pesquisa' | 'mercado';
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

function compute(issuer: CreditIssuer, live: MarketObs | null = null): Computed {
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
  if (live && live.kind === 'secundário') {
    // Taxa negociada do dia (ANBIMA): o score acompanha o mercado a cada importação. Se a pesquisa guardou a taxa
    // indicativa de um papel específico (ex.: o CRA que está na carteira) e o dia só trouxe outros papéis do mesmo
    // devedor, os dois sinais contam pela metade; se não, a taxa do dia substitui a guardada.
    const liveText = `${live.example}, ${live.source} ${dateBr(live.asOf)}${live.n > 1 ? ` (mediana de ${live.n} papéis)` : ''}`;
    const liveCode = live.example.split(':')[0];
    const paperSpecific = m.some((x) => x.kind === 'indicativa' && x.code !== liveCode);
    if (mpd !== null && paperSpecific) {
      mpd = Math.sqrt(mpd * live.pd);
      marketBasis = `${marketBasis}; outros papéis do mesmo devedor hoje: ${liveText}`;
    } else {
      mpd = live.pd;
      marketBasis = liveText;
    }
  }
  let pd = rpd !== null && mpd !== null ? Math.exp(0.5 * Math.log(rpd) + 0.5 * Math.log(mpd)) : (rpd ?? mpd ?? NATIONAL_PD.BBB);
  if (issuer.floorPd) pd = Math.max(pd, issuer.floorPd.pd);
  return { pd: Math.min(1, pd), ratingBasis: ratingBasis || 'Sem rating público encontrado', marketBasis };
}

const cache = new Map<string, Computed>();
function liveFor(issuer: CreditIssuer, market?: CreditMarket | null, code?: string | null): MarketObs | null {
  if (!market || issuer.kind === 'soberano') return null;
  const byCode = code ? marketFor(market, { code }) : null;
  if (byCode && byCode.kind === 'secundário') return byCode;
  for (const c of issuer.codes ?? []) {
    const o = marketFor(market, { code: c });
    if (o?.kind === 'secundário') return o;
  }
  const o = marketFor(market, { cnpjs: issuer.cnpj, name: issuer.name }) ?? byMatch(market).get(issuer.id) ?? null;
  return o?.kind === 'secundário' ? o : null;
}
/** Debêntures da ANBIMA vêm com a razão social ("Movida Locação de Veículos S.A."): casa pelo mesmo padrão de nome da pesquisa. */
const matchCache = new WeakMap<CreditMarket, Map<string, MarketObs>>();
function byMatch(market: CreditMarket): Map<string, MarketObs> {
  let m = matchCache.get(market);
  if (m) return m;
  m = new Map();
  for (const [k, o] of Object.entries(market.byKey)) {
    if (!k.startsWith('name:') || o.kind !== 'secundário') continue;
    const issuer = CREDIT_ISSUERS.find((i) => i.kind !== 'soberano' && i.match?.test(k.slice(5)));
    if (issuer && (!m.has(issuer.id) || o.n > m.get(issuer.id)!.n)) m.set(issuer.id, o);
  }
  matchCache.set(market, m);
  return m;
}
function computed(issuer: CreditIssuer, market?: CreditMarket | null, code?: string | null): Computed {
  const live = liveFor(issuer, market, code);
  if (live) return compute(issuer, live);
  let c = cache.get(issuer.id);
  if (!c) cache.set(issuer.id, (c = compute(issuer)));
  return c;
}

function scoreOf(issuer: CreditIssuer, market?: CreditMarket | null, code?: string | null): CreditScore {
  const c = computed(issuer, market, code);
  const value = issuer.kind === 'soberano' ? 100 : pdToScore(c.pd);
  return { value, label: issuer.kind === 'soberano' ? 'Tesouro' : scoreLabel(value), pd: c.pd, issuerId: issuer.id, issuerName: issuer.name, asOf: issuer.asOf, method: 'pesquisa' };
}

/** Emissor ainda sem pesquisa: score estimado só pelo prêmio que o mercado cobra a mais que os pares. */
function estimatedView(o: MarketObs, key: string, years: number | null): CreditView {
  // Sem rating, a taxa sozinha não prova solidez: o teto do estimado é 75 (abaixo de um brAA).
  const value = Math.min(75, pdToScore(o.pd));
  return {
    value,
    label: scoreLabel(value),
    pd: o.pd,
    issuerId: `auto:${key}`,
    issuerName: o.name,
    asOf: o.asOf,
    method: 'mercado',
    pdToMaturity: years !== null ? 1 - (1 - o.pd) ** years : null,
    ratingBasis: 'Emissor ainda sem pesquisa de rating: entrou na fila de análise. Nota estimada só pela taxa.',
    marketBasis: `${o.example}, ${o.source} ${dateBr(o.asOf)}${o.n > 1 ? ` (mediana de ${o.n} produtos)` : ''}${o.kind === 'oferta' ? '. Taxa de prateleira: sinal mais fraco que o mercado secundário' : ''}`,
    confidence: 'baixa',
    flags: ['Estimativa automática: ainda falta checar rating, balanço e notícias do emissor'],
    sources: [],
    kind: o.kind === 'oferta' ? 'banco' : 'empresa',
  };
}

// ---------- Busca do emissor ----------
const norm = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const byCode = new Map<string, CreditIssuer>();
const byCnpj = new Map<string, CreditIssuer>();
for (const i of CREDIT_ISSUERS) {
  for (const c of i.codes ?? []) byCode.set(c.toUpperCase(), i);
  for (const c of i.cnpj ?? []) if (cnpjRoot(c)) byCnpj.set(cnpjRoot(c)!, i);
}
export function findIssuer(q: { name?: string | null; cnpj?: string | null; code?: string | null }): CreditIssuer | null {
  const code = q.code?.trim().toUpperCase();
  if (code && byCode.has(code)) return byCode.get(code)!;
  const cnpj = cnpjRoot(q.cnpj);
  if (cnpj && byCnpj.has(cnpj)) return byCnpj.get(cnpj)!;
  const name = q.name ? norm(q.name) : '';
  if (!name) return null;
  return CREDIT_ISSUERS.find((i) => i.match?.test(name)) ?? null;
}

export function scoreIssuer(q: { name?: string | null; cnpj?: string | null; code?: string | null }, market?: CreditMarket | null): CreditScore | null {
  const i = findIssuer(q);
  return i ? scoreOf(i, market, q.code) : null;
}

/** Títulos que não são crédito (ações, FII, multimercado, ouro, fundos de ações): sem score. */
const NOT_CREDIT = /\bFII\b|MULTIMERCADO|\bFIM\b(?!.*\bCP\b)|\bK10\b|EQUITIES|\bGOLD\b|\bSPDR\b|\bACOES\b|^CAIXA US/;

/** Score de uma aplicação da carteira, com o detalhe para o relatório. */
export function creditOf(inv: Pick<Investment, 'name' | 'assetClass' | 'code' | 'dueDate'> & { ref?: string | null }, today: string, market?: CreditMarket | null): CreditView | CreditMissing | null {
  const name = norm(inv.name);
  if (inv.assetClass === 'Ações' || NOT_CREDIT.test(name)) return null;
  const ref = inv.ref?.trim().toUpperCase();
  if (ref && UNRESOLVED_CODES[ref]) return { value: null, reason: UNRESOLVED_CODES[ref] };
  const issuer = findIssuer({ code: ref ?? inv.code, name: inv.name });
  const years = inv.dueDate ? Math.max(0, (Date.parse(inv.dueDate) - Date.parse(today)) / (365.25 * 86_400_000)) : null;
  if (!issuer) {
    // Papel novo na carteira sem pesquisa: se o mercado secundário negocia o mesmo código, estima pela taxa do dia.
    const o = marketFor(market, { code: ref ?? inv.code });
    if (o) return estimatedView(o, `code:${(ref ?? inv.code)!.toUpperCase()}`, years);
    if (/^(CRI|CRA)\b|SECURITIZ|DEBENTURE|\bCDB\b|\bLC[AI]?\b|\bRDB\b/.test(name)) return { value: null, reason: 'Emissor novo, ainda sem pesquisa nem taxa de mercado: está na fila de análise' };
    return null;
  }
  const code = ref ?? inv.code;
  const s = scoreOf(issuer, market, code);
  const c = computed(issuer, market, code);
  const pdToMaturity = years !== null && issuer.kind !== 'soberano' ? 1 - (1 - s.pd) ** years : null;
  return { ...s, pdToMaturity, ratingBasis: c.ratingBasis, marketBasis: c.marketBasis, confidence: issuer.confidence, flags: issuer.flags, sources: issuer.sources, kind: issuer.kind };
}

/** Para o radar de produtos: mesma régua, mesmo emissor. */
export function scoreRadarItem(item: RadarItem, market?: CreditMarket | null): { value: number; label?: string } | null {
  if (item.group === 'Tesouro') return { value: 100, label: 'Tesouro' };
  const s = scoreIssuer({ name: item.issuer, cnpj: item.issuerCnpj, code: item.code }, market);
  let issuer: { value: number; pd: number; label: string } | null = s ? { value: s.value, pd: s.pd, label: s.label } : null;
  if (!issuer) {
    // Emissor que o radar acabou de trazer e ainda não foi pesquisado: estimativa pela taxa, marcada como tal.
    const o = marketFor(market, { cnpj: item.issuerCnpj, name: item.issuer });
    if (!o) return null;
    const v = estimatedView(o, item.issuerCnpj ? `cnpj:${cnpjRoot(item.issuerCnpj)}` : `name:${item.issuer}`, null);
    issuer = { value: v.value, pd: v.pd, label: `${v.label}, estimado pela taxa` };
  }
  // Régua única do produto: CDB, LCA, LCI, LC e RDB têm FGC (até R$ 250 mil por banco somando o que você já tem lá).
  if (FGC_PRODUCT.test(item.kind)) {
    const r = productRisk(issuer.value, issuer.pd, { issuerTotal: 0 });
    return { value: 100 - r.risk, label: `com FGC até R$ 250 mil · banco: risco ${r.issuerRisk}` };
  }
  return { value: issuer.value, label: issuer.label };
}

/** Score de todos os itens do radar de uma vez, com o sinal de mercado do mesmo dia. */
export function scoreRadarItems(items: RadarItem[], market: CreditMarket) {
  for (const i of items) {
    try { i.score = scoreRadarItem(i, market); } catch { i.score = null; }
  }
}

// ---------- Risco do PRODUTO (régua única para comparar tudo: Tesouro, bancos com FGC, empresas, fundos) ----------
/** Limite do FGC por CPF em cada conglomerado; o teto global é R$ 1 milhão a cada 4 anos. */
export const FGC_LIMIT = 250_000;
export const FGC_GLOBAL_LIMIT = 1_000_000;
/** Chance de o próprio FGC não pagar: fundo privado bancado por todo o sistema; fica no topo da régua (risco 5). */
const FGC_PD = 0.001;
/** Papéis bancários garantidos pelo FGC. */
export const FGC_PRODUCT = /\b(CDB|RDB|LCI|LCA|LC)\b/i;

export interface ProductRisk {
  /** Risco do produto, 0 (Tesouro) a 100 (calote): o número que a tela mostra e que compara tudo. */
  risk: number;
  /** Risco do emissor sozinho (sem o FGC). */
  issuerRisk: number;
  /** Chance de perder dinheiro em 1 ano já contando o FGC. */
  pd: number;
  /** Fração do valor coberta pelo FGC (0 a 1); null quando o produto não tem FGC. */
  covered: number | null;
}

/**
 * Risco do produto. Sem FGC (debênture, CRI, CRA, fundo, crowdfunding): é o risco do emissor.
 * Com FGC: a parte coberta tem o risco do FGC (perto do Tesouro; o que pesa é o prazo para receber, não a perda);
 * a parte acima de R$ 250 mil no mesmo banco tem o risco cheio do banco.
 */
export function productRisk(issuerScore: number, issuerPd: number, fgc: { issuerTotal: number } | null, soberano = false): ProductRisk {
  const issuerRisk = 100 - issuerScore;
  if (soberano) return { risk: 0, issuerRisk: 0, pd: 0, covered: null };
  if (!fgc) return { risk: issuerRisk, issuerRisk, pd: issuerPd, covered: null };
  const covered = fgc.issuerTotal > 0 ? Math.min(1, FGC_LIMIT / fgc.issuerTotal) : 1;
  const pd = covered * Math.min(FGC_PD, issuerPd) + (1 - covered) * issuerPd;
  return { risk: Math.min(issuerRisk, 100 - pdToScore(pd)), issuerRisk, pd, covered };
}

export const CREDIT_METHOD = {
  researchDate: CREDIT_RESEARCH_DATE,
  text:
    'Calculado pela chance de calote em 1 ano. Junta o rating das agências (convertido pela taxa histórica de calote da S&P, 1981-2024) com o prêmio que o mercado cobra hoje (ANBIMA). Risco 15 ≈ rating máximo no Brasil (brAAA), 43 ≈ B global, 80 ≈ CCC, 100 = calote. Informação, não recomendação.',
  pct: pctBr,
};
