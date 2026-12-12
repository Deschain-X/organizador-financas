import { addMonths, isSpending, monthOf } from './analysis';
import { normalize } from './categorize';
import type { Account, CardBill, CardSummary, Investment, Liability, NetWorthMonth, Transaction } from './types';

const fmt = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
const DAY = 86_400_000;
const days = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / DAY;

/** Último dia do mês (YYYY-MM-DD). */
export function monthEnd(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

/** Taxa do título em texto: "110% do CDI", "IPCA + 6,5% a.a.", "12,3% a.a. (pré)", "18,2% em 12 meses". */
export function rateLabel(i: Pick<Investment, 'rateType' | 'rate' | 'fixedRate' | 'twelveMonthRate'>): string | null {
  const type = i.rateType?.toUpperCase() ?? null;
  const rate = i.rate ?? null;
  const fixed = i.fixedRate ?? null;
  if (type === 'CDI' || type === 'SELIC') {
    const name = type === 'CDI' ? 'CDI' : 'Selic';
    if (fixed && (rate === null || rate === 100)) return `${name} + ${fmt(fixed)}% a.a.`;
    return `${fmt(rate ?? 100)}% do ${name}`;
  }
  if (type) {
    if (fixed) return `${type} + ${fmt(fixed)}% a.a.`;
    if (rate && rate !== 100) return `${fmt(rate)}% do ${type}`;
    return type;
  }
  if (fixed) return `${fmt(fixed)}% a.a. (pré)`;
  if (rate) return `${fmt(rate)}% a.a.`;
  if (i.twelveMonthRate !== null && i.twelveMonthRate !== undefined) return `${fmt(i.twelveMonthRate)}% em 12 meses`;
  return null;
}

/** Ganho desde a compra: em reais, em % e anualizado (quando há data). */
export function investmentGain(i: Investment, today: string) {
  const orig = i.amountOriginal;
  if (!orig || orig <= 0) return null;
  const gain = i.balance - orig;
  const total = (i.balance / orig - 1) * 100;
  const d = i.purchaseDate ? days(i.purchaseDate, today) : 0;
  const annual = d >= 60 && i.balance > 0 ? ((i.balance / orig) ** (365 / d) - 1) * 100 : null;
  return { gain, totalPct: total, annualPct: annual };
}

/**
 * Valor estimado de uma aplicação numa data passada.
 * - Comprada depois da data: 0 (o dinheiro ainda estava na conta).
 * - Com valor aplicado e data de compra: cresce em ritmo constante do aplicado até o valor de hoje (ou do resgate).
 * - Fundos sem valor aplicado: desconta a rentabilidade dos últimos 12 meses.
 * - Ações/FIIs com fechamento mensal conhecido: quantidade × fechamento.
 */
export function investmentValueAt(i: Investment, date: string, today: string, closes?: Record<string, number>): number {
  if (i.purchaseDate && i.purchaseDate > date) return 0;
  const withdrawn = i.status === 'withdrawn';
  if (withdrawn) {
    if (!i.withdrawnDate || date >= i.withdrawnDate) return 0;
  }
  const endDate = withdrawn ? i.withdrawnDate! : today;
  const endValue = withdrawn ? i.withdrawnAmount ?? 0 : i.balance;
  if (date >= endDate) return endValue;

  const close = i.code && i.quantity ? closes?.[monthOf(date)] : undefined;
  if (close) return i.quantity! * close;

  const orig = i.amountOriginal;
  if (orig && orig > 0 && endValue > 0 && i.purchaseDate) {
    const total = days(i.purchaseDate, endDate);
    if (total <= 0) return endValue;
    return orig * (endValue / orig) ** (days(i.purchaseDate, date) / total);
  }
  const r = i.twelveMonthRate;
  if (r !== null && r !== undefined && r > -100) return endValue / (1 + r / 100) ** (days(date, endDate) / 365);
  return endValue;
}

export interface HistoryInput {
  today: string;
  accounts: Account[];
  investments: Investment[];
  withdrawn: Investment[];
  liabilities: Liability[];
  transactions: Transaction[];
  /** Fechamento mensal por ticker: { PETR4: { '2026-01': 30.1, ... } } */
  closes?: Record<string, Record<string, number>>;
  months?: number;
}

/**
 * Patrimônio no fim de cada mês, reconstruído de trás para frente a partir de hoje:
 * saldo das contas menos os lançamentos posteriores, fatura do cartão idem, aplicações pela estimativa acima.
 * Bens e financiamentos ficam com o valor atual (não há histórico deles).
 */
export function netWorthByMonth(input: HistoryInput): NetWorthMonth[] {
  const { today, accounts, liabilities, transactions } = input;
  const n = input.months ?? 12;
  const current = monthOf(today);
  const allInv = [...input.investments, ...input.withdrawn];
  const flows = fundFlows(transactions, allInv);
  const property = accounts.filter((a) => a.kind === 'bem').reduce((s, a) => s + a.balance, 0);
  const loans = liabilities.reduce((s, l) => s + l.outstanding, 0);

  const rows: NetWorthMonth[] = [];
  for (let k = n - 1; k >= 0; k--) {
    const month = addMonths(current, -k);
    const end = k === 0 ? today : monthEnd(month);
    // Lançamentos depois do fim do mês, somados por conta.
    const after = new Map<string, number>();
    for (const t of transactions) if (t.date > end) after.set(t.accountId, (after.get(t.accountId) ?? 0) + t.amount);

    let cash = 0;
    let cardDebt = 0;
    for (const a of accounts) {
      const later = after.get(a.id) ?? 0;
      if (a.kind === 'conta' || a.kind === 'poupanca') cash += a.balance - later;
      // Compras no cartão são negativas: a fatura de antes = fatura de hoje + compras/pagamentos depois.
      else if (a.kind === 'cartao') cardDebt += Math.max(0, a.balance + later);
    }
    const invested =
      allInv.reduce((s, i) => s + investmentValueAt(i, end, today, i.code ? input.closes?.[i.code] : undefined), 0) +
      flows.filter((t) => t.date > end).reduce((s, t) => s + t.amount, 0);
    const assets = cash + invested + property;
    const totalLiab = cardDebt + loans;
    rows.push({ month, cash, invested, property, cardDebt, loans, assets, liabilities: totalLiab, netWorth: assets - totalLiab });
  }
  return rows;
}

/**
 * Movimentações de fundos que a estimativa por aplicação não cobre, para desfazer no passado:
 * - resgate de uma aplicação que o banco não lista mais (ex.: fundo zerado): antes dele o dinheiro estava aplicado;
 * - resgates e aplicações parciais em fundos sem valor de compra (o saldo de antes = saldo de hoje + resgates − aplicações).
 * Sem isso o patrimônio pareceria saltar no dia em que o dinheiro cai na conta.
 */
export function fundFlows(transactions: Transaction[], investments: Investment[]): Transaction[] {
  const named = investments.map((i) => ({ name: normalize(i.name), estimated: Boolean(i.amountOriginal && i.purchaseDate), active: i.status !== 'withdrawn' }));
  return transactions.filter((t) => {
    if (t.category !== 'Investimentos') return false;
    const d = normalize(t.description);
    const m = /^(resgate|aplicacao)\s+(.*)$/.exec(d);
    if (!m || /cashback/.test(d)) return false;
    const words = m[2].split(/[^a-z0-9]+/).filter((w) => w.length >= 3).slice(0, 2);
    if (words.length === 0) return false;
    const match = named.find((n) => words.every((w) => n.name.includes(w)));
    if (!match) return m[1] === 'resgate' && t.amount > 0;
    return match.active && !match.estimated;
  });
}

/** Resumo de cada cartão: fatura, limite, vencimento, gastos do mês e faturas anteriores. */
export function cardSummaries(accounts: Account[], bills: CardBill[], transactions: Transaction[], today: string): CardSummary[] {
  const month = monthOf(today);
  const last = addMonths(month, -1);
  return accounts
    .filter((a) => a.kind === 'cartao')
    .map((a) => {
      const spent = (m: string) =>
        transactions.filter((t) => t.accountId === a.id && monthOf(t.date) === m && isSpending(t)).reduce((s, t) => s - t.amount, 0);
      return {
        id: a.id,
        name: a.name,
        institution: a.institution,
        openBill: a.balance,
        creditLimit: a.creditLimit ?? null,
        availableLimit: a.availableLimit ?? (a.creditLimit ? Math.max(0, a.creditLimit - a.balance) : null),
        dueDate: a.dueDate ?? null,
        minimumPayment: a.minimumPayment ?? null,
        spentThisMonth: spent(month),
        spentLastMonth: spent(last),
        bills: bills
          .filter((b) => b.accountId === a.id)
          .sort((x, y) => x.dueDate.localeCompare(y.dueDate))
          .slice(-12)
          .map((b) => ({ dueDate: b.dueDate, total: b.total })),
      };
    });
}
