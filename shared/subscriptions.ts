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

/** Serviços cobrados todo mês. */
const MONTHLY_KNOWN = /spotify|deezer|netflix|youtube|paramount|disney|\bmax\b|hbo|globoplay|prime video|apple|icloud|google one|audible|claude|anthropic|openai|chatgpt|patreon|bumble|tinder|coursera|gamma|vivo|claro|\btim\b|starlink|academia|smart ?fit|bluefit|wellhub|gympass|profit porto|contabilizei|gremio|040 ?assess/;
/** Serviços que costumam ser cobrados uma vez por ano. */
const ANNUAL_KNOWN = /headspace|crunchyroll|waking|1password|canva|chess|toki|yazio|deepstash|datacamp|calm\b|duolingo|notion|adobe|microsoft|dropbox|inner circle|amazon prime|kindle/;
/** Nunca são assinatura (consumo, tarifas). */
const NEVER: ReadonlySet<Category> = new Set<Category>(['Restaurantes e delivery', 'Mercado', 'Tarifas e juros', 'Impostos', 'Faxina', 'Consultório']);

const addMonths = (date: string, n: number) => {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 10);
};
const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

/** Nome do comerciante sem números, parcelas e prefixos de meio de pagamento. */
const NOISE = new Set(['google', 'dl', 'ebn', 'pg', 'pag', 'mp', 'ec', 'iz', 'ebanx', 'paypal', 'pagamento', 'efetuado', 'compra', 'inc', 'ltda', 'limited', 'com', 'br', 'membership', 'sub', 'm']);

/** Nome do comerciante sem números, parcelas e prefixos de meio de pagamento ("Dl*Google Waking" → "waking"). */
export function merchantKey(description: string): string {
  const words = normalize(description)
    .replace(/\(parcela[^)]*\)/g, '')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\d+/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 1 && !NOISE.has(w));
  if (words[0] === 'one') return 'google one';
  if (!words.length) return '';
  // Marca conhecida: basta o primeiro nome ("audible audiob" e "audible audio" são o mesmo).
  if (MONTHLY_KNOWN.test(words[0]) || ANNUAL_KNOWN.test(words[0])) return words[0];
  return words.slice(0, 2).join(' ');
}

/** Nome mais frequente do grupo ("Google One" ganha de "Google Google*One 01m"). */
const commonName = (list: Transaction[]) => {
  const count = new Map<string, number>();
  for (const t of list) count.set(title(t.description), (count.get(title(t.description)) ?? 0) + 1);
  return [...count.entries()].sort((a, b) => b[1] - a[1])[0][0];
};
const title = (s: string) => s.replace(/\(parcela[^)]*\)/g, '').replace(/\s+/g, ' ').trim();

export function detectSubscriptions(transactions: Transaction[], today: string, cancelled: Record<string, string> = {}): Subscription[] {
  const groups = new Map<string, Transaction[]>();
  for (const t of transactions) {
    if (t.amount >= 0 || t.id.startsWith('fixed:') || t.date > today) continue;
    const desc = normalize(t.description);
    // Serviço mensal conhecido (ex.: Contabilizei) entra mesmo se a categoria for de consultório ou transferência.
    const known = MONTHLY_KNOWN.test(desc) && !['Ignorado', 'Restaurantes e delivery', 'Mercado'].includes(t.category);
    if (!known && (!isSpending(t) || NEVER.has(t.category))) continue;
    if (/\(parcela|\biof\b|parking|estacionamento/.test(desc)) continue;
    // Pix e transferências só entram se forem para um serviço conhecido (ex.: assessoria de corrida).
    if (/^pix |^transferencia|^ted |^doc /.test(desc) && !MONTHLY_KNOWN.test(desc)) continue;
    const key = /040 ?assess/.test(desc) ? '040 assessoria' : /contabilizei/.test(desc) ? 'contabilizei' : merchantKey(t.description);
    if (key.length < 3) continue;
    (groups.get(key) ?? groups.set(key, []).get(key)!).push(t);
  }
  const yearAgo = addMonths(today, -12);
  const out: Subscription[] = [];
  for (const [key, list] of groups) {
    list.sort((a, b) => a.date.localeCompare(b.date));
    const last = list.at(-1)!;
    const text = `${key} ${normalize(last.description)}`;
    const monthlyKnown = MONTHLY_KNOWN.test(text);
    const annualKnown = ANNUAL_KNOWN.test(text);
    const months = [...new Set(list.map((t) => t.date.slice(0, 7)))];
    const recent = list.filter((t) => t.date >= yearAgo);
    const amounts = recent.map((t) => -t.amount);
    const mean = amounts.reduce((s, v) => s + v, 0) / (amounts.length || 1);
    const steady = amounts.every((v) => Math.abs(v - mean) <= Math.max(5, mean * 0.4));
    const gaps = list.slice(1).map((t, i) => days(list[i].date, t.date));
    const monthlyGaps = gaps.length > 0 && gaps.filter((g) => g >= 20 && g <= 40).length >= gaps.length * 0.6;
    let period: Subscription['period'] | null = null;
    if (monthlyKnown && days(last.date, today) <= 45) period = 'mensal';
    else if (months.length >= 3 && monthlyGaps && steady && last.category === 'Assinaturas') period = 'mensal';
    else if (annualKnown && gaps.every((g) => g >= 300)) period = 'anual';
    if (!period) continue;
    const age = days(last.date, today);
    const active = period === 'mensal' ? age <= 45 : age <= 380;
    if (!active) continue;
    const amount = -last.amount;
    const cancelDate = cancelled[key];
    out.push({
      key,
      name: commonName(list),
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
