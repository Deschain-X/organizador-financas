// Busca diária do Radar de produtos: Tesouro Direto (taxas de compra), debêntures ANBIMA (taxas indicativas do
// mercado secundário) e a prateleira bancária da XP publicada no "Renda Fixa Hoje" do InfoMoney.
// Fontes públicas, sem login. Cada fonte falha sozinha: o radar guarda o que conseguiu e diz o que faltou.
import type { DB } from './db';
import type { Fetcher } from './quotes';
import { EMPTY_RADAR, num, parseRateText, type Radar, type RadarItem, type RadarKind, type RadarSource } from '../shared/radar';

const UA = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36' };

export const TESOURO_URL = 'https://www.tesourodireto.com.br/o/rentabilidade/investir';
export const anbimaDebUrl = (d: string) => `https://www.anbima.com.br/informacoes/merc-sec-debentures/arqs/db${d.slice(2, 4)}${d.slice(5, 7)}${d.slice(8, 10)}.txt`;
export const infoMoneyUrl = (d: string) => `https://www.infomoney.com.br/onde-investir/renda-fixa-hoje-${d.slice(8, 10)}${d.slice(5, 7)}${d.slice(0, 4)}/`;

/** "01/03/2031", "2031-03-01T00:00:00" → "2031-03-01" */
export function isoDate(s: string): string | null {
  const t = String(s ?? '').trim();
  let m = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = t.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  return null;
}

const MONTHS: Record<string, string> = {
  janeiro: '01', fevereiro: '02', marco: '03', março: '03', abril: '04', maio: '05', junho: '06',
  julho: '07', agosto: '08', setembro: '09', outubro: '10', novembro: '11', dezembro: '12',
};

function tesouroKind(name: string): RadarKind | null {
  if (/renda\+/i.test(name)) return 'Tesouro Renda+';
  if (/educa\+/i.test(name)) return 'Tesouro Educa+';
  if (/selic/i.test(name)) return 'Tesouro Selic';
  if (/prefixado/i.test(name)) return 'Tesouro Prefixado';
  if (/ipca/i.test(name)) return 'Tesouro IPCA+';
  return null;
}

interface TesouroBond {
  treasuryBondName?: string;
  investmentProfitabilityIndexerName?: string;
  investmentBondMinimumValue?: number | string;
  maturityDate?: string;
  lastMarketPricingDate?: string;
}

/** JSON de /o/rentabilidade/investir: títulos à venda com a taxa de compra. */
export function parseTesouro(json: unknown): RadarItem[] {
  const j = json as Record<string, unknown>;
  const lists = [j?.TesouroLegado, j?.Tesouro24x7, (j as { response?: unknown })?.response].filter(Array.isArray) as TesouroBond[][];
  const out: RadarItem[] = [];
  for (const b of lists.flat()) {
    const name = String(b.treasuryBondName ?? '').trim();
    const rateText = String(b.investmentProfitabilityIndexerName ?? '').trim();
    const maturity = isoDate(String(b.maturityDate ?? ''));
    const kind = tesouroKind(name);
    const rate = parseRateText(rateText);
    if (!name || !kind || !rate || !maturity || !Number.isFinite(rate.rate)) continue;
    out.push({
      id: `tesouro:${name}`,
      group: 'Tesouro',
      kind,
      name,
      issuer: 'Tesouro Nacional',
      basis: rate.basis,
      rate: rate.rate,
      rateText,
      maturity,
      taxFree: false,
      minInvestment: Number(b.investmentBondMinimumValue) || null,
      source: 'Tesouro Direto',
      asOf: isoDate(String(b.lastMarketPricingDate ?? '')) ?? '',
    });
  }
  return out;
}

/**
 * Arquivo dbAAMMDD.txt da ANBIMA (separado por "@", latin-1):
 * Código@Nome@Repac./Venc.@Índice/Correção@Taxa de Compra@Taxa de Venda@Taxa Indicativa@Desvio@Mín@Máx@PU@% PU Par@Duration@...
 * Nos IPCA a taxa indicativa é o juro real; nos "DI +" é o spread; nos "% do DI" é o percentual. "(*)" = incentivada (isenta de IR para PF).
 */
