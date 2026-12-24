import {
  ASSET_CLASSES,
  CATEGORIES,
  NON_SPENDING,
  INCOME,
  type Account,
  type AllocationRow,
  type Budgets,
  type Category,
  type CategorySpend,
  type Investment,
  type Liability,
  type Suggestion,
  type Targets,
  type Transaction,
} from './types';
import { normalize } from './categorize';

export const brl = (v: number) =>
  v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });

export function monthOf(date: string): string {
  return date.slice(0, 7);
}

export function addMonths(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return d.toISOString().slice(0, 7);
}

// ---------- Patrimônio ----------

export function netWorth(accounts: Account[], investments: Investment[], liabilities: Liability[]) {
  const cash = accounts.filter((a) => a.kind === 'conta' || a.kind === 'poupanca').reduce((s, a) => s + a.balance, 0);
  const property = accounts.filter((a) => a.kind === 'bem').reduce((s, a) => s + a.balance, 0);
  const cardDebt = accounts.filter((a) => a.kind === 'cartao').reduce((s, a) => s + Math.max(0, a.balance), 0);
  const invested = investments.reduce((s, i) => s + i.balance, 0);
  const loans = liabilities.reduce((s, l) => s + l.outstanding, 0);
  const assets = cash + invested + property;
  const totalLiabilities = cardDebt + loans;
  return { assets, liabilities: totalLiabilities, netWorth: assets - totalLiabilities, cash, invested, property };
}

// ---------- Gastos ----------

/**
 * Lançamento de consumo. Inclui estornos (valor positivo numa categoria de gasto), que abatem o total:
 * por isso some sempre `-amount`, nunca o valor absoluto.
 */
export function isSpending(t: Transaction): boolean {
  return !NON_SPENDING.has(t.category);
}

export function monthTotals(transactions: Transaction[], month: string) {
  let income = 0;
  let expenses = 0;
  for (const t of transactions) {
    if (monthOf(t.date) !== month) continue;
    if (isSpending(t)) expenses += -t.amount;
    else if (INCOME.has(t.category)) income += t.amount;
  }
  return { income, expenses };
}

export function spendByCategory(transactions: Transaction[], month: string): Map<Category, number> {
  const out = new Map<Category, number>();
  for (const t of transactions) {
    if (monthOf(t.date) !== month || !isSpending(t)) continue;
    out.set(t.category, (out.get(t.category) ?? 0) - t.amount);
  }
  return out;
}

export function categoryReport(transactions: Transaction[], month: string, budgets: Budgets): CategorySpend[] {
  const current = spendByCategory(transactions, month);
  const prev = [1, 2, 3].map((i) => spendByCategory(transactions, addMonths(month, -i)));
  const rows: CategorySpend[] = [];
  for (const category of CATEGORIES) {
    if (NON_SPENDING.has(category)) continue;
    const total = current.get(category) ?? 0;
    const average3m = prev.reduce((s, m) => s + (m.get(category) ?? 0), 0) / 3;
    const budget = budgets[category] ?? null;
    if (total === 0 && average3m === 0 && budget === null) continue;
    rows.push({ category, total, average3m, budget });
  }
  return rows.sort((a, b) => b.total - a.total);
}

/** Despesas recorrentes: mesma descrição, valor parecido, em pelo menos 2 dos últimos 3 meses. */
export function findRecurring(transactions: Transaction[], month: string) {
  const months = [0, 1, 2].map((i) => addMonths(month, -i));
  const groups = new Map<string, { months: Set<string>; amounts: number[]; category: Category; label: string }>();
  for (const t of transactions) {
    if (t.amount >= 0 || !isSpending(t) || !months.includes(monthOf(t.date))) continue;
    const key = normalize(t.description).replace(/\d+\/\d+|\d{2,}/g, '').replace(/\s+/g, ' ').trim();
    if (!key) continue;
    const g = groups.get(key) ?? { months: new Set(), amounts: [], category: t.category, label: t.description };
    g.months.add(monthOf(t.date));
    g.amounts.push(-t.amount);
    groups.set(key, g);
  }
  const out: { label: string; category: Category; monthly: number }[] = [];
  for (const g of groups.values()) {
    if (g.months.size < 2 || g.amounts.length > g.months.size * 2) continue;
    const avg = g.amounts.reduce((s, v) => s + v, 0) / g.amounts.length;
    const similar = g.amounts.every((v) => Math.abs(v - avg) <= Math.max(5, avg * 0.15));
    if (similar) out.push({ label: g.label, category: g.category, monthly: avg });
  }
  return out.sort((a, b) => b.monthly - a.monthly);
}

// ---------- Carteira ----------

