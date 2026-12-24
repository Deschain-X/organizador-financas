// Ganhos contra custo de vida no mesmo período: a sobra do trabalho fica separada do rendimento das aplicações.
import type { Dashboard } from './types';
import { INVESTMENT_INCOME, normalize } from './categorize';
import { addMonths, isSpending, monthOf } from './analysis';

export interface YearBalance {
  /** Meses fechados com extrato, usados tanto nos ganhos quanto no custo. */
  months: string[];
  salary: number;
  visits: number;
  work: number;
  spend: number;
  /** Trabalho − gastos, no período. */
  surplus: number;
  surplusRate: number | null;
  /** Juros, cupons e dividendos que caíram na conta no período. */
  interest: number;
  /** Rendimento da carteira que não caiu na conta (12 meses). */
  accrued: number;
}

export function yearBalance(d: Pick<Dashboard, 'recentTransactions' | 'month' | 'portfolioEarnings'>): YearBalance {
  const months = Array.from({ length: 12 }, (_, i) => addMonths(d.month, i - 12)).filter((m) => d.recentTransactions.some((t) => !t.id.startsWith('fixed:') && monthOf(t.date) === m));
  const set = new Set(months);
  const y: YearBalance = { months, salary: 0, visits: 0, work: 0, spend: 0, surplus: 0, surplusRate: null, interest: 0, accrued: d.portfolioEarnings?.accrued ?? 0 };
  for (const t of d.recentTransactions) {
    if (!set.has(monthOf(t.date))) continue;
    if (isSpending(t)) y.spend -= t.amount;
    else if (t.category === 'Atendimentos') y.visits += t.amount;
    else if (t.category === 'Salário e renda') {
      if (INVESTMENT_INCOME.test(normalize(t.description))) y.interest += t.amount;
      else y.salary += t.amount;
    }
  }
  y.work = y.salary + y.visits;
  y.surplus = y.work - y.spend;
  y.surplusRate = y.work > 0 ? y.surplus / y.work : null;
  return y;
}
