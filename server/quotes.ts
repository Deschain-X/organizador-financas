import type { DB } from './db';

export type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;

/**
 * Cotação de um ticker da B3.
 * - Com BRAPI_TOKEN: usa a brapi.dev (oficial; plano grátis = 1 ativo por requisição, 1.000 por mês).
 * - Sem token: usa o endpoint público de gráficos do Yahoo Finance (não oficial, mas sem limite fixo).
 */
/** Símbolo no Yahoo: ações da B3 levam ".SA"; câmbio (ex.: USDBRL=X) vai como está. */
/** Ativos dos EUA (currency 'USD') também vão como estão (ex.: VOO). */
export const yahooSymbol = (code: string, currency: 'BRL' | 'USD' = 'BRL') => (code.includes('=') || currency === 'USD' ? code : `${code}.SA`);

export async function fetchQuote(
  code: string,
  fetcher: Fetcher = fetch,
  brapiToken = process.env.BRAPI_TOKEN,
  currency: 'BRL' | 'USD' = 'BRL',
): Promise<number | null> {
  if (brapiToken && currency === 'BRL' && !code.includes('=')) {
    const res = await fetcher(`https://brapi.dev/api/v2/stocks/quote?symbols=${encodeURIComponent(code)}`, {
      headers: { Authorization: `Bearer ${brapiToken}` },
    });
    if (!res.ok) throw new Error(`brapi ${res.status}`);
    const body = (await res.json()) as { results?: { data?: { regularMarketPrice?: number } }[] };
    return body.results?.[0]?.data?.regularMarketPrice ?? null;
  }
  const res = await fetcher(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSymbol(code, currency))}?interval=1d&range=1d`, {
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

/** Atualiza preço e saldo de todos os investimentos com ticker, e dos ativos em dólar pela cotação do dia. */
export async function refreshQuotes(db: DB, fetcher: Fetcher = fetch) {
  const quotable = new Set(['Ações', 'FIIs', 'Exterior']);
  const all = db.investments();
  const withCode = all.filter((i) => i.code && i.quantity && quotable.has(i.assetClass) && i.currency !== 'USD' && !i.code.includes('='));
  const usd = all.filter((i) => i.currency === 'USD');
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

  // Exterior: preço em dólar (Yahoo, sem ".SA") × cotação do dólar.
  if (usd.length > 0) {
    let fx: number | null = null;
    try {
      fx = await fetchQuote(FX_CODE, fetcher);
    } catch (e) {
      errors.push(`dólar: ${(e as Error).message}`);
    }
    for (const inv of usd) {
      try {
        const price = inv.code ? (await fetchQuote(inv.code, fetcher, '', 'USD')) ?? inv.price : inv.price ?? 1;
        const rate = fx ?? inv.fxRate ?? null;
        if (price && rate) {
          db.upsertInvestment({ ...inv, price, fxRate: rate, balance: (inv.quantity ?? 0) * price * rate, updatedAt: now });
          updated++;
        }
      } catch (e) {
        errors.push(`${inv.code}: ${(e as Error).message}`);
      }
    }
  }
  return { updated, total: withCode.length + usd.length, errors };
}

/** Dólar em reais no Yahoo Finance. */
export const FX_CODE = 'USDBRL=X';
/** Fechamento de cada mês do último ano (Yahoo Finance), por mês YYYY-MM. */
export async function fetchMonthlyCloses(code: string, fetcher: Fetcher = fetch, currency: 'BRL' | 'USD' = 'BRL'): Promise<Record<string, number>> {
  const res = await fetcher(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSymbol(code, currency))}?interval=1mo&range=1y`, {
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
  const inv = db.investments();
  const codes = new Map<string, 'BRL' | 'USD'>();
  for (const i of inv) if (i.code && quotable.has(i.assetClass)) codes.set(i.code, i.currency === 'USD' ? 'USD' : 'BRL');
  if (inv.some((i) => i.currency === 'USD')) codes.set(FX_CODE, 'BRL');
  const all = db.getSetting<Record<string, Record<string, number>>>('monthlyCloses', {});
  for (const [code, currency] of codes) {
    try {
      all[code] = await fetchMonthlyCloses(code, fetcher, currency);
    } catch (e) {
      console.warn('[cotações] fechamento mensal', code, (e as Error).message);
    }
  }
  db.setSetting('monthlyCloses', all);
  db.setSetting('monthlyClosesDate', today);
}

/**
 * CDI diário oficial (Banco Central, série SGS 12, % ao dia), desde 2020, para comparar cada aplicação
 * com o CDI do mesmo período. Busca só o que falta, uma vez por dia.
 */