export function allocation(investments: Investment[], targets: Targets): AllocationRow[] {
  const total = investments.reduce((s, i) => s + i.balance, 0);
  const hasTargets = Object.values(targets).some((v) => (v ?? 0) > 0);
  const rows: AllocationRow[] = [];
  for (const assetClass of ASSET_CLASSES) {
    const value = investments.filter((i) => i.assetClass === assetClass).reduce((s, i) => s + i.balance, 0);
    const targetPct = hasTargets ? targets[assetClass] ?? 0 : null;
    if (value === 0 && !targetPct) continue;
    rows.push({
      assetClass,
      value,
      pct: total > 0 ? (value / total) * 100 : 0,
      targetPct,
      diff: targetPct === null ? null : (total * targetPct) / 100 - value,
    });
  }
  return rows.sort((a, b) => b.value - a.value);
}

/**
 * Distribui um novo aporte entre as classes abaixo da meta, sem vender nada.
 * Útil para rebalancear aos poucos, evitando IR e custos de venda.
 */
export function splitContribution(rows: AllocationRow[], contribution: number): Partial<Record<string, number>> {
  const total = rows.reduce((s, r) => s + r.value, 0) + contribution;
  const gaps = rows
    .filter((r) => r.targetPct !== null)
    .map((r) => ({ c: r.assetClass, gap: Math.max(0, (total * (r.targetPct ?? 0)) / 100 - r.value) }))
    .filter((g) => g.gap > 0);
  const gapSum = gaps.reduce((s, g) => s + g.gap, 0);
  const out: Partial<Record<string, number>> = {};
  for (const g of gaps) out[g.c] = gapSum > 0 ? (g.gap / gapSum) * contribution : 0;
  return out;
}

// ---------- Sugestões ----------

export interface SuggestionInput {
  today: string;
  accounts: Account[];
  investments: Investment[];
  liabilities: Liability[];
  transactions: Transaction[];
  targets: Targets;
  budgets: Budgets;
  /** Taxa de referência anual (CDI) em %, editável nas configurações. */
  referenceRate: number;
  /** Dinheiro que serve de reserva (shared/liquidity.ts): conta + resgate rápido ou o que foi marcado na meta. */
  reserve: { total: number; marked: boolean };
}

