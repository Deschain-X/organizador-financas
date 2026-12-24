// Rentabilidade da carteira mês a mês, com o que já foi resgatado ou venceu: ganho do mês ÷ dinheiro que estava aplicado.
import type { Investment, Transaction } from './types';
import { addMonths, monthOf } from './analysis';
import { fundFlows, investmentValueAt, monthEnd } from './history';
import { receivedByInvestment } from './income';
import { cdiAt } from './report';

export interface MonthReturn {
  month: string;
  gain: number;
  base: number;
  pct: number;
  cdiPct: number | null;
  /** real: valores gravados pelo app no começo e no fim do mês. estimado: caminho reconstruído entre compra e hoje. */
  source: 'real' | 'estimado';
}

export interface ReturnsInput {
  today: string;
  investments: Investment[];
  withdrawn: Investment[];
  transactions: Transaction[];
  closes?: Record<string, Record<string, number>>;
  cdiIndex: [string, number][];
  /** Valor gravado de cada aplicação no dia: data → id → valor. */
  recorded?: Record<string, Record<string, number>>;
  months?: number;
}

export function monthlyReturns(input: ReturnsInput): MonthReturn[] {
  const { today, closes, cdiIndex, transactions, recorded = {} } = input;
  const all = [...input.investments, ...input.withdrawn].filter((i) => i.currency !== 'USD' || i.purchaseDate);
  const received = receivedByInvestment(input.investments, transactions);
  const flows = fundFlows(transactions, all);
  const since = transactions.reduce<string | null>((m, t) => (!m || t.date < m ? t.date : m), null);
  const n = input.months ?? 12;
  const out: MonthReturn[] = [];
  for (let k = n - 1; k >= 0; k--) {
    const month = addMonths(monthOf(today), -k);
    const from = monthEnd(addMonths(month, -1));
    const to = k === 0 ? today : monthEnd(month);
    if (to <= from || (since && month < monthOf(since))) continue;
    const a = recorded[from];
    const b = k === 0 ? undefined : recorded[to];
    const real = !!a && (k === 0 || !!b);
    let gain = 0;
    let base = 0;
    for (const i of all) {
      const at = (d: string, rec?: Record<string, number>) => (real && rec ? rec[i.id] ?? 0 : investmentValueAt(i, d, today, i.code ? closes?.[i.code] : undefined));
      const start = i.purchaseDate && i.purchaseDate > from ? 0 : at(from, a);
      const out_ = i.status === 'withdrawn' && i.withdrawnDate && i.withdrawnDate > from && i.withdrawnDate <= to ? i.withdrawnAmount ?? 0 : 0;
      const end = i.status === 'withdrawn' && i.withdrawnDate && i.withdrawnDate <= to ? 0 : k === 0 ? (i.status === 'withdrawn' ? 0 : i.balance) : at(to, b);
      const bought = i.purchaseDate && i.purchaseDate > from && i.purchaseDate <= to ? i.amountOriginal ?? end : 0;
      if (start <= 0 && bought <= 0) continue;
      // Saiu da carteira sem o banco dizer quando ou por quanto: fora da conta, para não virar prejuízo falso.
      if (end <= 0 && out_ <= 0) continue;
      const paid = (received.get(i.id)?.payments ?? []).filter((x) => x.date > from && x.date <= to && (x.kind === 'juros' || real)).reduce((s, x) => s + x.amount, 0);
      gain += end + out_ + paid - start - bought;
      base += start + bought;
    }
    // Aportes e resgates parciais em fundos só aparecem no extrato: com valores gravados, saem do ganho.
    if (real) for (const t of flows) if (t.date > from && t.date <= to) { gain += t.amount; if (t.amount < 0) base -= t.amount; }
    if (base <= 0) continue;
    const c0 = cdiAt(cdiIndex, from);
    const c1 = cdiAt(cdiIndex, to);
    out.push({ month, gain, base, pct: (gain / base) * 100, cdiPct: c0 && c1 ? (c1 / c0 - 1) * 100 : null, source: real ? 'real' : 'estimado' });
  }
  return out;
}

/** Junta os meses: rentabilidade composta e o CDI no mesmo período. */
export function compound(rows: MonthReturn[]) {
  const pct = (rows.reduce((f, r) => f * (1 + r.pct / 100), 1) - 1) * 100;
  const known = rows.every((r) => r.cdiPct !== null);
  const cdi = known && rows.length ? (rows.reduce((f, r) => f * (1 + r.cdiPct! / 100), 1) - 1) * 100 : null;
  return { pct, cdi, gain: rows.reduce((s, r) => s + r.gain, 0), pctOfCdi: cdi && cdi > 0.05 ? (pct / cdi) * 100 : null };
}
