// Carteira contra o CDI e o IPCA: o mesmo dinheiro, aplicado nas mesmas datas, em três caminhos.
// Só entram aplicações em que a comparação é justa: têm valor e data de compra e, se pagam juros/aluguéis pelo caminho,
// o extrato cobre todo o período (aí os pagamentos recebidos somam no valor).
import type { Investment } from './types';
import type { ReceivedSummary } from './income';
import type { Model, Position } from './model';
import { cdiAt, COUPON_PAYERS, FGC_ELIGIBLE } from './report';
import { addMonths, monthOf } from './analysis';
import { monthEnd } from './history';

const DAY = 86_400_000;
const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);
const dayBefore = (d: string) => new Date(Date.parse(d) - DAY).toISOString().slice(0, 10);

/**
 * Índice do IPCA acumulado no fim de cada mês (base 1 no fim do mês anterior ao primeiro).
 * Mês ainda sem número oficial (o IBGE divulga por volta do dia 10 do mês seguinte) usa a projeção anual.
 */
export function buildIpcaIndex(monthly: Record<string, number>, fromMonth: string, toMonth: string, projectionAnnual: number) {
  const projected = ((1 + projectionAnnual / 100) ** (1 / 12) - 1) * 100;
  const index: [string, number][] = [[monthEnd(addMonths(fromMonth, -1)), 1]];
  let officialThrough: string | null = null;
  let idx = 1;
  for (let m = fromMonth; m <= toMonth; m = addMonths(m, 1)) {
    const v = monthly[m];
    if (v !== undefined) officialThrough = m;
    idx *= 1 + (v ?? projected) / 100;
    index.push([monthEnd(m), idx]);
  }
  return { index, officialThrough };
}

/** Valor de um índice numa data, interpolando entre os pontos (crescimento constante dentro do intervalo). */
export function indexAt(series: [string, number][], date: string): number | null {
  if (!series.length || date < series[0][0]) return null;
  let lo = 0;
  let hi = series.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (series[mid][0] <= date) lo = mid;
    else hi = mid - 1;
  }
  const [d0, v0] = series[lo];
  const next = series[lo + 1];
  if (!next || d0 === date) return v0;
  const span = days(d0, next[0]);
  return span > 0 ? v0 * (next[1] / v0) ** (days(d0, date) / span) : v0;
}

export interface BenchmarkAsset {
  id: string;
  name: string;
  assetClass: string;
  purchaseDate: string;
  applied: number;
  /** Bruto de hoje (antes do IR) + juros/rendimentos já recebidos, para comparar com o CDI, que também é bruto. */
  value: number;
  /** Juros, aluguéis e rendimentos que caíram na conta (já somados em value). */
  received: number;
  atCdi: number;
  atIpca: number;
  totalPct: number;
  cdiPct: number;
  ipcaPct: number;
  /** Retorno como % do CDI do período (null quando o CDI do período é quase zero). */
  pctOfCdi: number | null;
  /** Ganho acima da inflação, em %. */
  realPct: number;
}

export interface BenchmarkPoint {
  date: string;
  applied: number;
  portfolio: number;
  cdi: number;
  ipca: number;
}

export interface Benchmark {
  assets: BenchmarkAsset[];
  points: BenchmarkPoint[];
  totals: { applied: number; portfolio: number; cdi: number; ipca: number; pctOfCdi: number | null; realPct: number | null };
  /** Parte da carteira que entrou na conta, em valor de hoje e em %. */
  coverage: { value: number; pct: number; count: number };
  excluded: { reason: string; count: number; value: number }[];
}

/** Por que uma aplicação fica fora da comparação (null = entra). */
export function benchmarkExclusion(p: Position, firstCdi: string | null): string | null {
  const i: Investment = p.inv;
  const rec: ReceivedSummary = p.received;
  if (i.currency === 'USD') return 'Em dólar (o câmbio distorce a comparação)';
  if (!p.cost || !p.boughtOn) return 'Sem valor ou data de compra';
  if (!firstCdi || p.boughtOn < firstCdi) return 'Comprada antes do histórico do CDI';
  const fixedIncome = i.assetClass === 'Renda fixa' || i.assetClass === 'Tesouro Direto';
  const pays =
    COUPON_PAYERS.test(i.name) || /juros semestrais/i.test(i.name) || i.assetClass === 'FIIs' || /\bfii\b|\bfip\b/i.test(i.name) ||
    (fixedIncome && !FGC_ELIGIBLE.test(i.name) && !/tesouro selic|lft|ltn|prefixado/i.test(i.name));
  // Paga pelo caminho: entra se o extrato cobre todo o tempo desde a compra (os pagamentos somam no valor).
  if (pays && !rec?.complete) return 'Paga juros, aluguéis ou amortiza, e foi comprada antes do início do extrato (pagamentos antigos não aparecem)';
  return null;
}

/**
 * Compara a carteira de hoje com o CDI e o IPCA: cada aplicação entra na data e no valor em que foi comprada.
 * O ponto de hoje é o valor real; entre a compra e hoje, o caminho é estimado em ritmo constante.
 * Aplicações já resgatadas não entram.
 */
