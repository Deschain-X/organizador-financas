// Projeção das parcelas de um financiamento no sistema SAC (o da Caixa): a amortização é fixa (saldo ÷ meses restantes)
// e o resto da parcela (juros + seguros + taxa) acompanha o saldo devedor, então a parcela cai um pouco todo mês.
// Premissa: a parte "juros + seguros" é proporcional ao saldo, calibrada pela parcela de hoje. Não inclui a TR
// (que corrige o saldo e pode subir um pouco as parcelas) nem amortizações extras.
import type { Liability } from './types';
import { addMonths } from './analysis';

export interface LoanRow { month: string; n: number; payment: number; amortization: number; interest: number; balanceAfter: number }

export function sacSchedule(l: Liability, startMonth: string): LoanRow[] | null {
  const n = l.remainingInstallments ?? 0;
  const p0 = l.installment ?? 0;
  const b0 = l.outstanding;
  if (!(n > 0) || !(p0 > 0) || !(b0 > 0)) return null;
  const amort = b0 / n;
  const rate = Math.max(0, (p0 - amort) / b0);
  const rows: LoanRow[] = [];
  let b = b0;
  for (let k = 0; k < n; k++) {
    const interest = rate * b;
    b = Math.max(0, b - amort);
    rows.push({ month: addMonths(startMonth, k), n: k + 1, payment: amort + interest, amortization: amort, interest, balanceAfter: b });
  }
  return rows;
}

/** Taxa mensal implícita (juros + seguros sobre o saldo) e equivalente ao ano. */
export function impliedRate(l: Liability) {
  const n = l.remainingInstallments ?? 0;
  if (!(n > 0) || !l.installment || !(l.outstanding > 0)) return null;
  const m = (l.installment - l.outstanding / n) / l.outstanding;
  return { monthly: m * 100, annual: ((1 + m) ** 12 - 1) * 100 };
}
