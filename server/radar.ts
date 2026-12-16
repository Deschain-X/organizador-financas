// Busca diária do Radar de produtos: Tesouro Direto (taxas de compra), debêntures ANBIMA (taxas indicativas do
// mercado secundário), a prateleira bancária da XP publicada no "Renda Fixa Hoje" do InfoMoney e as taxas de CDB,
// LCI, LCA e RDB que bancos e corretoras publicam nos dados abertos do Open Finance Brasil.
// Fontes públicas, sem login. Cada fonte falha sozinha: o radar guarda o que conseguiu e diz o que faltou.
import tls from 'node:tls';
import { buildCreditMarket, type CreditMarket } from '../shared/credit-market';
import { scoreRadarItems } from '../shared/credit-score';
import { recordCreditRun } from './credit';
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

// ---------- Open Finance Brasil: dados abertos de renda fixa bancária ----------
// Cada instituição participante publica, sem login, a distribuição das taxas praticadas em CDB, RDB, LCI e LCA
// (endpoint opendata-investments/v1/bank-fixed-incomes). O diretório público lista os endpoints de todas.

export const OPEN_FINANCE_DIRECTORY = 'https://data.directory.openbankingbrasil.org.br/participants';
export const OPEN_FINANCE_SOURCE = 'Open Finance (dados abertos)';
const OF_FAMILY = 'opendata-investments_bank-fixed-incomes';
const OF_BUSINESS = /empresas|jur[ií]dica|corporate|\bPJ\b/i;

export interface OpenFinanceEndpoint { name: string; url: string }

const plain = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Soma às raízes do Node as do sistema (no Windows inclui a ICP-Brasil, usada por vários bancos no Open Finance). */
export function trustSystemCertificates() {
  try {
    const t = tls as typeof tls & { getCACertificates?: (k: string) => string[]; setDefaultCACertificates?: (c: string[]) => void };
    if (!t.getCACertificates || !t.setDefaultCACertificates) return;
    t.setDefaultCACertificates([...new Set([...t.getCACertificates('default'), ...t.getCACertificates('system')])]);
  } catch (e) {
    console.warn('[radar] certificados do sistema:', (e as Error).message);
  }
}

