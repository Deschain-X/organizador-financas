// Base única da carteira. Cada aplicação é calculada uma vez aqui: valor a mercado e na curva, custo e data de compra,
// pagamentos recebidos, ganho e taxa esperada. Todas as telas (placar, patrimônio, carteira, fichas, desempenho,
// projeções, crescimento) leem destas posições em vez de refazer as contas. Trocar "a mercado | na curva" troca a base
// inteira de uma vez.
import type { Dashboard, Investment } from './types';
import { curveValue, projectedAnnualRate } from './history';
import { receivedByInvestment, type ReceivedSummary } from './income';
import { fundProfile } from './funds';
import { paysAlongTheWay } from './report';
import { indexerOf, subclassOf } from './subclass';
import { creditOf, FGC_LIMIT, FGC_PRODUCT, productRisk, type CreditView, type CreditMissing, type ProductRisk } from './credit-score';

export type Mode = 'mercado' | 'curva';

const DAY = 86_400_000;
const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);

export interface Position {
  /** A aplicação como o banco informa (valores a mercado). */
  inv: Investment;
  id: string;
  /** Líquido de IR, a mercado (o que entra no patrimônio a mercado). */
  market: number;
  /** Bruto, a mercado (antes do IR). */
  gross: number;
  /** Pela taxa contratada. Ativos sem curva (fundos, ações, manuais) = valor de mercado. */
  curve: number;
  /** Valor no modo escolhido: entra nos totais, alocação, patrimônio por banco e projeções. */
  value: number;
  /** Valor bruto no modo escolhido, para medir ganho e comparar com CDI/IPCA (que são brutos). */
  grossValue: number;
  /** Aplicado: o do banco ou, em fundos com vários aportes, o custo médio das cotas de hoje. */
  cost: number | null;
  boughtOn: string | null;
  heldDays: number | null;
  /** Juros, aluguéis, rendimentos e amortizações que caíram na conta. */
  received: ReceivedSummary;
  /** Ganho = valor bruto (no modo) + juros recebidos − aplicado. Amortização não soma: o banco já abate do aplicado. */
  gain: number | null;
  gainPct: number | null;
  /** Só com 6+ meses: antes disso a oscilação do preço distorce a conta. */
  annualPct: number | null;
  /** Ganho estimado pela taxa contratada (pagamentos de antes do extrato não aparecem). */
  gainEstimated: boolean;
  /** Taxa esperada ao ano no modo: na curva, a contratada; a mercado, a que o preço de hoje dá até o vencimento. */
  expectedRate: number | null;
  /** Tipo dentro da classe (ex.: CRI, Bancários com FGC, Multimercado, Bonds); null quando a classe não se divide. */
  subclass: string | null;
  /** Renda fixa e Tesouro: Pós-fixado (CDI), Inflação (IPCA+) ou Prefixado. */
  indexer: string | null;
  /** Para o Desempenho: null quando não há como comparar (o motivo vem em trackMissing). */
  track: Track | null;
  trackMissing: string | null;
  /** Score de risco de crédito do emissor/devedor (null quando não é crédito: ações, FII, multimercado, ouro). */
  credit: CreditView | CreditMissing | null;
  /** Papéis com FGC (CDB/LCI/LCA/LC/RDB): quanto há no mesmo banco e se passa do limite de R$ 250 mil por CPF. */
  fgc: { issuerTotal: number; overLimit: boolean } | null;
  /** Passou do vencimento e o banco ainda lista: o dinheiro deve ter caído (ou está para cair) na conta. */
  matured: boolean;
  /** Risco do produto (0 a 100) na régua única: já conta o FGC. null quando não é crédito ou não tem nota. */
  risk: ProductRisk | null;
}

/**
 * Linha de comparação da aplicação com CDI e IPCA: quanto entrou, quando, e quanto vale hoje (bruto, no modo, com o que
 * já pagou). Real quando o extrato cobre tudo; estimada quando falta histórico, e diz como.
 */
export interface Track {
  applied: number;
  since: string;
  value: number;
  /** real: valor de hoje + pagamentos do extrato. taxa: papel que paga juros comprado antes do extrato, rendimento
   *  pela taxa contratada desde a compra (a mercado, ajustado pelo preço de hoje). 12m: sem valor de compra, usa a
   *  rentabilidade dos últimos 12 meses informada pelo banco. acompanhado: sem data de compra, mede desde o primeiro dia
   *  em que o app registrou o valor (com o que pagou desde então). */
  basis: 'real' | 'taxa' | '12m' | 'acompanhado';
}