export function suggestions(input: SuggestionInput): Suggestion[] {
  const { today, transactions, budgets } = input;
  const month = monthOf(today);
  const lastMonth = addMonths(month, -1);
  const out: Suggestion[] = [];

  // 1. Orçamento estourado no mês atual
  const current = spendByCategory(transactions, month);
  for (const [category, limit] of Object.entries(budgets) as [Category, number][]) {
    const spent = current.get(category) ?? 0;
    if (limit > 0 && spent > limit) {
      const over = spent - limit;
      out.push({
        key: `orcamento:${category}:${month}`,
        target: { tab: 'spending' },
        kind: 'gasto',
        // Passar um pouco não é urgência: só pesa quando passa de 20% e de R$ 300.
        priority: over > limit * 0.2 && over > 300 ? 2 : 3,
        title: `${category} passou do orçamento`,
        detail: `Você gastou ${brl(spent)} de ${brl(limit)} previstos neste mês.`,
        amount: spent - limit,
      });
    }
  }

  // 2. Categoria que subiu bastante no último mês fechado
  const last = spendByCategory(transactions, lastMonth);
  const before = [2, 3, 4].map((i) => spendByCategory(transactions, addMonths(month, -i)));
  const monthsWithData = before.filter((m) => m.size > 0).length;
  if (monthsWithData >= 2) {
    for (const [category, value] of last) {
      const avg = before.reduce((s, m) => s + (m.get(category) ?? 0), 0) / monthsWithData;
      if (avg > 0 && value > avg * 1.25 && value - avg >= 100) {
        out.push({
          key: `subiu:${category}:${lastMonth}`,
          target: { tab: 'spending' },
          kind: 'gasto',
          priority: 2,
          title: `${category} subiu ${Math.round((value / avg - 1) * 100)}% no mês passado`,
          detail: `Foram ${brl(value)}, contra uma média de ${brl(avg)} nos meses anteriores. A diferença é de ${brl(value - avg)}.`,
          amount: value - avg,
        });
      }
    }
  }

  // 3. Tarifas e juros: dinheiro que dá para zerar
  const months3 = [0, 1, 2].map((i) => addMonths(month, -i));
  const fees = transactions
    .filter((t) => t.category === 'Tarifas e juros' && months3.includes(monthOf(t.date)))
    .reduce((s, t) => s - t.amount, 0);
  if (fees > 0) {
    out.push({
      key: `tarifas:${month}`,
      target: { tab: 'spending' },
      kind: 'gasto',
      priority: 1,
      title: 'Você está pagando tarifas, juros ou anuidade',
      detail: `Foram ${brl(fees)} nos últimos 3 meses. Costumam dar para negociar ou zerar: anuidade tem isenção, há contas sem tarifa e a fatura paga inteira não gera juros.`,
      amount: fees / 3,
    });
  }

  // 4. Assinaturas e gastos recorrentes
  const recurring = findRecurring(transactions, month).filter((r) => r.category === 'Assinaturas');
  if (recurring.length > 0) {
    const total = recurring.reduce((s, r) => s + r.monthly, 0);
    out.push({
      key: `assinaturas:${recurring.length}:${month}`,
      target: { tab: 'spending', sub: 'assinaturas' },
      kind: 'gasto',
      priority: 3,
      title: `Revise ${recurring.length} assinatura(s): ${brl(total)} por mês`,
      detail: recurring.map((r) => `${r.label} (${brl(r.monthly)})`).join(', ') + '.',
      amount: total,
    });
  }

  // 5. Delivery e restaurantes pesando no orçamento
  const { income, expenses } = monthTotals(transactions, lastMonth);
  const food = last.get('Restaurantes e delivery') ?? 0;
  if (expenses > 0 && food / expenses > 0.15) {
    out.push({
      key: `restaurantes:${lastMonth}`,
      target: { tab: 'spending' },
      kind: 'gasto',
      priority: 2,
      title: 'Restaurantes e delivery estão acima de 15% dos gastos',
      detail: `Foram ${brl(food)} no mês passado (${Math.round((food / expenses) * 100)}%). Um terço disso são ${brl(food / 3)} por mês.`,
      amount: food / 3,
    });
  }

  // 6. Taxa de poupança
  if (income > 0) {
    const rate = (income - expenses) / income;
    if (rate < 0.2) {
      out.push({
        key: `poupanca:${lastMonth}`,
        target: { tab: 'spending', sub: 'custo' },
        kind: 'gasto',
        priority: rate < 0 ? 1 : 2,
        title: rate < 0 ? 'Você gastou mais do que ganhou no mês passado' : `Você poupou só ${Math.round(rate * 100)}% da renda`,
        detail: `Renda de ${brl(income)} e gastos de ${brl(expenses)}. A referência usada aqui é guardar 20% (${brl(income * 0.2)}).`,
        amount: income * 0.2 - (income - expenses),
      });
    }
  }

  // 7. Reserva de emergência (6 meses de gastos em ativos líquidos)
  const avgExpenses = [1, 2, 3].map((i) => monthTotals(transactions, addMonths(month, -i)).expenses).filter((v) => v > 0);
  if (avgExpenses.length > 0) {
    const monthly = avgExpenses.reduce((s, v) => s + v, 0) / avgExpenses.length;
    const liquid = input.reserve.total;
    const goal = monthly * 6;
    if (liquid < goal) {
      out.push({
        key: 'reserva',
        target: { tab: 'networth', sub: 'metas' },
        kind: 'reserva',
        priority: 1,
        title: 'Reserva de emergência abaixo de 6 meses de gastos',
        detail: `Seis meses de gastos são ${brl(goal)}. Em dinheiro que sai rápido há ${brl(liquid)} (${input.reserve.marked ? 'conta mais o que você marcou na meta de reserva' : 'conta mais aplicações de baixo risco com resgate em 1 dia'}).`,
        amount: goal - liquid,
      });
    }
  }

  // 8. Rebalanceamento da carteira
  const rows = allocation(input.investments, input.targets);
  if (input.investments.length > 0 && rows.every((r) => r.targetPct === null)) {
    out.push({
      key: 'alocacao-alvo',
      target: { tab: 'settings', sub: 'metas' },
      kind: 'carteira',
      priority: 3,
      title: 'Alocação-alvo da carteira ainda não definida',
      detail: 'Com o percentual que você quer em cada classe, o app mostra a distância entre a carteira e a sua meta.',
    });
  }
  for (const r of rows) {
    if (r.targetPct === null || r.diff === null) continue;
    const drift = r.pct - r.targetPct;
    if (Math.abs(drift) >= 5) {
      out.push({
        key: `alocacao:${r.assetClass}`,
        target: { tab: 'portfolio' },
        kind: 'carteira',
        priority: 3,
        title: `${r.assetClass}: ${Math.round(r.pct)}% da carteira, meta de ${r.targetPct}%`,
        detail: `Está ${brl(Math.abs(r.diff))} ${drift < 0 ? 'abaixo' : 'acima'} da meta que você definiu.`,
        amount: Math.abs(r.diff),
      });
    }
  }

  // 9. Concentração em um único ativo de risco
  const total = input.investments.reduce((s, i) => s + i.balance, 0);
  for (const i of input.investments) {
    const risky = i.assetClass === 'Ações' || i.assetClass === 'FIIs' || i.assetClass === 'Outros';
    if (risky && total > 0 && i.balance / total > 0.2) {
      out.push({
        key: `concentracao:${i.id}`,
        target: { tab: 'portfolio', sub: 'risco' },
        kind: 'carteira',
        priority: 2,
        title: `${i.code ?? i.name} é ${Math.round((i.balance / total) * 100)}% da carteira`,
        detail: 'Um único ativo de risco com mais de 20% da carteira: o resultado dela passa a depender muito dele.',
      });
    }
  }

  // 10. Dívidas caras
  for (const l of input.liabilities) {
    if (l.annualRate === null) continue;
    const netReturn = input.referenceRate * 0.85; // rendimento aproximado após IR
    if (l.annualRate > netReturn) {
      out.push({
        key: `divida:${l.id}`,
        target: { tab: 'networth', sub: 'dividas' },
        kind: 'divida',
        priority: l.annualRate > input.referenceRate * 1.5 ? 1 : 3,
        title: `${l.name} custa ${l.annualRate.toFixed(1)}% ao ano`,
        detail: `É mais que o rendimento líquido aproximado da renda fixa hoje (${netReturn.toFixed(1)}% ao ano).`,
      });
    }
  }

  return out.sort((a, b) => a.priority - b.priority || (b.amount ?? 0) - (a.amount ?? 0));
}

