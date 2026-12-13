import type { Transaction } from './types';
import { normalize } from './categorize';
import { monthOf } from './analysis';

export const CAR_GROUPS = ['Combustível', 'Seguro', 'Manutenção', 'Impostos e taxas', 'Estacionamento e pedágio', 'Aplicativos e táxi', 'Outros'] as const;
export type CarGroup = (typeof CAR_GROUPS)[number];

const RULES: [RegExp, CarGroup][] = [
  [/onix ?distrib|posto|combustivel|gasolina|shell|ipiranga|petrobras|\bbr mania|\bsim rede|buffon|alesat/, 'Combustível'],
  [/franquia|bradesco|seguro|porto seguro|azul seguros|tokio marine|allianz|mapfre|hdi/, 'Seguro'],
  [/ipva|licenciamento|detran|multa|dpvat|secretaria da fazenda|sefaz/, 'Impostos e taxas'],
  [/\bmello\b|\bwagner\b|\bturbo\b|oficina|mecanic|pneu|auto ?center|autopecas|pecas|revisao|concessionaria|lava ?(jato|car)|lavagem|funilaria|alinhamento|bateria/, 'Manutenção'],
  [/shop moinhos|estacion|\bestac\b|sigapay|via ?costeira|via ?sul|\bccr\b|autopista|concepa|parking|\bpark\b|sem parar|veloe|conectcar|pedagio|zona azul|indigo|estapar/, 'Estacionamento e pedágio'],
  [/uber|\b99\b|99app|99 pop|cabify|taxi/, 'Aplicativos e táxi'],
];

export function carGroup(description: string): CarGroup {
  const n = normalize(description);
  for (const [re, g] of RULES) if (re.test(n)) return g;
  return 'Outros';
}

/** Gastos do carro e de transporte: tudo em Transporte, mais IPVA/licenciamento lançados em outra categoria. */
export function carTransactions(transactions: Transaction[]): (Transaction & { group: CarGroup })[] {
  return transactions
    .filter((t) => t.category === 'Carro' || t.category === 'Transporte' || (/ipva|licenciamento|detran/.test(normalize(t.description)) && t.category !== 'Ignorado'))
    .map((t) => ({ ...t, group: carGroup(t.description) }));
}

export interface CarReport {
  months: ({ month: string; total: number } & Record<CarGroup, number>)[];
  byGroup: { group: CarGroup; total: number; count: number }[];
  total: number;
  items: (Transaction & { group: CarGroup })[];
}

/** Últimos 12 meses corridos. Valores positivos = gasto (estornos abatem). */
export function carReport(transactions: Transaction[], today: string): CarReport {
  const months: string[] = [];
  const [y, m] = today.slice(0, 7).split('-').map(Number);
  for (let i = 12; i >= 0; i--) {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    months.push(d.toISOString().slice(0, 7));
  }
  // Últimos 12 meses corridos (de hoje menos 1 ano até hoje), em 13 colunas de mês.
  const from = `${y - 1}${today.slice(4, 10)}`;
  const items = carTransactions(transactions).filter((t) => t.date > from && t.date <= today);
  const empty = () => Object.fromEntries(CAR_GROUPS.map((g) => [g, 0])) as Record<CarGroup, number>;
  const rows = months.map((month) => ({ month, total: 0, ...empty() }));
  const byGroup = new Map<CarGroup, { group: CarGroup; total: number; count: number }>();
  for (const t of items) {
    const r = rows[months.indexOf(monthOf(t.date))];
    r[t.group] -= t.amount;
    r.total -= t.amount;
    const g = byGroup.get(t.group) ?? { group: t.group, total: 0, count: 0 };
    g.total -= t.amount;
    g.count++;
    byGroup.set(t.group, g);
  }
  return {
    months: rows,
    byGroup: [...byGroup.values()].filter((g) => Math.abs(g.total) > 0.5).sort((a, b) => CAR_GROUPS.indexOf(a.group) - CAR_GROUPS.indexOf(b.group)),
    total: rows.reduce((s, r) => s + r.total, 0),
    items: items.sort((a, b) => b.date.localeCompare(a.date)),
  };
}
