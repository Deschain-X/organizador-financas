// Pasta do imposto de renda: posições em 31/12, rendimentos do ano separados por tratamento e o que está no exterior.
// Organiza os números do app para conferir com os informes dos bancos; não substitui os informes.
import type { Account, Investment, Liability, Transaction } from './types';
import { receivedByInvestment } from './income';
import { investmentValueAt } from './history';
import { taxTreatment } from './tax';

export interface TaxPosition { id: string; name: string; institution: string; assetClass: string; cost: number | null; value: number; purchaseDate: string | null; foreign: boolean }
export interface TaxIncome { id: string; name: string; institution: string; kind: 'isento' | 'tributado' | 'exterior'; amount: number; note: string }
export interface TaxReport {
  year: number;
  /** Data usada nas posições: 31/12 ou hoje, se o ano ainda não acabou. */
  asOf: string;
  closed: boolean;
  /** Os valores saíram do que o app gravou naquele dia (senão, estimativa). */
  recorded: boolean;
  positions: TaxPosition[];
  accounts: { name: string; institution: string; value: number }[];
  assets: { name: string; value: number }[];
  debts: { name: string; institution: string; value: number }[];
  income: TaxIncome[];
  redeemed: { name: string; date: string; cost: number | null; amount: number; gain: number | null }[];
  statementSince: string | null;
}

/** Rendimento isento para pessoa física: LCI, LCA, CRI, CRA até 2026, debêntures incentivadas, FIIs e fundos de infraestrutura. */
function incomeKind(i: Investment): { kind: TaxIncome['kind']; note: string } {
  if (i.currency === 'USD') return { kind: 'exterior', note: 'Lei 14.754: 15% na declaração anual' };
  const t = taxTreatment(i);
  if (t === 'lei5') return { kind: 'tributado', note: 'IR de 5% na fonte (Lei 15.588/2026)' };
  if (t === 'isento') return { kind: 'isento', note: 'isento para pessoa física' };
  if (i.assetClass === 'FIIs' || /\b(fii|fiagro)\b|imobili[aá]ri/i.test(i.name)) return { kind: 'isento', note: 'aluguel de fundo imobiliário, isento em geral' };
  if (/fip-?ie|infraestrutura|\binfra\b/i.test(i.name)) return { kind: 'isento', note: 'fundo de infraestrutura, isento em geral' };
  if (/deb[eê]nture|\bdeb\b/i.test(i.name)) return { kind: 'tributado', note: 'confira no informe se é incentivada (isenta)' };
  if (i.assetClass === 'Ações') return { kind: 'isento', note: 'dividendo; juros sobre capital próprio são tributados na fonte' };
  return { kind: 'tributado', note: 'tributação exclusiva na fonte' };
}