export function parseAnbimaDebentures(text: string, asOf: string): RadarItem[] {
  const out: RadarItem[] = [];
  for (const line of text.split(/\r?\n/)) {
    const f = line.split('@');
    if (f.length < 13) continue;
    const code = f[0].trim();
    if (!/^[A-Z0-9]{4,}\d{1,2}$/.test(code)) continue;
    const rawName = f[1].trim();
    const maturity = isoDate(f[2]);
    const index = f[3].trim().toUpperCase();
    const indicative = num(f[6]);
    if (!maturity || !Number.isFinite(indicative)) continue;
    const basis = /IPCA|IGP/.test(index) ? 'ipca' : /DI\s*\+/.test(index) ? 'cdi_plus' : /%\s*(DO\s*)?DI/.test(index) ? 'cdi_pct' : 'pre';
    const incentivized = rawName.includes('(*)');
    const issuer = rawName.replace(/\(\*+\)/g, '').trim();
    const rateText =
      basis === 'ipca' ? `IPCA + ${fmt(indicative)}%`
      : basis === 'cdi_plus' ? `CDI + ${fmt(indicative)}%`
      : basis === 'cdi_pct' ? `${fmt(indicative)}% do CDI`
      : `${fmt(indicative)}% a.a.`;
    out.push({
      id: `deb:${code}`,
      group: 'Crédito privado',
      kind: incentivized ? 'Debênture incentivada' : 'Debênture',
      name: `${code} · ${titleCase(issuer)}`,
      issuer: titleCase(issuer),
      code,
      basis,
      rate: indicative,
      rateText,
      maturity,
      taxFree: incentivized,
      duration: Number.isFinite(num(f[12])) ? num(f[12]) : null,
      source: 'ANBIMA (mercado secundário)',
      asOf,
    });
  }
  return out;
}