export async function refreshCdi(db: DB, fetcher: Fetcher = fetch, today = new Date().toISOString().slice(0, 10)) {
  if (db.getSetting<string>('cdiDate', '') === today) return;
  const daily = db.getSetting<Record<string, number>>('cdiDaily', {});
  const dates = Object.keys(daily).sort();
  const br = (iso: string) => iso.split('-').reverse().join('/');
  // Desde 2016, para comparar também os papéis mais antigos. A API aceita no máximo 10 anos por consulta:
  // busca 2016–2019 uma vez (se ainda não tem) e depois só o que falta até hoje.
  const ranges: [string, string][] = [];
  if (!dates.length || dates[0] > '2016-01-10') ranges.push(['2016-01-01', '2019-12-31']);
  ranges.push([dates.length && dates[dates.length - 1] > '2020-01-01' ? dates[dates.length - 1] : '2020-01-01', today]);
  for (const [a, b] of ranges) {
    const url = `https://api.bcb.gov.br/dados/serie/bcdata.sgs.12/dados?formato=json&dataInicial=${br(a)}&dataFinal=${br(b)}`;
    const res = await fetcher(url, { headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(`bcb ${res.status}`);
    const rows = (await res.json()) as { data: string; valor: string }[];
    for (const r of rows) {
      const [d, m, y] = r.data.split('/');
      daily[`${y}-${m}-${d}`] = Number(r.valor);
    }
  }
  db.setSetting('cdiDaily', daily);
  db.setSetting('cdiDate', today);
}

/**
 * IPCA mensal oficial (IBGE, pelo Banco Central, série SGS 433, % no mês), desde 2020, para comparar a carteira
 * com a inflação. Busca uma vez por dia; o número de cada mês sai por volta do dia 10 do mês seguinte.
 */
export async function refreshIpca(db: DB, fetcher: Fetcher = fetch, today = new Date().toISOString().slice(0, 10)) {
  if (db.getSetting<string>('ipcaDate', '') === today) return;
  const monthly = db.getSetting<Record<string, number>>('ipcaMonthly', {});
  const months = Object.keys(monthly).sort();
  const br = (iso: string) => iso.split('-').reverse().join('/');
  // Desde 2016 (no máximo 10 anos por consulta): 2016–2019 uma vez, depois só o que falta.
  const ranges: [string, string][] = [];
  if (!months.length || months[0] > '2016-01') ranges.push(['2016-01-01', '2019-12-31']);
  ranges.push([months.length && months[months.length - 1] >= '2020-01' ? `${months[months.length - 1]}-01` : '2020-01-01', today]);
  for (const [a, b] of ranges) {
    const url = `https://api.bcb.gov.br/dados/serie/bcdata.sgs.433/dados?formato=json&dataInicial=${br(a)}&dataFinal=${br(b)}`;
    const res = await fetcher(url, { headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(`bcb ${res.status}`);
    const rows = (await res.json()) as { data: string; valor: string }[];
    for (const r of rows) {
      const [, m, y] = r.data.split('/');
      const v = Number(r.valor);
      if (/^\d{4}$/.test(y) && /^\d{2}$/.test(m) && Number.isFinite(v)) monthly[`${y}-${m}`] = v;
    }
  }
  db.setSetting('ipcaMonthly', monthly);
  db.setSetting('ipcaDate', today);
}

/** Expectativa do mercado para o IPCA dos próximos 12 meses (mediana do Focus, Banco Central). Busca uma vez por dia. */
export async function refreshFocus(db: DB, fetcher: Fetcher = fetch, today = new Date().toISOString().slice(0, 10)) {
  if (db.getSetting<string>('focusDate', '') === today) return;
  const filter = encodeURIComponent("Indicador eq 'IPCA' and Suavizada eq 'S' and baseCalculo eq 0");
  const url = `https://olinda.bcb.gov.br/olinda/servico/Expectativas/versao/v1/odata/ExpectativasMercadoInflacao12Meses?$top=1&$filter=${filter}&$orderby=Data%20desc&$format=json&$select=Data,Mediana`;
  const res = await fetcher(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`focus ${res.status}`);
  const row = ((await res.json()) as { value?: { Data: string; Mediana: number }[] }).value?.[0];
  const v = Number(row?.Mediana);
  if (!row || !(v > -5 && v < 50)) throw new Error('focus sem número');
  db.setSetting('ipcaFocus', { value: v, date: row.Data.slice(0, 10) });
  db.setSetting('focusDate', today);
}
