// Sinal de mercado automático para o score de crédito: a cada importação do radar, mede quanto cada emissor paga
// ACIMA dos melhores pagadores de produtos parecidos (mesmo tipo de taxa, mesma isenção de IR, prazo parecido).
// Função pura: recebe os itens do radar e devolve um sinal por emissor (por CNPJ, código do papel e nome).
//
// Por que contra os pares e não contra o Tesouro: debênture incentivada (isenta) e LCA pagam menos que o Tesouro por
// causa da isenção, e CDB de grande banco paga menos por liquidez e distribuição. A régua do dia é o 10º percentil do
// grupo (os emissores mais sólidos pagam o mínimo); o excesso sobre ela, em pontos percentuais ao ano, é o prêmio de
// risco que o mercado cobra daquele emissor. PD = (excesso − 0,6 p.p. de liquidez) ÷ 60% de perda, no mínimo 0,3%
// (a régua é o melhor pagador do dia, e até um brAAA paga uns 0,5 p.p. acima dela por liquidez e tamanho de emissão).
import type { RadarItem } from './radar';

export interface MarketObs {
  /** Mediana do excesso sobre a régua dos pares, em p.p. ao ano. */
  excess: number;
  /** Chance de calote em 1 ano implícita. */
  pd: number;
  /** Quantos produtos do emissor entraram na conta. */
  n: number;
  /** Fonte dos dados (ANBIMA mercado secundário, Open Finance...). */
  source: string;
  /** 'secundário' = taxa negociada (ANBIMA); 'oferta' = taxa de prateleira de banco/corretora (sinal mais fraco). */
  kind: 'secundário' | 'oferta';
  asOf: string;
  name: string;
  /** Exemplo legível: "AALM12: CDI + 0,88% (0,4 p.p. acima dos pares)". */
  example: string;
}

export interface CreditMarket {
  asOf: string | null;
  cdi: number;
  /** Chaves: "cnpj:12345678" (raiz do CNPJ), "code:MOVI37", "name:NOME NORMALIZADO". */
  byKey: Record<string, MarketObs>;
}

export const EMPTY_CREDIT_MARKET: CreditMarket = { asOf: null, cdi: 14, byKey: {} };

const LIQUIDITY = 0.6; // p.p.
const MIN_PD = 0.003;
const LGD = 0.6;
const MIN_GROUP = 8;

export const normName = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
export const cnpjRoot = (c?: string | null) => {
  const d = (c ?? '').replace(/\D/g, '');
  return d.length >= 8 ? d.padStart(14, '0').slice(0, 8) : null;
};

/** Taxa em p.p. ao ano comparável dentro do mesmo tipo de taxa (% do CDI vira pontos sobre/abaixo do CDI). */
const level = (i: RadarItem, cdi: number) => (i.basis === 'cdi_pct' ? ((i.rate - 100) / 100) * cdi : i.rate);

const years = (i: RadarItem, today: string) => {
  if (i.duration) return i.duration / 252;
  const t = Date.parse(i.maturity) - Date.parse(today);
  return Number.isFinite(t) ? Math.max(0, t / (365.25 * 86_400_000)) : 2;
};
const termBucket = (y: number) => (y < 1 ? 'a' : y < 3 ? 'b' : y < 5 ? 'c' : 'd');

const segment = (i: RadarItem) => (i.group === 'Crédito privado' ? 'secundário' : 'oferta');

function quantile(xs: number[], q: number) {
  const s = [...xs].sort((a, b) => a - b);
  const k = (s.length - 1) * q;
  const lo = Math.floor(k);
  return s[lo] + (s[Math.min(lo + 1, s.length - 1)] - s[lo]) * (k - lo);
}
const median = (xs: number[]) => quantile(xs, 0.5);

export const marketObsPd = (excess: number) => Math.min(0.6, Math.max(MIN_PD, (excess - LIQUIDITY) / 100 / LGD));

