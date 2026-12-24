// Números da ficha de cada ativo: desempenho desde a compra, comparação com o CDI do mesmo período,
// IR estimado, prazo, peso na carteira e exposição ao mesmo emissor (inclusive o limite do FGC).
// Só fatos e contas; nenhuma recomendação.
import type { Investment } from './types';
import { issuerProfile } from './asset-reports';
import type { Model, Position } from './model';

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
  curve: number;
  /** Valor no modo escolhido (a mercado ou na curva). */
  value: number;
  taxEstimate: number;
  heldDays: number | null;
  /** Juros/rendimentos e amortizações que já caíram na conta (desde o início do extrato). */
  received: { interest: number; amortization: number; complete: boolean; since: string | null } | null;
  /** Ganho desde a compra, no modo escolhido: valor bruto + juros recebidos − aplicado. */
  gain: number | null;
  totalPct: number | null;
  annualPct: number | null;
  /** CDI no mesmo período, em %, e o retorno bruto como % do CDI. */
  cdiPct: number | null;
  pctOfCdi: number | null;
  /** Por que a comparação com o CDI ficou de fora, quando ficou. */
  cdiNote: string | null;
  /** Papel que paga juros/amortiza e cujo extrato não cobre todo o período. */
  paysCoupons: boolean;
  /** O que o mesmo dinheiro teria virado a 100% do CDI. */
  atCdi: number | null;
  daysToMaturity: number | null;
  portfolioPct: number;
  issuer: { name: string; total: number; pct: number; count: number; fgcTotal: number | null } | null;
  taxed: boolean | null;
}

/** Só CDB/LCI/LCA/RDB pagam tudo no vencimento; debêntures, CRI, CRA, Tesouro com cupom e FIIs pagam pelo caminho. */
export function paysAlongTheWay(i: Investment): boolean {
  const fixedIncome = i.assetClass === 'Renda fixa' || i.assetClass === 'Tesouro Direto';
  return COUPON_PAYERS.test(i.name) || i.assetClass === 'FIIs' || /\b(fii|fip)\b/i.test(i.name) || (fixedIncome && !FGC_ELIGIBLE.test(i.name) && !/tesouro selic|\blft\b|\bltn\b|prefixado/i.test(i.name));
}

/** Números da ficha, lidos da posição da base única (shared/model.ts). */
export function assetMetrics(p: Position, model: Model, cdiIndex: [string, number][]): AssetMetrics {
  const i = p.inv;
  const today = model.today;
  const rec = p.received;
  const pays = paysAlongTheWay(i) && i.assetClass !== 'Fundos' && !p.gainEstimated;
  const fullHistory = rec.complete;
  const cdiPct = p.boughtOn && i.currency !== 'USD' ? cdiBetween(cdiIndex, p.boughtOn, today) : null;
  let cdiNote: string | null = null;
  if (cdiPct !== null && pays && !fullHistory)
    cdiNote = rec.since
      ? `Este papel paga juros ou amortiza e o extrato só começa em ${rec.since.split('-').reverse().join('/')}: os pagamentos de antes não entram, então a comparação com o CDI não seria justa.`
      : 'Este tipo de papel costuma pagar juros ou amortizar: o valor de hoje não inclui o que já caiu na conta, então a comparação com o CDI não seria justa.';
  else if (cdiPct !== null && p.heldDays !== null && p.heldDays < 180) cdiNote = 'Comprado há menos de 6 meses: a oscilação do preço de mercado ainda pesa mais que o rendimento.';
  const pctOfCdi = !cdiNote && cdiPct !== null && p.gainPct !== null && cdiPct > 0.5 ? (p.gainPct / cdiPct) * 100 : null;
  const atCdi = !cdiNote && cdiPct !== null && p.cost ? p.cost * (1 + cdiPct / 100) : null;
  const total = model.invested.value;
  const prof = issuerProfile(i);
  let issuer: AssetMetrics['issuer'] = null;
  if (prof) {
    const same = model.positions.filter((x) => issuerProfile(x.inv)?.id === prof.id);
    const sum = same.reduce((s, x) => s + x.value, 0);
    // O FGC cobre o valor bruto atualizado (principal + juros), independente do modo de avaliação.
    const fgc = prof.fgc ? same.filter((x) => FGC_ELIGIBLE.test(x.inv.name)).reduce((s, x) => s + x.gross, 0) : null;
    issuer = { name: prof.issuer, total: sum, pct: total > 0 ? (sum / total) * 100 : 0, count: same.length, fgcTotal: fgc };
  }
  return {
    applied: p.cost,
    market: p.market,
    gross: p.gross,
    curve: p.curve,
    value: p.value,
    taxEstimate: Math.max(0, p.gross - p.market),
    heldDays: p.heldDays,
    gain: p.gain,
    totalPct: p.gainPct,
    annualPct: p.annualPct,
    cdiPct,
    pctOfCdi,
    atCdi,
    cdiNote,
    paysCoupons: pays && !fullHistory,
    received: rec.interest + rec.amortization > 0.5 ? { interest: rec.interest, amortization: rec.amortization, complete: rec.complete, since: rec.since } : null,
    daysToMaturity: i.dueDate ? days(today, i.dueDate) : null,
    portfolioPct: total > 0 ? (p.value / total) * 100 : 0,
    issuer,
    taxed: i.gross != null ? i.gross - i.balance > 1 : null,
  };
}