const fmt = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 4 });
const ACRONYMS = /\b(Xp|Btg|Bv|Bmg|Abc|Brb|Bndes|Csn|Cpfl|Cemig|Copel|Sabesp|Cvc|Mrv|Brf|Jbs|Gpa|Omni|Ccr|Edp|Cteep|Taesa|Ltda)\b/g;
const titleCase = (s: string) =>
  s
    .toLowerCase()
    .replace(/(^|[\s/(-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase())
    .replace(/(?<=\s)(Do|Da|De|Dos|Das|E)(?=\s)/g, (m) => m.toLowerCase())
    .replace(ACRONYMS, (m) => (m === 'Omni' ? m : m.toUpperCase()))
    .replace(/\bS\.?a\.?(?=\s|$)|\bS\/a\b/gi, 'S.A.');

function htmlText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<br\s*\/?>|<\/(p|div|li|h\d|strong|b)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#(\d+);/g, (_, c) => String.fromCharCode(Number(c)))
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s+/g, '\n');
}

/** "Renda Fixa Hoje" do InfoMoney: ofertas nomeadas ("CDB BANCO XP Taxa: 100% do CDI Vencimento: dezembro/2028") e o resumo das taxas máximas. */
export function parseInfoMoney(html: string, asOf: string): { items: RadarItem[]; highlights: string[] } {
  const text = htmlText(html);
  const items: RadarItem[] = [];
  const re = /\b(CDB|LCI|LCA|LC)\s+([^\n:]{2,60}?)\s*\n?\s*Taxa:\s*([^\n]+?)\s*\n?\s*Vencimento:\s*([a-zç]+)\s*(?:\/|de)\s*(\d{4})/gi;
  for (const m of text.matchAll(re)) {
    const kind = m[1].toUpperCase() as RadarKind;
    const issuer = titleCase(m[2].trim());
    const rateText = m[3].trim();
    const rate = parseRateText(rateText);
    const month = MONTHS[m[4].toLowerCase()];
    if (!rate || !month || !Number.isFinite(rate.rate)) continue;
    const maturity = `${m[5]}-${month}-15`;
    items.push({
      id: `xp:${kind}:${issuer}:${rateText}:${maturity}`,
      group: 'Bancários',
      kind,
      name: `${kind} ${issuer}`,
      issuer,
      basis: rate.basis,
      rate: rate.rate,
      rateText,
      maturity,
      taxFree: kind === 'LCI' || kind === 'LCA',
      source: 'XP (InfoMoney)',
      asOf,
    });
  }
  const highlights = [...new Set(
    text
      .split(/(?<=[.!?])\s+(?=[A-ZÀ-Ú])|\n/)
      .map((s) => s.trim())
      .filter((s) => /\b(CDBs?|LCIs?|LCAs?)\b/.test(s) && /\bat[ée]\s/i.test(s) && /\d+,\d+\s*%|\d+\s*%/.test(s) && s.length < 260),
  )].slice(0, 8);
  return { items, highlights };
}

const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

async function latest(fetcher: Fetcher, urlOf: (d: string) => string, today: string, back = 7) {
  let lastError = '';
  for (let k = 0; k <= back; k++) {
    const d = addDays(today, -k);
    const url = urlOf(d);
    try {
      const res = await fetcher(url, { headers: UA });
      if (res.ok) return { date: d, url, res };
      lastError = `HTTP ${res.status}`;
    } catch (e) {
      lastError = (e as Error).message;
    }
  }
  throw new Error(lastError || 'sem resposta');
}

/** Atualiza o radar uma vez por dia (ou na hora, com force). Mantém os dados antigos de uma fonte que falhou. */
export async function refreshRadar(db: DB, fetcher: Fetcher = fetch, today = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }), force = false): Promise<Radar> {
  const prev = db.getSetting<Radar>('radar', EMPTY_RADAR);
  const prevDay = prev.updatedAt ? new Date(prev.updatedAt).toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }) : null;
  if (!force && prevDay === today && prev.sources.every((s) => s.ok)) return prev;
  const sources: RadarSource[] = [];
  const items: RadarItem[] = [];
  let highlights = prev.highlights;
  const keep = (source: string) => prev.items.filter((i) => i.source === source);

  try {
    const res = await fetcher(TESOURO_URL, { headers: { ...UA, Accept: 'application/json' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const list = parseTesouro(await res.json());
    if (!list.length) throw new Error('nenhum título na resposta');
    items.push(...list);
    sources.push({ name: 'Tesouro Direto', url: TESOURO_URL, ok: true, asOf: list[0].asOf || today, count: list.length });
  } catch (e) {
    items.push(...keep('Tesouro Direto'));
    sources.push({ name: 'Tesouro Direto', url: TESOURO_URL, ok: false, count: 0, error: (e as Error).message });
  }

  try {
    const { date, url, res } = await latest(fetcher, anbimaDebUrl, addDays(today, -1));
    const buf = Buffer.from(await res.arrayBuffer());
    const list = parseAnbimaDebentures(new TextDecoder('latin1').decode(buf), date);
    if (!list.length) throw new Error('arquivo sem debêntures');
    items.push(...list);
    sources.push({ name: 'ANBIMA debêntures', url, ok: true, asOf: date, count: list.length });
  } catch (e) {
    items.push(...keep('ANBIMA (mercado secundário)'));
    sources.push({ name: 'ANBIMA debêntures', url: anbimaDebUrl(today), ok: false, count: 0, error: (e as Error).message });
  }

  try {
    const { date, url, res } = await latest(fetcher, infoMoneyUrl, today);
    const parsed = parseInfoMoney(await res.text(), date);
    if (!parsed.items.length && !parsed.highlights.length) throw new Error('matéria sem ofertas');
    items.push(...parsed.items);
    highlights = parsed.highlights;
    sources.push({ name: 'XP · Renda Fixa Hoje (InfoMoney)', url, ok: true, asOf: date, count: parsed.items.length });
  } catch (e) {
    items.push(...keep('XP (InfoMoney)'));
    sources.push({ name: 'XP · Renda Fixa Hoje (InfoMoney)', url: infoMoneyUrl(today), ok: false, count: 0, error: (e as Error).message });
  }

  const radar: Radar = { updatedAt: new Date().toISOString(), sources, items, highlights };
  db.setSetting('radar', radar);
  return radar;
}
