import type { DB } from './db';

export type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;

/**
 * Cotação de um ticker da B3.
 * - Com BRAPI_TOKEN: usa a brapi.dev (oficial; plano grátis = 1 ativo por requisição, 1.000 por mês).
 * - Sem token: usa o endpoint público de gráficos do Yahoo Finance (não oficial, mas sem limite fixo).
 */
/** Símbolo no Yahoo: ações da B3 levam ".SA"; câmbio (ex.: USDBRL=X) vai como está. */
export const yahooSymbol = (code: string) => (code.includes('=') ? code : `${code}.SA`);

export async function fetchQuote(code: string, fetcher: Fetcher = fetch, brapiToken = process.env.BRAPI_TOKEN): Promise<number | null> {
  if (brapiToken && !code.includes('=')) {
    const res = await fetcher(`https://brapi.dev/api/v2/stocks/quote?symbols=${encodeURIComponent(code)}`, {
      headers: { Authorization: `Bearer ${brapiToken}` },
    });
    if (!res.ok) throw new Error(`brapi ${res.status}`);
    const body = (await res.json()) as { results?: { data?: { regularMarketPrice?: number } }[] };
    return body.results?.[0]?.data?.regularMarketPrice ?? null;
  }
  const res = await fetcher(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSymbol(code))}?interval=1d&range=1d`, {
    headers: { 'User-Agent': 'Mozilla/5.0 organizador-financas' },
  });
  if (!res.ok) throw new Error(`yahoo ${res.status}`);
  const body = (await res.json()) as { chart?: { result?: { meta?: { regularMarketPrice?: number } }[] } };
  return body.chart?.result?.[0]?.meta?.regularMarketPrice ?? null;
}

/** Pregão da B3: dias úteis, 10h às 18h (horário de Brasília). */
export function marketOpen(now = new Date()): boolean {
  const br = new Date(now.toLocaleString('en-US', { timeZone: 'America/Sao_Paulo' }));
  const day = br.getDay();
  const h = br.getHours() + br.getMinutes() / 60;
  return day >= 1 && day <= 5 && h >= 10 && h <= 18.25;
}

const BRAPI_MONTHLY_BUDGET = 950;

/** Atualiza preço e saldo de todos os investimentos com ticker. */
export async function refreshQuotes(db: DB, fetcher: Fetcher = fetch) {
  const quotable = new Set(['Ações', 'FIIs', 'Exterior']);
  const withCode = db.investments().filter((i) => i.code && i.quantity && quotable.has(i.assetClass));
  const usingBrapi = Boolean(process.env.BRAPI_TOKEN);
  const month = new Date().toISOString().slice(0, 7);
  const usage = db.getSetting<{ month: string; count: number }>('brapiUsage', { month, count: 0 });
  if (usage.month !== month) Object.assign(usage, { month, count: 0 });

  let updated = 0;
  const errors: string[] = [];
  const now = new Date().toISOString();
  for (const inv of withCode) {
    if (usingBrapi && usage.count >= BRAPI_MONTHLY_BUDGET) {
      errors.push('limite mensal da brapi atingido; cotações voltam no próximo mês ou sem token');
      break;
    }
    try {
      const price = await fetchQuote(inv.code!, fetcher);
      if (usingBrapi) usage.count++;
      if (price && price > 0) {
        db.upsertInvestment({ ...inv, price, balance: price * inv.quantity!, updatedAt: now });
        updated++;
      }
    } catch (e) {
      errors.push(`${inv.code}: ${(e as Error).message}`);
    }
  }
  if (usingBrapi) db.setSetting('brapiUsage', usage);
  return { updated, total: withCode.length, errors };
}

/** Fechamento de cada mês do último ano (Yahoo Finance), por mês YYYY-MM. */
export async function fetchMonthlyCloses(code: string, fetcher: Fetcher = fetch): Promise<Record<string, number>> {
  const res = await fetcher(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSymbol(code))}?interval=1mo&range=1y`, {
    headers: { 'User-Agent': 'Mozilla/5.0 organizador-financas' },
  });
  if (!res.ok) throw new Error(`yahoo ${res.status}`);
  const body = (await res.json()) as { chart?: { result?: { timestamp?: number[]; indicators?: { quote?: { close?: (number | null)[] }[] } }[] } };
  const r = body.chart?.result?.[0];
  const closes = r?.indicators?.quote?.[0]?.close ?? [];
  const out: Record<string, number> = {};
  (r?.timestamp ?? []).forEach((ts, idx) => {
    const c = closes[idx];
    if (c) out[new Date(ts * 1000).toISOString().slice(0, 7)] = c;
  });
  return out;
}

/** Guarda os fechamentos mensais dos ativos de bolsa (uma vez por dia), usados na evolução do patrimônio. */
export async function refreshMonthlyCloses(db: DB, fetcher: Fetcher = fetch, today = new Date().toISOString().slice(0, 10)) {
  if (db.getSetting<string>('monthlyClosesDate', '') === today) return;
  const quotable = new Set(['Ações', 'FIIs', 'Exterior']);
  const codes = [...new Set(db.investments().filter((i) => i.code && quotable.has(i.assetClass)).map((i) => i.code!))];
  const all = db.getSetting<Record<string, Record<string, number>>>('monthlyCloses', {});
  for (const code of codes) {
    try {
      all[code] = await fetchMonthlyCloses(code, fetcher);
    } catch (e) {
      console.warn('[cotações] fechamento mensal', code, (e as Error).message);
    }
  }
  db.setSetting('monthlyCloses', all);
  db.setSetting('monthlyClosesDate', today);
}