export interface Model {
  mode: Mode;
  today: string;
  positions: Position[];
  byId: Map<string, Position>;
  /** Soma de (na curva − a mercado) das aplicações. */
  curveDelta: number;
  /** Totais da carteira nos dois modos. */
  invested: { market: number; curve: number; value: number };
  /** Ganho da carteira de hoje desde a compra: um número só, usado em todas as telas. */
  gains: { gain: number; cost: number; pct: number | null; count: number; estimated: number; withoutCost: number };
  /** Primeira data com extrato: pagamentos anteriores não aparecem. */
  statementSince: string | null;
}

/**
 * Curva de papel que paga juros, com o último pagamento visto no extrato: os juros recomeçam do zero a cada pagamento.
 * IPCA+: o principal segue corrigido pelo IPCA desde a compra; a parte fixa recomeça. CDI/pré: tudo recomeça.
 * Sem pagamento no extrato, fica a estimativa geral (curveValue).
 */
function curveAfterCoupons(i: Investment, rec: ReceivedSummary, today: string, r: Dashboard['rates']): number | null {
  if (!isFixedIncome(i) || i.source === 'manual' || !i.amountOriginal || !i.purchaseDate) return null;
  if (i.gross && i.gross - i.balance > 1) return null;
  const last = rec.payments.find((p) => p.kind === 'juros' && p.date >= i.purchaseDate!)?.date;
  if (!last || rec.amortization > 0) return null;
  const contracted = projectedAnnualRate(i, r);
  if (contracted === null) return null;
  const yrs = (a: string) => days(a, today) / 365;
  const type = i.rateType?.toUpperCase() ?? '';
  if (type && type !== 'CDI' && type !== 'SELIC' && i.fixedRate != null)
    return i.amountOriginal * (1 + r.ipca / 100) ** yrs(i.purchaseDate) * (1 + i.fixedRate / 100) ** yrs(last);
  return i.amountOriginal * (1 + contracted / 100) ** yrs(last);
}

/** Dias mínimos de acompanhamento antes de comparar com o CDI (menos que isso é só ruído de preço). */
const MIN_TRACK_DAYS = 30;

const shiftYear = (d: string, n: number) => `${Number(d.slice(0, 4)) + n}${d.slice(4)}`;

const isFixedIncome = (i: Investment) => i.assetClass === 'Renda fixa' || i.assetClass === 'Tesouro Direto';

/** Taxa ao ano a mercado: quem leva até o vencimento ganha a contratada mais a diferença entre curva e preço de hoje. */
function rateAtMarket(i: Investment, contracted: number, curve: number, today: string): number {
  if (!i.dueDate || i.balance <= 0 || !isFixedIncome(i)) return contracted;
  const years = (Date.parse(i.dueDate) - Date.parse(today)) / (365 * DAY);
  if (years < 0.5) return contracted;
  return ((1 + contracted / 100) * (curve / i.balance) ** (1 / years) - 1) * 100;
}