/** "Neon Financeira - Credito, Financiamento e Investimento S.A." → "Neon Financeira"; "Bco" → "Banco". */
export function shortIssuer(name: string): string {
  const t = name
    .replace(/\s+-\s+.*$/, '')
    .replace(/\s*-\s*(Cr[eé]dito|Sociedade).*$/i, '')
    .replace(/\b(Sociedade de Cr[eé]dito|Cr[eé]dito,? Financiamento e Investimento|Banco M[uú]ltiplo|Bco M[uú]ltiplo|M[uú]ltiplo)\b.*$/i, '')
    .replace(/\bS\.?\/?A\.?(?=\s|$)|\bLtda\.?/gi, '')
    .replace(/^Bco\b/i, 'Banco')
    .replace(/[\s,.-]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();
  return t || name;
}

/** Endpoints de renda fixa bancária do diretório, um por URL, com o nome comercial voltado a pessoa física. */
export function openFinanceEndpoints(participants: unknown): OpenFinanceEndpoint[] {
  const byUrl = new Map<string, string[]>();
  const orgOf = new Map<string, string>();
  for (const org of Array.isArray(participants) ? participants : []) {
    if (org?.Status && org.Status !== 'Active') continue;
    for (const srv of org?.AuthorisationServers ?? []) {
      for (const r of srv?.ApiResources ?? []) {
        if (r?.ApiFamilyType !== OF_FAMILY) continue;
        for (const e of r?.ApiDiscoveryEndpoints ?? []) {
          const url = String(e?.ApiEndpoint ?? '').trim();
          if (!/^https:\/\//.test(url)) continue;
          const name = String(srv?.CustomerFriendlyName || org?.OrganisationName || '').trim();
          byUrl.set(url, [...(byUrl.get(url) ?? []), name]);
          orgOf.set(url, String(org?.OrganisationName ?? ''));
        }
      }
    }
  }
  const out: OpenFinanceEndpoint[] = [];
  for (const [url, names] of byUrl) {
    const pf = names.filter((n) => n && !OF_BUSINESS.test(n));
    if (!pf.length) continue; // só atende empresas
    // Vários nomes no mesmo endpoint (Itaú e Íon): fica o que aparece na razão social, senão o mais curto.
    const org = plain(orgOf.get(url) ?? '');
    const pick = [...pf].sort((a, b) => Number(org.includes(plain(b).split(' ')[0])) - Number(org.includes(plain(a).split(' ')[0])) || a.length - b.length)[0];
    const name = pick.replace(/\s+(S\.?A\.?|Pessoa F[ií]sica|PF)$/i, '').trim();
    out.push({ name, url });
  }
  return out;
}

/** "1_360" → até 360 dias; "361_1080"; "1081+" (sem fim: um ano a mais que o começo). */
export function openFinanceTerm(period: string): { days: number; label: string } | null {
  const t = String(period ?? '').trim();
  let m = t.match(/^(\d+)_(\d+)$/);
  const lo = m ? Number(m[1]) : (t.match(/^(\d+)\+$/) ? Number(t.match(/^(\d+)\+$/)![1]) : NaN);
  if (!Number.isFinite(lo)) return null;
  const hi = m ? Number(m[2]) : NaN;
  const yrs = (d: number) => Math.round(d / 360);
  if (Number.isFinite(hi)) {
    const label = lo <= 1 ? (hi <= 360 ? `até ${hi <= 180 ? `${Math.round(hi / 30)} meses` : '1 ano'}` : `até ${yrs(hi)} anos`) : `${lo <= 361 ? '1' : yrs(lo)} a ${yrs(hi)} anos`;
    return { days: hi, label };
  }
  return { days: lo + 365, label: `mais de ${yrs(lo - 1)} anos` };
}

interface OfPrice { value?: string | number; operationRate?: string | number }
interface OfRow {
  issuerInstitutionCnpjNumber?: string;
  issuerInstitutionName?: string;
  investmentType?: string;
  index?: { indexer?: string; issueRemunerationRate?: { prices?: OfPrice[]; minimum?: string | number; maximum?: string | number } };
  investmentConditions?: { minimumAmount?: string | number; expirationPeriod?: string };
  targetAudience?: string;
}

const OF_KINDS: Record<string, RadarKind> = { CDB: 'CDB', RDB: 'RDB', LCI: 'LCI', LCA: 'LCA' };
const pctTxt = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
const ofRateText = (basis: RadarItem['basis'], v: number) =>
  basis === 'cdi_pct' ? `${pctTxt(v)}% do CDI` : basis === 'ipca' ? `IPCA + ${pctTxt(v)}%` : `${pctTxt(v)}% a.a.`;

const ofRangeText = (basis: RadarItem['basis'], lo: number, hi: number) =>
  basis === 'cdi_pct' ? `${pctTxt(lo)}% a ${pctTxt(hi)}% do CDI` : basis === 'ipca' ? `IPCA + ${pctTxt(lo)}% a ${pctTxt(hi)}%` : `${pctTxt(lo)}% a ${pctTxt(hi)}% a.a.`;

/** Uma linha do Open Finance → taxa mais praticada (a faixa com mais operações) e o intervalo. */
function ofRow(r: OfRow): { kind: RadarKind; basis: RadarItem['basis']; rate: number; min: number; max: number; term: { days: number; label: string }; minAmount: number | null } | null {
  if (r.targetAudience && r.targetAudience !== 'PESSOA_NATURAL') return null;
  const kind = OF_KINDS[String(r.investmentType ?? '').toUpperCase()];
  const indexer = String(r.index?.indexer ?? '').toUpperCase();
  const basis = /^(CDI|DI|SELIC)$/.test(indexer) ? 'cdi_pct' : indexer === 'PRE_FIXADO' ? 'pre' : /IPCA|IGP/.test(indexer) ? 'ipca' : null;
  const term = openFinanceTerm(String(r.investmentConditions?.expirationPeriod ?? ''));
  if (!kind || !basis || !term) return null;
  const irr = r.index?.issueRemunerationRate;
  const bands = (irr?.prices ?? []).map((p) => ({ v: Number(p.value) * 100, w: Number(p.operationRate) })).filter((p) => p.v > 0 && Number.isFinite(p.v));
  const lo = Number(irr?.minimum) * 100;
  const hi = Number(irr?.maximum) * 100;
  const weighted = bands.filter((p) => p.w > 0).sort((a, b) => b.w - a.w || b.v - a.v)[0];
  const rate = weighted?.v ?? (hi > 0 ? hi : lo > 0 ? lo : bands[0]?.v);
  if (!Number.isFinite(rate) || !rate) return null;
  // Fora do plausível é erro de unidade na fonte (ex.: 0,95 em vez de 95%).
  const plausible = (v: number) => (basis === 'cdi_pct' ? v >= 50 && v <= 250 : basis === 'pre' ? v >= 3 && v <= 40 : v > 0 && v <= 20);
  if (!plausible(rate)) return null;
  const vals = [rate, ...(bands.length ? bands.filter((b) => b.w > 0).map((b) => b.v) : [lo, hi])].filter(plausible);
  const minAmount = Number(r.investmentConditions?.minimumAmount);
  return { kind, basis, rate, min: Math.min(...vals), max: Math.max(...vals), term, minAmount: minAmount > 0 ? minAmount : null };
}

/**
 * Linhas de bank-fixed-incomes de um distribuidor → itens do radar, um por emissor + tipo + indexador + faixa de prazo
 * (a mais alta das taxas mais praticadas do grupo, com o intervalo de todas). O vencimento vira o fim da faixa.
 */
export function parseOpenFinance(rows: unknown[], distributor: string, asOf: string): RadarItem[] {
  const groups = new Map<string, { r: NonNullable<ReturnType<typeof ofRow>>; issuer: string; cnpj: string; min: number; max: number; minAmount: number | null }>();
  for (const raw of rows) {
    const row = raw as OfRow;
    const r = ofRow(row);
    if (!r) continue;
    const cnpj = String(row.issuerInstitutionCnpjNumber ?? '').replace(/\D/g, '');
    const issuer = shortIssuer(titleCase(String(row.issuerInstitutionName ?? '').replace(/\s+/g, ' ').trim())) || distributor;
    const key = `${cnpj || issuer}:${r.kind}:${r.basis}:${r.term.days}`;
    const g = groups.get(key);
    if (!g) {
      groups.set(key, { r, issuer, cnpj, min: r.min, max: r.max, minAmount: r.minAmount });
      continue;
    }
    if (r.rate > g.r.rate) g.r = r;
    g.min = Math.min(g.min, r.min);
    g.max = Math.max(g.max, r.max);
    if (r.minAmount != null) g.minAmount = g.minAmount == null ? r.minAmount : Math.min(g.minAmount, r.minAmount);
  }
  return [...groups.entries()].map(([key, g]) => ({
    id: `of:${distributor}:${key}`,
    group: 'Bancários' as const,
    kind: g.r.kind,
    name: `${g.r.kind} ${g.issuer}`,
    issuer: g.issuer,
    basis: g.r.basis,
    rate: Math.round(g.r.rate * 100) / 100,
    rateText: ofRateText(g.r.basis, g.r.rate),
    rateRange: g.max - g.min >= 0.01 ? ofRangeText(g.r.basis, g.min, g.max) : undefined,
    maturity: addDays(asOf, g.r.term.days),
    maturityLabel: g.r.term.label,
    distributor,
    issuerCnpj: g.cnpj || undefined,
    taxFree: g.r.kind === 'LCI' || g.r.kind === 'LCA',
    minInvestment: g.minAmount,
    source: OPEN_FINANCE_SOURCE,
    asOf,
  }));
}

/** Busca todas as páginas de um endpoint (até maxPages), com prazo por requisição. */
async function fetchOpenFinance(fetcher: Fetcher, url: string, maxPages = 40): Promise<unknown[]> {
  const rows: unknown[] = [];
  for (let page = 1; page <= maxPages; page++) {
    const res = await fetcher(`${url}?page=${page}&page-size=1000`, { headers: { ...UA, Accept: 'application/json' }, signal: AbortSignal.timeout(25_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const j = (await res.json()) as { data?: unknown[]; meta?: { totalPages?: number } };
    rows.push(...(Array.isArray(j.data) ? j.data : []));
    if (!(Number(j.meta?.totalPages) > page)) break;
  }
  return rows;
}

/** Varre os distribuidores do diretório com poucas conexões ao mesmo tempo. Cada um falha sozinho. */
export async function loadOpenFinance(fetcher: Fetcher, asOf: string, concurrency = 8): Promise<{ items: RadarItem[]; ok: string[]; failed: string[] }> {
  const dir = await fetcher(OPEN_FINANCE_DIRECTORY, { headers: { ...UA, Accept: 'application/json' }, signal: AbortSignal.timeout(60_000) });
  if (!dir.ok) throw new Error(`diretório HTTP ${dir.status}`);
  const endpoints = openFinanceEndpoints(await dir.json());
  if (!endpoints.length) throw new Error('diretório sem endpoints de renda fixa');
  const items: RadarItem[] = [];
  const ok: string[] = [];
  const failed: string[] = [];
  const seen = new Map<string, RadarItem[]>();
  let next = 0;
  const worker = async () => {
    while (next < endpoints.length) {
      const ep = endpoints[next++];
      try {
        const list = parseOpenFinance(await fetchOpenFinance(fetcher, ep.url), ep.name, asOf);
        if (!list.length) continue;
        // Duas marcas do mesmo grupo com a mesma prateleira (BTG Banking e BTG Investimentos): uma linha só, com os dois nomes.
        const sig = list.map((i) => `${i.kind}|${i.issuer}|${i.basis}|${i.rate}|${i.maturityLabel}`).sort().join('\n');
        const twin = seen.get(sig);
        if (twin) {
          const both = `${twin[0].distributor} / ${ep.name}`;
          for (const i of twin) { i.distributor = both; i.id = i.id.replace(/^of:[^:]*:/, `of:${both}:`); }
        } else {
          seen.set(sig, list);
          items.push(...list);
        }
        ok.push(ep.name);
      } catch {
        failed.push(ep.name);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, endpoints.length) }, worker));
  return { items, ok: [...new Set(ok)].sort(), failed: [...new Set(failed)].sort() };
}

/**
 * Ponto único onde todo produto importado recebe o score de risco do emissor (shared/credit-score.ts).
 * A cada importação: mede o sinal de mercado do dia (quanto cada emissor paga acima dos pares), guarda na base
 * ('creditMarket', que a carteira também lê) e pontua todos os itens com ele. Emissor sem pesquisa sai estimado pela taxa.
 */
export type RadarScorer = (item: RadarItem) => RadarItem['score'];
let scorer: RadarScorer | null = null;
/** Só para testes: troca a função de score. */
export const setRadarScorer = (fn: RadarScorer | null) => { scorer = fn; };
export function applyScores(items: RadarItem[], cdi = 14, today = new Date().toISOString().slice(0, 10)): CreditMarket {
  const market = buildCreditMarket(items, cdi, today);
  if (scorer) {
    for (const i of items) {
      try { i.score = scorer(i) ?? null; } catch { i.score = null; }
    }
  } else {
    scoreRadarItems(items, market);
  }
  return market;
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

  try {
    const of = await loadOpenFinance(fetcher, today);
    if (!of.items.length) throw new Error(of.failed.length ? `nenhuma instituição respondeu (${of.failed.length} falharam)` : 'sem ofertas para pessoa física');
    items.push(...of.items);
    sources.push({
      name: `Open Finance · ${of.ok.length} bancos e corretoras`,
      url: OPEN_FINANCE_DIRECTORY,
      ok: true,
      asOf: today,
      count: of.items.length,
      error: of.failed.length ? `sem resposta: ${of.failed.join(', ')}` : null,
    });
  } catch (e) {
    items.push(...keep(OPEN_FINANCE_SOURCE));
    sources.push({ name: 'Open Finance (bancos e corretoras)', url: OPEN_FINANCE_DIRECTORY, ok: false, count: 0, error: (e as Error).message });
  }

  const market = applyScores(items, db.referenceRate(), today);
  const radar: Radar = { updatedAt: new Date().toISOString(), sources, items, highlights };
  db.setSetting('radar', radar);
  db.setSetting('creditMarket', market);
  recordCreditRun(db, today, 'radar');
  return radar;
}
