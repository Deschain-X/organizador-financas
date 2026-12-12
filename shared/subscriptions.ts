// Detecta assinaturas nos lançamentos: cobranças que se repetem todo mês, ou uma vez por ano em serviços conhecidos.
import { isSpending } from './analysis';
import { normalize } from './categorize';
import type { Account, Category, Transaction } from './types';

export interface Subscription {
  key: string;
  name: string;
  category: Category;
  accountId: string;
  period: 'mensal' | 'anual';
  /** Valor da última cobrança (R$). */
  amount: number;
  /** Quanto pesa por mês (anual / 12). */
  monthly: number;
  lastCharge: string;
  nextCharge: string;
  charges: number;
  /** Total pago nos últimos 12 meses. */
  paid12m: number;
  /** Marcada como cancelada pelo usuário (e sem cobrança depois disso). */
  cancelled: boolean;
}

/** Serviços que costumam ser assinatura, mesmo com uma cobrança só. */
const KNOWN = /netflix|spotify|deezer|youtube|paramount|disney|\bmax\b|hbo|globoplay|prime video|amazon prime|apple\.com|icloud|google one|crunchyroll|audible|headspace|waking|calm\b|1password|canva|claude|anthropic|openai|chatgpt|coursera|datacamp|gamma|patreon|psychwire|chess|toki|deepstash|yazio|bumble|tinder|inner circle|duolingo|notion|dropbox|microsoft|adobe|kindle|academia|smart ?fit|bluefit|wellhub|gympass|profit porto|contabilizei|vivo|claro|\btim\b|\bnet\b|starlink|mega\b|steam/;

const addMonths = (date: string, n: number) => {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 10);
};
const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

/** Nome do comerciante sem números, parcelas e prefixos de meio de pagamento. */
export function merchantKey(description: string): string {
  return normalize(description)
    .replace(/\(parcela[^)]*\)/g, '')
    .replace(/^(dl\*|google\s*\*|pg \*|pag\*|ebanx\*|paypal \*|mp\*|ec \*|iz \*)\s*/g, '')
    .replace(/[*]/g, ' ')
    .replace(/\d+/g, ' ')
    .replace(/[^a-z ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .slice(0, 3)
    .join(' ');
}

const title = (s: string) => s.replace(/\(parcela[^)]*\)/g, '').replace(/\s+/g, ' ').trim();

export function detectSubscriptions(transactions: Transaction[], today: string, cancelled: Record<string, string> = {}): Subscription[] {
  const groups = new Map<string, Transaction[]>();
  for (const t of transactions) {
    if (t.amount >= 0 || !isSpending(t) || t.id.startsWith('fixed:') || t.date > today) continue;
    if (/\(parcela|^pix |^transferencia|^ted |^doc /.test(normalize(t.description))) continue;
    const key = merchantKey(t.description);
    if (key.length < 3) continue;
    (groups.get(key) ?? groups.set(key, []).get(key)!).push(t);
  }
  const yearAgo = addMonths(today, -12);
  const out: Subscription[] = [];
  for (const [key, list] of groups) {
    list.sort((a, b) => a.date.localeCompare(b.date));
    const last = list.at(-1)!;
    const known = KNOWN.test(key) || KNOWN.test(normalize(last.description));
    // Sem ser serviço conhecido, só conta o que o banco ou você classificou como assinatura.
    if (!known && last.category !== 'Assinaturas') continue;
    const months = [...new Set(list.map((t) => t.date.slice(0, 7)))];
    const recent = list.filter((t) => t.date >= yearAgo);
    const amounts = recent.map((t) => -t.amount);
    const mean = amounts.reduce((s, v) => s + v, 0) / (amounts.length || 1);
    const steady = amounts.every((v) => Math.abs(v - mean) <= Math.max(5, mean * 0.4));
    const gaps = list.slice(1).map((t, i) => days(list[i].date, t.date));
    const monthlyGaps = gaps.length > 0 && gaps.filter((g) => g >= 20 && g <= 40).length >= gaps.length * 0.6;
    let period: Subscription['period'] | null = null;
    if (months.length >= 3 && (monthlyGaps || known) && (steady || known)) period = 'mensal';
    else if (known && months.length === 2 && monthlyGaps) period = 'mensal';
    else if (known && months.length === 1) period = days(last.date, today) <= 40 && /spotify|netflix|paramount|disney|max|globoplay|youtube|audible|google one|vivo|claro|academia|smart ?fit|profit|contabilizei|claude|anthropic|openai|chatgpt/.test(key) ? 'mensal' : 'anual';
    else if (known && months.length >= 2 && gaps.every((g) => g >= 300)) period = 'anual';
    if (!period) continue;
    const age = days(last.date, today);
    const active = period === 'mensal' ? age <= 45 : age <= 380;
    if (!active) continue;
    const amount = -last.amount;
    const cancelDate = cancelled[key];
    out.push({
      key,
      name: title(last.description),
      category: last.category,
      accountId: last.accountId,
      period,
      amount,
      monthly: period === 'mensal' ? amount : amount / 12,
      lastCharge: last.date,
      nextCharge: addMonths(last.date, period === 'mensal' ? 1 : 12),
      charges: list.length,
      paid12m: recent.reduce((s, t) => s - t.amount, 0),
      cancelled: !!cancelDate && cancelDate >= last.date,
    });
  }
  return out.sort((a, b) => Number(a.cancelled) - Number(b.cancelled) || b.monthly - a.monthly);
}

export const accountLabel = (accounts: Account[], id: string) => {
  const a = accounts.find((x) => x.id === id);
  return a ? `${a.institution} ${a.kind === 'cartao' ? 'cartão' : a.name}`.trim() : id.startsWith('manual') ? 'Manual' : '—';
};