const fmt = (x: number, d = 2) => x.toFixed(d).replace('.', ',');

export function buildCreditMarket(items: RadarItem[], cdi: number, today: string): CreditMarket {
  const credit = items.filter((i) => i.group !== 'Tesouro' && Number.isFinite(i.rate) && i.rate > 0);
  // Régua do dia por grupo de pares; grupos pequenos caem para o grupo sem o corte de prazo.
  const keyOf = (i: RadarItem, withTerm: boolean) =>
    [segment(i), i.basis, i.taxFree ? 'isento' : 'tributado', withTerm ? termBucket(years(i, today)) : '*'].join('|');
  const groups = new Map<string, number[]>();
  for (const i of credit) {
    for (const w of [true, false]) {
      const k = keyOf(i, w);
      const g = groups.get(k) ?? [];
      g.push(level(i, cdi));
      groups.set(k, g);
    }
  }
  const floor = (i: RadarItem) => {
    const g = groups.get(keyOf(i, true))!;
    return quantile(g.length >= MIN_GROUP ? g : groups.get(keyOf(i, false))!, 0.1);
  };

  // Um emissor pode ter vários produtos: o sinal é a mediana dos excessos (menos ruído que um papel só).
  const perIssuer = new Map<string, { items: RadarItem[]; ex: number[] }>();
  for (const i of credit) {
    const id = cnpjRoot(i.issuerCnpj) ? `cnpj:${cnpjRoot(i.issuerCnpj)}` : `name:${normName(i.issuer)}`;
    const e = perIssuer.get(id) ?? { items: [], ex: [] };
    e.items.push(i);
    e.ex.push(level(i, cdi) - floor(i));
    perIssuer.set(id, e);
  }

  const byKey: Record<string, MarketObs> = {};
  let asOf: string | null = null;
  for (const [id, e] of perIssuer) {
    const excess = Math.max(0, median(e.ex));
    const first = e.items[0];
    const kind = e.items.some((i) => segment(i) === 'secundário') ? 'secundário' : 'oferta';
    const ex0 = Math.max(0, e.ex[0]);
    const obs: MarketObs = {
      excess,
      pd: marketObsPd(excess),
      n: e.items.length,
      source: first.source,
      kind,
      asOf: first.asOf,
      name: first.issuer,
      example: `${first.code ?? first.kind}: ${first.rateText} (${fmt(ex0, 1)} p.p. acima dos pares)`,
    };
    if (!asOf || first.asOf > asOf) asOf = first.asOf;
    byKey[id] = obs;
    byKey[`name:${normName(first.issuer)}`] ??= obs;
    for (const i of e.items) if (i.code) byKey[`code:${i.code.toUpperCase()}`] = { ...obs, excess: Math.max(0, level(i, cdi) - floor(i)), pd: marketObsPd(level(i, cdi) - floor(i)), n: 1, example: `${i.code}: ${i.rateText} (${fmt(Math.max(0, level(i, cdi) - floor(i)), 1)} p.p. acima dos pares)` };
  }
  return { asOf, cdi, byKey };
}

/** Acha o sinal de mercado de um emissor ou papel. Código do papel primeiro (é o mais exato), depois CNPJ e nome. */
export function marketFor(m: CreditMarket | null | undefined, q: { code?: string | null; cnpj?: string | null; name?: string | null; cnpjs?: string[] }): MarketObs | null {
  if (!m) return null;
  const code = q.code?.trim().toUpperCase();
  if (code && m.byKey[`code:${code}`]) return m.byKey[`code:${code}`];
  for (const c of [q.cnpj, ...(q.cnpjs ?? [])]) {
    const r = cnpjRoot(c);
    if (r && m.byKey[`cnpj:${r}`]) return m.byKey[`cnpj:${r}`];
  }
  if (q.name) return m.byKey[`name:${normName(q.name)}`] ?? null;
  return null;
}
