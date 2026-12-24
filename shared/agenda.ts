// Agenda de caixa dos próximos 12 meses: o que já se sabe que entra (juros, aluguéis, vencimentos) e o que já está
// comprometido (faturas, parcelas de compras, financiamento e gastos fixos). Não inclui salário nem os gastos do dia a dia.
import type { Dashboard, Transaction } from './types';
import type { Position } from './model';
import { addMonths, isSpending, monthOf } from './analysis';
import { maturityProjection } from './history';
import { sacSchedule } from './loans';
import { paysAlongTheWay } from './report';

export type CashKind = 'juros' | 'vencimento' | 'fatura' | 'parcelas' | 'financiamento' | 'fixo';
export interface CashEvent { date: string; kind: CashKind; label: string; amount: number; estimated: boolean }
export interface CashMonth { month: string; in: number; out: number; events: CashEvent[] }

const DAY = 86_400_000;
const daysIn = (m: string) => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo, 0)).getUTCDate(); };
const onDay = (month: string, day: number) => `${month}-${String(Math.min(Math.max(1, day), daysIn(month))).padStart(2, '0')}`;

export interface FutureInstallment { month: string; accountId: string; description: string; amount: number; n: number | null; of: number | null }

/** Parcelas de compras no cartão que ainda vão entrar nas próximas faturas, a partir da última parcela vista de cada compra. */
export function futureInstallments(transactions: Transaction[], today: string): FutureInstallment[] {
  const now = monthOf(today);
  const buys = new Map<string, { t: Transaction; n: number; of: number; base: string }>();
  const planned: Transaction[] = [];
  for (const t of transactions) {
    if (t.amount >= 0 || !isSpending(t)) continue;
    const m = t.description.match(/^(.*?)\s*\(parcela (\d+)\/(\d+)\)/i);
    if (m) {
      const key = `${t.accountId}|${m[1]}|${m[3]}|${Math.round(t.amount)}`;
      const prev = buys.get(key);
      const n = Number(m[2]);
      if (!prev || n > prev.n) buys.set(key, { t, n, of: Number(m[3]), base: m[1] });
    } else if (/\(parcela prevista\)/i.test(t.description) && monthOf(t.date) > now) planned.push(t);
  }
  const out: FutureInstallment[] = [];
  for (const { t, n, of, base } of buys.values()) {
    for (let k = n; k <= of; k++) {
      const month = addMonths(monthOf(t.date), k - n);
      if (month > now) out.push({ month, accountId: t.accountId, description: base, amount: -t.amount, n: k, of });
    }
  }
  for (const t of planned) {
    const base = t.description.replace(/\s*\(parcela prevista\)/i, '');
    if (!out.some((x) => x.month === monthOf(t.date) && x.accountId === t.accountId && x.description === base))
      out.push({ month: monthOf(t.date), accountId: t.accountId, description: base, amount: -t.amount, n: null, of: null });
  }
  return out.sort((a, b) => a.month.localeCompare(b.month) || b.amount - a.amount);
}

/** De quantos em quantos meses a aplicação paga, pelos pagamentos vistos no extrato (1, 3, 6 ou 12). */
export function paymentCadence(p: Position): number | null {
  const dates = [...new Set(p.received.payments.filter((x) => x.kind === 'juros').map((x) => x.date))].sort();
  if (!dates.length) return null;
  if (dates.length === 1) return p.inv.dueDate ? 6 : 1;
  const gaps = dates.slice(1).map((d, i) => (Date.parse(d) - Date.parse(dates[i])) / DAY).sort((a, b) => a - b);
  const g = gaps[Math.floor(gaps.length / 2)];
  return g <= 45 ? 1 : g <= 135 ? 3 : g <= 250 ? 6 : 12;
}

type Input = Pick<Dashboard, 'cards' | 'liabilities' | 'fixedExpenses' | 'recentTransactions' | 'rates'>;

