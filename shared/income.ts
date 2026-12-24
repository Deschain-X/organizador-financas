// O que cada aplicação já pagou na conta: juros, cupons, rendimentos de fundo, dividendos e amortizações.
// Liga o crédito ao ativo pelo código do título na descrição (ex.: "Pgto Juros CRA022001E2 ..."),
// pelo vencimento do Tesouro ("NTN-B MAI/2033") ou pelo nome do fundo ("RENDIMENTO ... BGR").
import type { Investment, Transaction } from './types';

export type PaymentKind = 'juros' | 'amortizacao';

export interface Payment {
  date: string;
  description: string;
  amount: number;
  kind: PaymentKind;
}

export interface ReceivedSummary {
  interest: number;
  amortization: number;
  payments: Payment[];
  /** Primeira data com extrato disponível: pagamentos anteriores não aparecem. */
  since: string | null;
  /** O extrato cobre todo o tempo desde a compra. */
  complete: boolean;
  /** Quanto saiu da conta na compra (débito "COMPRA <código>"), com ágio e juros comprados: o custo de verdade. */
  paid: number | null;
}

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const INCOME = /\b(juros|cupom|rendimento|dividend|provento|jcp|premio)/;
const AMORT = /amortiza/;
const SKIP = /rendimento automatico|cashback/;
const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
// Palavras que não identificam um fundo.
const STOP = new Set(['fundo', 'fundos', 'fii', 'fip', 'fic', 'fim', 'fif', 'feeder', 'renda', 'fixa', 'credito', 'privado', 'cotas', 'cota', 'investimento', 'investimentos', 'multimercado', 'imobiliario', 'classe', 'subclasse', 'senior', 'responsabilidade', 'limitada', 'ltda', 'das', 'dos', 'em', 'de', 'do', 'da', 'e', 'cp', 'ie', 'fiagro', 'infra', 'participacoes', 'energia']);

function nameTokens(name: string): string[] {
  return norm(name).split(/[^a-z0-9]+/).filter((t) => t.length >= 3 && !STOP.has(t) && !/^\d+$/.test(t));
}

/** Quais aplicações um crédito paga (pode ser mais de uma com o mesmo código). */
export function matchPayment(desc: string, investments: Investment[]): Investment[] {
  const d = norm(desc);
  const byRef = investments.filter((i) => i.ref && i.ref.length >= 5 && d.includes(norm(i.ref)));
  if (byRef.length) return byRef;
  const ntn = d.match(/ntn-?b[\s|\-]*([a-z]{3})\/(\d{4})/);
  if (ntn) {
    const ym = `${ntn[2]}-${String(MONTHS.indexOf(ntn[1]) + 1).padStart(2, '0')}`;
    return investments.filter((i) => i.dueDate?.startsWith(ym) && /ntn|tesouro|ipca/i.test(`${i.name} ${i.id}`));
  }
  if (/fundo|fii|fip|rendimento|dividend/.test(d)) {
    const funds = investments.filter((i) => i.assetClass === 'Fundos' || i.assetClass === 'FIIs' || /\b(fii|fip|fundo)\b/i.test(i.name));
    const words = new Set(d.split(/[^a-z0-9]+/));
    return funds.filter((i) => nameTokens(i.name).slice(0, 3).some((t) => words.has(t)));
  }
  return [];
}

/** Pagamentos recebidos por aplicação (id → resumo), divididos entre posições do mesmo título pelo valor de hoje. */
export function receivedByInvestment(investments: Investment[], transactions: Transaction[]): Map<string, ReceivedSummary> {
  const out = new Map<string, ReceivedSummary>();
  const active = investments.filter((i) => i.status !== 'withdrawn');
  const since = transactions.reduce<string | null>((m, t) => (!m || t.date < m ? t.date : m), null);
  for (const i of active) {
    out.set(i.id, { interest: 0, amortization: 0, payments: [], since, complete: !!since && !!(i.purchaseDate ?? i.costDate) && (i.purchaseDate ?? i.costDate)! >= since, paid: null });
  }
  for (const t of transactions) {
    if (t.amount < 0) {
      // Compra do título pelo código: só quando o código é de uma posição só (lotes iguais não dá para separar).
      if (!/\b(compra|aplicacao)\b/.test(norm(t.description))) continue;
      const byRef = active.filter((i) => i.ref && i.ref.length >= 5 && norm(t.description).includes(norm(i.ref)));
      if (byRef.length !== 1) continue;
      const r = out.get(byRef[0].id)!;
      r.paid = (r.paid ?? 0) - t.amount;
      continue;
    }
    if (t.amount === 0) continue;
    const d = norm(t.description);
    if (SKIP.test(d)) continue;
    const kind: PaymentKind | null = AMORT.test(d) ? 'amortizacao' : INCOME.test(d) ? 'juros' : null;
    if (!kind) continue;
    const targets = matchPayment(t.description, active).filter((i) => !(i.purchaseDate ?? i.costDate) || t.date >= (i.purchaseDate ?? i.costDate)!);
    if (!targets.length) continue;
    const weight = targets.reduce((s, i) => s + Math.max(i.balance, 1), 0);
    for (const i of targets) {
      const share = (t.amount * Math.max(i.balance, 1)) / weight;
      const r = out.get(i.id)!;
      if (kind === 'juros') r.interest += share;
      else r.amortization += share;
      r.payments.push({ date: t.date, description: t.description, amount: share, kind });
    }
  }
  for (const r of out.values()) r.payments.sort((a, b) => b.date.localeCompare(a.date));
  return out;
}