export function taxReport(input: {
  year: number; today: string; accounts: Account[]; investments: Investment[]; withdrawn: Investment[]; liabilities: Liability[];
  transactions: Transaction[]; closes?: Record<string, Record<string, number>>; recorded?: Record<string, number> | null;
}): TaxReport {
  const { year, today, transactions, recorded } = input;
  const end = `${year}-12-31`;
  const closed = today > end;
  const asOf = closed ? end : today;
  const all = [...input.investments, ...input.withdrawn];
  const positions: TaxPosition[] = [];
  for (const i of all) {
    if (i.status === 'withdrawn' && (!i.withdrawnDate || i.withdrawnDate <= asOf)) continue;
    const bought = i.purchaseDate ?? i.costDate ?? null;
    if (bought && bought > asOf) continue;
    const value = recorded?.[i.id] ?? (closed ? investmentValueAt(i, asOf, today, i.code ? input.closes?.[i.code] : undefined) : i.balance);
    if (!(value > 0)) continue;
    positions.push({ id: i.id, name: i.code && i.code !== i.name ? `${i.code} · ${i.name}` : i.name, institution: i.custody || i.institution, assetClass: i.assetClass, cost: i.amountOriginal ?? i.costBasis ?? null, value, purchaseDate: bought, foreign: i.currency === 'USD' });
  }
  positions.sort((a, b) => a.assetClass.localeCompare(b.assetClass) || b.value - a.value);

  const after = new Map<string, number>();
  for (const t of transactions) if (t.date > asOf) after.set(t.accountId, (after.get(t.accountId) ?? 0) + t.amount);
  const cash = input.accounts.filter((a) => a.kind === 'conta' || a.kind === 'poupanca');

  const active = all.map((i) => ({ ...i, status: 'active' as const }));
  const rec = receivedByInvestment(active, transactions);
  const income: TaxIncome[] = [];
  for (const i of active) {
    const amount = (rec.get(i.id)?.payments ?? []).filter((p) => p.kind === 'juros' && p.date.startsWith(String(year))).reduce((s, p) => s + p.amount, 0);
    if (amount >= 0.01) income.push({ id: i.id, name: i.code ?? i.name, institution: i.custody || i.institution, amount, ...incomeKind(i) });
  }
  income.sort((a, b) => a.kind.localeCompare(b.kind) || b.amount - a.amount);

  return {
    year, asOf, closed, recorded: !!recorded, positions, income,
    accounts: cash.map((a) => ({ name: a.name, institution: a.institution, value: a.balance - (closed ? after.get(a.id) ?? 0 : 0) })),
    assets: input.accounts.filter((a) => a.kind === 'bem').map((a) => ({ name: a.name, value: a.balance })),
    debts: input.liabilities.map((l) => ({ name: l.name, institution: l.institution, value: l.outstanding })),
    redeemed: input.withdrawn
      .filter((i) => i.withdrawnDate?.startsWith(String(year)))
      .map((i) => ({ name: i.name, date: i.withdrawnDate!, cost: i.amountOriginal ?? null, amount: i.withdrawnAmount ?? 0, gain: i.amountOriginal ? (i.withdrawnAmount ?? 0) - i.amountOriginal : null })),
    statementSince: transactions.reduce<string | null>((m, t) => (!m || t.date < m ? t.date : m), null),
  };
}

const n = (v: number | null) => (v === null ? '' : v.toFixed(2).replace('.', ','));
const cell = (s: string) => {
  // Texto que começa com = + - @ viraria fórmula ao abrir na planilha.
  const safe = /^[=+\-@\t]/.test(s) && !/^-?[\d,]+$/.test(s) ? `'${s}` : s;
  return /[";\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
const KIND = { isento: 'Isento', tributado: 'Tributado na fonte', exterior: 'Exterior' } as const;

/** Planilha (CSV com ponto e vírgula, que o Excel em português abre direto). */
export function taxCsv(r: TaxReport): string {
  const rows: string[][] = [[`Pasta do imposto de renda ${r.year}`], [`Posições em ${r.asOf.split('-').reverse().join('/')}`], []];
  rows.push(['Aplicações'], ['Nome', 'Instituição', 'Classe', 'Custo de compra (R$)', 'Valor na data (R$)', 'Data da compra', 'No exterior']);
  for (const p of r.positions) rows.push([p.name, p.institution, p.assetClass, n(p.cost), n(p.value), p.purchaseDate?.split('-').reverse().join('/') ?? '', p.foreign ? 'sim' : 'não']);
  rows.push([], ['Saldos em conta'], ['Conta', 'Instituição', 'Saldo (R$)']);
  for (const a of r.accounts) rows.push([a.name, a.institution, n(a.value)]);
  rows.push([], ['Bens (na declaração vale o custo de compra, não o valor de hoje)'], ['Bem', 'Valor no app (R$)']);
  for (const a of r.assets) rows.push([a.name, n(a.value)]);
  rows.push([], ['Dívidas (saldo de hoje)'], ['Dívida', 'Instituição', 'Saldo (R$)']);
  for (const d of r.debts) rows.push([d.name, d.institution, n(d.value)]);
  rows.push([], [`Rendimentos recebidos em ${r.year}`], ['Aplicação', 'Instituição', 'Tratamento', 'Valor (R$)', 'Observação']);
  for (const i of r.income) rows.push([i.name, i.institution, KIND[i.kind], n(i.amount), i.note]);
  rows.push([], [`Resgates e vencimentos em ${r.year}`], ['Aplicação', 'Data', 'Custo (R$)', 'Recebido (R$)', 'Ganho (R$)']);
  for (const x of r.redeemed) rows.push([x.name, x.date.split('-').reverse().join('/'), n(x.cost), n(x.amount), n(x.gain)]);
  return `\ufeff${rows.map((l) => l.map(cell).join(';')).join('\r\n')}\r\n`;
}
