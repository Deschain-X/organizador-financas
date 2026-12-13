// Números da ficha de cada ativo: desempenho desde a compra, comparação com o CDI do mesmo período,
// IR estimado, prazo, peso na carteira e exposição ao mesmo emissor (inclusive o limite do FGC).
// Só fatos e contas; nenhuma recomendação.
import type { Investment } from './types';
import { issuerProfile } from './asset-reports';
import type { ReceivedSummary } from './income';

const DAY = 86_400_000;
const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);

/** Índice do CDI acumulado na última data ≤ d (busca binária). */
export function cdiAt(index: [string, number][], d: string): number | null {
  let lo = 0;
  let hi = index.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (index[mid][0] <= d) {
      found = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return found >= 0 ? index[found][1] : null;
}

/** CDI acumulado entre duas datas, em %. Null quando o histórico não cobre o período. */
export function cdiBetween(index: [string, number][], from: string, to: string): number | null {
  if (!index.length || from < index[0][0]) return null;
  // Dia da compra não rende; começa a contar no dia útil seguinte.
  const prev = new Date(Date.parse(from) - DAY).toISOString().slice(0, 10);
  const a = cdiAt(index, prev) ?? 1;
  const b = cdiAt(index, to);
  if (!b) return null;
  return (b / a - 1) * 100;
}

/** Aplicações cobertas pelo FGC (até R$ 250 mil por CPF por instituição). */
export const FGC_ELIGIBLE = /\b(cdb|rdb|lci|lca|lc|lh|lig|dpge|poupan[cç]a|conta)\b/i;

/** CRI, CRA, debêntures e Tesouro com cupom em geral pagam juros e/ou amortizam ao longo do prazo. */
export const COUPON_PAYERS = /\b(cri|cra|deb|debenture|debênture|ntn-?b|ntn-?f|bond)\b/i;

export interface AssetMetrics {
  applied: number | null;
  market: number;
  gross: number;
  taxEstimate: number;
  heldDays: number | null;
  /** Juros/rendimentos e amortizações que já caíram na conta (desde o início do extrato). */
  received: { interest: number; amortization: number; complete: boolean; since: string | null } | null;
  /** Ganho desde a compra: valor bruto de hoje + o que já foi pago na conta − aplicado. */
  gain: number | null;
  totalPct: number | null;
  annualPct: number | null;
  /** CDI no mesmo período, em %, e o retorno bruto como % do CDI. */
  cdiPct: number | null;
  pctOfCdi: number | null;
  /** Por que a comparação com o CDI ficou de fora, quando ficou. */
  cdiNote: string | null;
  /** Papel que costuma pagar juros/amortizar: o valor de hoje não inclui o que já caiu na conta. */
  paysCoupons: boolean;
  /** O que o mesmo dinheiro teria virado a 100% do CDI. */
  atCdi: number | null;
  daysToMaturity: number | null;
  portfolioPct: number;
  issuer: { name: string; total: number; pct: number; count: number; fgcTotal: number | null } | null;
  taxed: boolean | null;
}

export function assetMetrics(i: Investment, all: Investment[], cdiIndex: [string, number][], today: string, rec?: ReceivedSummary): AssetMetrics {
  const market = i.balance;
  const gross = Math.max(i.gross ?? market, market);
  const cost = i.amountOriginal && i.amountOriginal > 0 ? i.amountOriginal : i.costBasis && i.costBasis > 0 ? i.costBasis : null;
  const applied = cost;
  const bought = i.purchaseDate ?? i.costDate ?? null;
  const heldDays = bought ? days(bought, today) : null;
  // Só juros/rendimentos entram no ganho. A amortização devolve principal e a corretora já abate do valor aplicado
  // que informa (o custo passa a ser o que sobrou), então somá-la contaria o mesmo dinheiro duas vezes.
  const paid = rec ? rec.interest : 0;
  const end = gross + paid;
  const gain = applied ? end - applied : null;
  const totalPct = applied ? (end / applied - 1) * 100 : null;
  const annualPct = applied && heldDays && heldDays >= 180 && end > 0 ? ((end / applied) ** (365 / heldDays) - 1) * 100 : null;
  // Só CDB/LCI/LCA/RDB pagam tudo no vencimento com certeza; debêntures, CRI, CRA e Tesouro podem pagar juros ou amortizar.
  const fixedIncome = i.assetClass === 'Renda fixa' || i.assetClass === 'Tesouro Direto';
  const paysCoupons = COUPON_PAYERS.test(i.name) || (fixedIncome && !FGC_ELIGIBLE.test(i.name));
  const cdiPct = bought && i.currency !== 'USD' ? cdiBetween(cdiIndex, bought, today) : null;
  let cdiNote: string | null = null;
  const fullHistory = !!rec?.complete;
  if (cdiPct !== null && paysCoupons && !fullHistory) cdiNote = (rec?.since ? `Este papel paga juros ou amortiza e o extrato só começa em ${rec.since.split('-').reverse().join('/')}: os pagamentos de antes não entram, então a comparação com o CDI não seria justa.` : 'Este tipo de papel costuma pagar juros ou amortizar: o valor de hoje não inclui o que já caiu na conta, então a comparação com o CDI não seria justa.');
  else if (cdiPct !== null && heldDays !== null && heldDays < 180) cdiNote = 'Comprado há menos de 6 meses: a oscilação do preço de mercado ainda pesa mais que o rendimento.';
  const pctOfCdi = !cdiNote && cdiPct !== null && totalPct !== null && cdiPct > 0.5 ? (totalPct / cdiPct) * 100 : null;
  const atCdi = cdiPct !== null && applied ? applied * (1 + cdiPct / 100) : null;
  const active = all.filter((x) => x.status !== 'withdrawn');
  const total = active.reduce((s, x) => s + x.balance, 0);
  const prof = issuerProfile(i);
  let issuer: AssetMetrics['issuer'] = null;
  if (prof) {
    const same = active.filter((x) => issuerProfile(x)?.id === prof.id);
    const sum = same.reduce((s, x) => s + x.balance, 0);
    const fgc = prof.fgc ? same.filter((x) => FGC_ELIGIBLE.test(x.name)).reduce((s, x) => s + Math.max(x.gross ?? x.balance, x.balance), 0) : null;
    issuer = { name: prof.issuer, total: sum, pct: total > 0 ? (sum / total) * 100 : 0, count: same.length, fgcTotal: fgc };
  }
  return {
    applied,
    market,
    gross,
    taxEstimate: Math.max(0, gross - market),
    heldDays,
    gain,
    totalPct,
    annualPct,
    cdiPct,
    pctOfCdi,
    atCdi: cdiNote ? null : atCdi,
    cdiNote,
    paysCoupons: paysCoupons && !fullHistory,
    received: rec && rec.interest + rec.amortization > 0.5 ? { interest: rec.interest, amortization: rec.amortization, complete: rec.complete, since: rec.since } : null,
    daysToMaturity: i.dueDate ? days(today, i.dueDate) : null,
    portfolioPct: total > 0 ? (market / total) * 100 : 0,
    issuer,
    taxed: i.gross != null ? i.gross - i.balance > 1 : null,
  };
}