// ---------- Patrimônio por instituição ----------

/** Junta variações de nome da mesma instituição (ex.: "Nu Pagamentos" e "Nubank"). */
export function bankLabel(name: string | null | undefined): string {
  const n = normalize(name ?? '');
  if (!n) return 'Outros';
  if (/xp global|xp inc|international/.test(n)) return 'XP Global';
  // As contas da XP chegam pelo agregador MeuPluggy.
  if (/meu ?pluggy/.test(n)) return 'XP';
  if (/\bnu\b|nubank|nu pagamentos|nu invest/.test(n)) return 'Nubank';
  if (/\bxp\b|xp invest/.test(n)) return 'XP';
  if (/banco do brasil|^bb\b/.test(n)) return 'Banco do Brasil';
  if (/caixa econ|^caixa\b/.test(n)) return 'Caixa';
  return (name ?? '').trim();
}

export interface BankRow { bank: string; /** 'bem' = imóvel/veículo (linha com o nome do bem); detail = tipo do bem. */ kind?: 'bem'; detail?: string; cash: number; invested: number; property: number; cards: number; loans: number; net: number; /** Investido bruto, antes do IR estimado. */ grossInvested: number }

/** Patrimônio líquido de cada banco/corretora: saldo em conta + investido + bens − fatura aberta − financiamentos. */
export function netWorthByBank(accounts: Account[], investments: Investment[], liabilities: Liability[], value: (i: Investment) => number = (i) => i.balance): BankRow[] {
  const rows = new Map<string, BankRow>();
  const row = (name: string | null | undefined) => {
    const bank = bankLabel(name);
    let r = rows.get(bank);
    if (!r) rows.set(bank, (r = { bank, cash: 0, invested: 0, property: 0, cards: 0, loans: 0, net: 0, grossInvested: 0 }));
    return r;
  };
  for (const a of accounts) {
    if (a.kind === 'bem') {
      // Cada bem na sua linha, pelo nome ("Apartamento Petrópolis", "Peugeot 208"), sem o comentário entre parênteses.
      const name = a.name.replace(/\s*\(.*\)\s*$/, '').trim() || a.institution;
      const r = row(name);
      r.kind = 'bem';
      r.detail = a.institution;
      r.property += a.balance;
      continue;
    }
    const r = row(a.institution);
    if (a.kind === 'conta' || a.kind === 'poupanca') r.cash += a.balance;
    else if (a.kind === 'cartao') r.cards += Math.max(0, a.balance);
  }
  // Posições em dólar (inclusive o caixa em US$) ficam na conta internacional.
  for (const i of investments) {
    const r = row(i.currency === 'USD' ? 'XP Global' : i.custody || i.institution);
    const v = value(i);
    r.invested += v;
    r.grossInvested += Math.max(v, i.gross ?? 0);
  }
  for (const l of liabilities) row(l.institution).loans += l.outstanding;
  for (const r of rows.values()) r.net = r.cash + r.invested + r.property - r.cards - r.loans;
  return [...rows.values()].filter((r) => Math.abs(r.net) > 0.5 || r.cards || r.loans).sort((a, b) => b.net - a.net);
}