export function benchmark(model: Model, cdiIndex: [string, number][], ipcaIndex: [string, number][], maxMonths = 36): Benchmark {
  // Lê as posições da base única: valor no modo escolhido (bruto), custo, data de compra e pagamentos recebidos.
  const today = model.today;
  const act = model.positions.filter((p) => p.value > 0);
  const firstCdi = cdiIndex[0]?.[0] ?? null;
  const cdiNow = cdiAt(cdiIndex, today);
  const ipcaNow = indexAt(ipcaIndex, today);
  const excludedMap = new Map<string, { reason: string; count: number; value: number }>();
  const assets: BenchmarkAsset[] = [];
  const bases: { a: BenchmarkAsset; cdi0: number; ipca0: number }[] = [];

  for (const pos of act) {
    const i = pos.inv;
    let reason = benchmarkExclusion(pos, firstCdi);
    const cdi0 = reason ? null : cdiAt(cdiIndex, dayBefore(pos.boughtOn!)) ?? 1;
    const ipca0 = reason ? null : indexAt(ipcaIndex, pos.boughtOn!);
    if (!reason && (!cdiNow || !ipcaNow || !ipca0)) reason = 'Sem histórico de CDI ou IPCA para o período';
    if (reason) {
      const row = excludedMap.get(reason) ?? { reason, count: 0, value: 0 };
      row.count += 1;
      row.value += pos.value;
      excludedMap.set(reason, row);
      continue;
    }
    const applied = pos.cost!;
    // Só juros/rendimentos: a amortização já sai do aplicado que o banco informa.
    const got = pos.received.interest;
    // Valor bruto no modo (na curva ou a mercado antes do IR) + o que já caiu na conta.
    const value = pos.grossValue + got;
    const atCdi = applied * (cdiNow! / cdi0!);
    const atIpca = applied * (ipcaNow! / ipca0!);
    const totalPct = (value / applied - 1) * 100;
    const cdiPct = (atCdi / applied - 1) * 100;
    const ipcaPct = (atIpca / applied - 1) * 100;
    const a: BenchmarkAsset = {
      id: i.id,
      name: i.name,
      assetClass: i.assetClass,
      purchaseDate: pos.boughtOn!,
      applied,
      value,
      received: got,
      atCdi,
      atIpca,
      totalPct,
      cdiPct,
      ipcaPct,
      // Menos de 6 meses: a oscilação do preço pesa mais que o rendimento (mesma regra da ficha); entra só na soma.
      pctOfCdi: cdiPct > 0.5 && (pos.heldDays ?? 0) >= 180 ? (totalPct / cdiPct) * 100 : null,
      realPct: (value / atIpca - 1) * 100,
    };
    assets.push(a);
    bases.push({ a, cdi0: cdi0!, ipca0: ipca0! });
  }

  const sum = (f: (a: BenchmarkAsset) => number) => assets.reduce((s, a) => s + f(a), 0);
  const totals = { applied: sum((a) => a.applied), portfolio: sum((a) => a.value), cdi: sum((a) => a.atCdi), ipca: sum((a) => a.atIpca) };
  const cdiGain = totals.cdi - totals.applied;

  // Linha do tempo: fim de cada mês desde a primeira compra (no máximo maxMonths), terminando hoje.
  const points: BenchmarkPoint[] = [];
  if (assets.length) {
    const first = assets.reduce((m, a) => (a.purchaseDate < m ? a.purchaseDate : m), today);
    const startMonth = [monthOf(first), addMonths(monthOf(today), -maxMonths)].sort()[1];
    const dates: string[] = [];
    for (let m = startMonth; m < monthOf(today); m = addMonths(m, 1)) dates.push(monthEnd(m));
    dates.push(today);
    for (const date of dates) {
      const p: BenchmarkPoint = { date, applied: 0, portfolio: 0, cdi: 0, ipca: 0 };
      const cdiD = cdiAt(cdiIndex, date);
      const ipcaD = indexAt(ipcaIndex, date);
      for (const { a, cdi0, ipca0 } of bases) {
        if (a.purchaseDate > date) continue;
        const total = days(a.purchaseDate, today);
        p.applied += a.applied;
        p.portfolio += total > 0 ? a.applied * (a.value / a.applied) ** (days(a.purchaseDate, date) / total) : a.value;
        p.cdi += a.applied * ((cdiD ?? cdi0) / cdi0);
        p.ipca += a.applied * ((ipcaD ?? ipca0) / ipca0);
      }
      if (p.applied > 0) points.push(p);
    }
  }

  const all = act.reduce((s, p) => s + p.value, 0);
  const ids = new Set(assets.map((a) => a.id));
  const inValue = act.filter((p) => ids.has(p.id)).reduce((s, p) => s + p.value, 0);
  return {
    assets: assets.sort((a, b) => b.value - a.value),
    points,
    totals: {
      ...totals,
      pctOfCdi: cdiGain > 1 ? ((totals.portfolio - totals.applied) / cdiGain) * 100 : null,
      realPct: totals.ipca > 0 ? (totals.portfolio / totals.ipca - 1) * 100 : null,
    },
    coverage: { value: inValue, pct: all > 0 ? (inValue / all) * 100 : 0, count: assets.length },
    excluded: [...excludedMap.values()].sort((a, b) => b.value - a.value),
  };
}