export function cashAgenda(data: Input, positions: Position[], today: string, months = 12): { months: CashMonth[]; noForecast: number } {
  const start = monthOf(today);
  const list = Array.from({ length: months }, (_, i) => addMonths(start, i));
  const last = list[list.length - 1];
  const events: CashEvent[] = [];
  const add = (e: CashEvent) => { if (e.date >= today && monthOf(e.date) <= last && Math.abs(e.amount) >= 1) events.push(e); };

  let noForecast = 0;
  for (const p of positions) {
    const i = p.inv;
    if (p.matured) continue;
    const name = i.code ?? i.name;
    if (i.dueDate && monthOf(i.dueDate) <= last) {
      const at = maturityProjection(i, today, data.rates)?.net;
      add({ date: i.dueDate, kind: 'vencimento', label: name, amount: at ?? p.market, estimated: true });
    }
    const paid = p.received.payments.filter((x) => x.kind === 'juros');
    const step = paymentCadence(p);
    if (step === null) { if (paysAlongTheWay(i)) noForecast++; continue; }
    const byDate = new Map<string, number>();
    for (const x of paid) byDate.set(x.date, (byDate.get(x.date) ?? 0) + x.amount);
    const recent = [...byDate.entries()].sort((a, b) => b[0].localeCompare(a[0])).slice(0, 3);
    const amount = recent.reduce((s, x) => s + x[1], 0) / recent.length;
    const [lastDate] = recent[0];
    // Pagamento muito antigo para a cadência: a aplicação parou de pagar, não dá para prever.
    if ((Date.parse(today) - Date.parse(lastDate)) / DAY > step * 31 + 45) { noForecast++; continue; }
    for (let m = addMonths(monthOf(lastDate), step); m <= last; m = addMonths(m, step)) {
      const date = onDay(m, Number(lastDate.slice(8, 10)));
      if (i.dueDate && date > i.dueDate) break;
      add({ date, kind: 'juros', label: name, amount, estimated: true });
    }
  }

  for (const c of data.cards) {
    if (c.dueDate && c.dueDate >= today && c.openBill > 0) add({ date: c.dueDate, kind: 'fatura', label: `Fatura ${c.institution}`, amount: -c.openBill, estimated: false });
  }
  const dueDay = new Map(data.cards.map((c) => [c.id, c.dueDate ? Number(c.dueDate.slice(8, 10)) : 10]));
  const inst = new Map<string, number>();
  for (const f of futureInstallments(data.recentTransactions, today)) {
    // A fatura em aberto já traz as parcelas dela.
    const card = data.cards.find((c) => c.id === f.accountId);
    if (card?.dueDate && card.openBill > 0 && f.month <= monthOf(card.dueDate)) continue;
    const k = `${f.month}|${f.accountId}`;
    inst.set(k, (inst.get(k) ?? 0) + f.amount);
  }
  for (const [k, v] of inst) {
    const [month, id] = k.split('|');
    add({ date: onDay(month, dueDay.get(id) ?? 10), kind: 'parcelas', label: `Compras parceladas ${data.cards.find((c) => c.id === id)?.institution ?? ''}`.trim(), amount: -v, estimated: false });
  }

  // O financiamento costuma estar também nos gastos fixos: entra uma vez só, com a parcela que cai mês a mês.
  const fixed = [...data.fixedExpenses];
  for (const l of data.liabilities) {
    if (!l.installment) continue;
    const twin = fixed.findIndex((f) => Math.abs(f.amount - l.installment!) <= l.installment! * 0.05);
    const day = twin >= 0 ? fixed[twin].day : 10;
    if (twin >= 0) fixed.splice(twin, 1);
    const rows = sacSchedule(l, start);
    list.forEach((m, k) => { const v = rows ? rows[k]?.payment : l.installment; if (v) add({ date: onDay(m, day), kind: 'financiamento', label: l.name, amount: -v, estimated: true }); });
  }
  for (const f of fixed) for (const m of list) if (m >= f.since) add({ date: onDay(m, f.day), kind: 'fixo', label: f.description, amount: -f.amount, estimated: false });

  events.sort((a, b) => a.date.localeCompare(b.date) || b.amount - a.amount);
  return {
    noForecast,
    months: list.map((month) => {
      const ev = events.filter((e) => monthOf(e.date) === month);
      return { month, in: ev.filter((e) => e.amount > 0).reduce((s, e) => s + e.amount, 0), out: ev.filter((e) => e.amount < 0).reduce((s, e) => s - e.amount, 0), events: ev };
    }),
  };
}