export function buildModel(data: Pick<Dashboard, 'investments' | 'recentTransactions' | 'rates' | 'firstSeen' | 'creditMarket'>, mode: Mode, today: string): Model {
  const active = data.investments.filter((i) => i.status !== 'withdrawn');
  const received = receivedByInvestment(active, data.recentTransactions);
  const statementSince = data.recentTransactions.reduce<string | null>((m, t) => (!m || t.date < m ? t.date : m), null);
  const positions = active.map((i): Position => {
    const rec = received.get(i.id) ?? { interest: 0, amortization: 0, payments: [], since: statementSince, complete: false, paid: null };
    const market = i.balance;
    const gross = Math.max(i.gross ?? market, market);
    const curve = curveAfterCoupons(i, rec, today, data.rates) ?? curveValue(i, today, data.rates);
    const value = mode === 'curva' ? curve : market;
    const grossValue = mode === 'curva' ? curve : gross;
    const listed = i.amountOriginal && i.amountOriginal > 0 ? i.amountOriginal : i.costBasis && i.costBasis > 0 ? i.costBasis : null;
    // O que saiu da conta na compra (com ágio e juros comprados) vale mais que o aplicado "limpo" da corretora,
    // desde que bata com ele (senão houve outra compra fora do extrato ou venda parcial).
    const cost = listed && rec.paid && rec.paid >= listed * 0.9 && rec.paid <= listed * 1.2 ? rec.paid : listed;
    const boughtOn = i.purchaseDate ?? i.costDate ?? null;
    const heldDays = boughtOn ? days(boughtOn, today) : null;
    const end = grossValue + rec.interest;
    let gain = cost ? end - cost : null;
    let gainPct = cost ? (end / cost - 1) * 100 : null;
    let annualPct = cost && heldDays && heldDays >= 180 && end > 0 ? ((end / cost) ** (365 / heldDays) - 1) * 100 : null;
    const contracted = projectedAnnualRate(i, data.rates);
    const expectedRate =
      contracted !== null ? (mode === 'curva' ? contracted : rateAtMarket(i, contracted, curve, today)) : fundProfile(i)?.expectedRate ?? i.twelveMonthRate ?? null;
    let track: Track | null = null;
    let trackMissing: string | null = null;
    const pays = paysAlongTheWay(i) && !rec.complete;
    if (cost && boughtOn && !pays) track = { applied: cost, since: boughtOn, value: end, basis: 'real' };
    else if (cost && boughtOn && contracted !== null && heldDays !== null && curve > 0)
      // Pagamentos de antes do extrato não aparecem: o rendimento desde a compra sai da taxa contratada, e a mercado
      // ainda leva a diferença entre o preço de hoje e a curva.
      track = { applied: cost, since: boughtOn, value: cost * (1 + contracted / 100) ** (heldDays / 365) * (grossValue / curve), basis: 'taxa' };
    else if (i.twelveMonthRate != null && grossValue > 0)
      track = { applied: grossValue / (1 + i.twelveMonthRate / 100), since: shiftYear(today, -1), value: grossValue, basis: '12m' };
    else if (data.firstSeen?.[i.id] && grossValue > 0) {
      const f = data.firstSeen[i.id];
      const start = Math.max(f.gross ?? 0, f.balance);
      const paid = rec.payments.filter((x) => x.kind === 'juros' && x.date > f.date).reduce((s2, x) => s2 + x.amount, 0);
      if (start > 0 && days(f.date, today) >= MIN_TRACK_DAYS) track = { applied: start, since: f.date, value: grossValue + paid, basis: 'acompanhado' };
      else trackMissing = `Sem data de compra: o app acompanha desde ${f.date.split('-').reverse().join('/')} e passa a comparar após ${MIN_TRACK_DAYS} dias`;
    } else if (cost && boughtOn) trackMissing = 'Paga rendimentos pelo caminho, foi comprada antes do extrato e não tem taxa contratada nem rentabilidade de 12 meses';
    else trackMissing = 'Sem valor de compra e sem rentabilidade de 12 meses informada pelo banco';
    // Papel que paga juros comprado antes do extrato: o ganho com só os pagamentos visíveis sairia baixo demais.
    // Carteira, ficha e Desempenho usam a mesma estimativa pela taxa contratada (marcada em gainEstimated).
    const gainEstimated = track?.basis === 'taxa';
    if (gainEstimated && track) {
      gain = track.value - track.applied;
      gainPct = (track.value / track.applied - 1) * 100;
      annualPct = heldDays && heldDays >= 180 ? ((track.value / track.applied) ** (365 / heldDays) - 1) * 100 : null;
    }
    return { inv: i, id: i.id, market, gross, curve, value, grossValue, cost, boughtOn, heldDays, received: rec, gain, gainPct, annualPct, gainEstimated, expectedRate, track, trackMissing, subclass: subclassOf(i), indexer: indexerOf(i), credit: creditOf(i, today, data.creditMarket), fgc: null, matured: !!i.dueDate && i.dueDate < today && i.balance > 0, risk: null };
  });
  // FGC: soma por banco (CPF único) dos papéis garantidos; o limite é de R$ 250 mil por instituição.
  const fgcPapers = positions.filter((p) => FGC_PRODUCT.test(p.inv.name) && p.credit && p.credit.value !== null && (p.credit as CreditView).kind === 'banco');
  const fgcTotals = new Map<string, number>();
  for (const p of fgcPapers) {
    const k = (p.credit as CreditView).issuerId;
    fgcTotals.set(k, (fgcTotals.get(k) ?? 0) + Math.max(p.market, p.curve));
  }
  for (const p of fgcPapers) {
    const t = fgcTotals.get((p.credit as CreditView).issuerId)!;
    p.fgc = { issuerTotal: t, overLimit: t > FGC_LIMIT };
  }
  for (const p of positions) {
    if (!p.credit || p.credit.value === null) continue;
    const c = p.credit as CreditView;
    p.risk = productRisk(c.value, c.pd, p.fgc, c.kind === 'soberano');
  }
  const sum = (f: (p: Position) => number) => positions.reduce((s, p) => s + f(p), 0);
  const withGain = positions.filter((p) => p.gain !== null && p.cost !== null);
  const gainTotal = withGain.reduce((s, p) => s + p.gain!, 0);
  const costTotal = withGain.reduce((s, p) => s + p.cost!, 0);
  const marketTotal = sum((p) => p.market);
  const curveTotal = sum((p) => p.curve);
  return {
    mode,
    today,
    positions,
    byId: new Map(positions.map((p) => [p.id, p])),
    curveDelta: curveTotal - marketTotal,
    invested: { market: marketTotal, curve: curveTotal, value: mode === 'curva' ? curveTotal : marketTotal },
    gains: {
      gain: gainTotal, cost: costTotal, pct: costTotal > 0 ? (gainTotal / costTotal) * 100 : null, count: withGain.length,
      estimated: withGain.filter((p) => p.gainEstimated).length, withoutCost: positions.length - withGain.length,
    },
    statementSince,
  };
}

/**
 * O painel inteiro na forma escolhida, derivado da base: cada aplicação vale o valor do modo, e os totais, a alocação,
 * a evolução mês a mês e o rendimento acompanham. As telas recebem isto e não precisam saber do modo para somar.
 */
export function viewOf(data: Dashboard, mode: Mode, today: string): Dashboard {
  const model = buildModel(data, mode, today);
  const delta = mode === 'curva' ? model.curveDelta : 0;
  const investments = data.investments.map((i) => {
    const p = model.byId.get(i.id);
    return p ? { ...i, balance: p.value } : i;
  });
  const byClass = new Map<string, number>();
  for (const p of model.positions) byClass.set(p.inv.assetClass, (byClass.get(p.inv.assetClass) ?? 0) + p.value - p.market);
  const invested = data.netWorth.invested + delta;
  const curveMode = mode === 'curva' && Math.abs(model.curveDelta) >= 1;
  const nwTotal = { ...data.netWorth, invested, assets: data.netWorth.assets + delta, netWorth: data.netWorth.netWorth + delta };
  // O mês de hoje na evolução é o próprio patrimônio de hoje (mesma base), nos dois modos; meses passados são reconstruções.
  const series = (curveMode && data.netWorthMonthlyCurve?.length ? data.netWorthMonthlyCurve : data.netWorthMonthly).map((r) =>
    r.month === data.month ? { ...r, cash: nwTotal.cash, invested: nwTotal.invested, assets: nwTotal.assets, liabilities: nwTotal.liabilities, netWorth: nwTotal.netWorth } : r,
  );
  return {
    ...data,
    model,
    investments,
    netWorth: nwTotal,
    allocation: data.allocation.map((r) => {
      const value = r.value + (mode === 'curva' ? byClass.get(r.assetClass) ?? 0 : 0);
      const pct = invested > 0 ? (value / invested) * 100 : 0;
      return { ...r, value, pct, diff: r.targetPct !== null ? (r.targetPct / 100) * invested - value : r.diff };
    }),
    netWorthMonthly: series,
    portfolioEarnings: curveMode ? data.portfolioEarningsCurve ?? data.portfolioEarnings : data.portfolioEarnings,
  };
}

/** O valor no outro modo, para o subtítulo "a mercado; na curva R$ X". */
export function otherModeTotal(model: Model, totalInMode: number): number {
  return model.mode === 'curva' ? totalInMode - model.curveDelta : totalInMode + model.curveDelta;
}
