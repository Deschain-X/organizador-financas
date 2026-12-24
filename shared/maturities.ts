// Calendário de vencimentos da carteira e cobertura do FGC por banco emissor.
// Só fatos e contas (o que vence quando, quanto está dentro e fora do limite); nenhuma recomendação.
import type { AssetClass, Investment, Transaction } from './types';
import { issuerProfile } from './asset-reports';
import { FGC_ELIGIBLE } from './report';
import { maturityProjection, projectedAnnualRate, type RateAssumptions } from './history';

const DAY = 86_400_000;
const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);

/** Limite do FGC por CPF em cada instituição (ou conglomerado) e o teto somando todas, a cada 4 anos. */
export const FGC_LIMIT = 250_000;
export const FGC_GLOBAL_LIMIT = 1_000_000;

const active = (list: Investment[]) => list.filter((i) => i.status !== 'withdrawn' && i.balance > 0);
const grossOf = (i: Investment) => Math.max(i.gross ?? i.balance, i.balance);

/** Nome do emissor: o da ficha quando existe; senão, o nome do papel sem o tipo, a data e a taxa. */
export function issuerName(i: Pick<Investment, 'name' | 'institution' | 'code' | 'id'>): string {
  const prof = issuerProfile(i);
  if (prof) return prof.issuer;
  const clean = i.name
    .replace(/\b(cdb|rdb|lci|lca|lc|lh|lig|dpge|cri|cra|deb[eê]nture|deb)\b/gi, ' ')
    .replace(/\b(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)\/?\d{2,4}\b/gi, ' ')
    .replace(/\b\d{1,2}\/\d{1,2}\/\d{2,4}\b|\b20\d{2}\b|\d+([.,]\d+)?\s*%|\b(ipca|cdi|pre|pos|selic)\b\+?/gi, ' ')
    .replace(/[-–·|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return clean || i.institution;
}

export interface MaturityItem {
  id: string;
  name: string;
  issuer: string;
  assetClass: AssetClass;
  /** YYYY-MM-DD */
  dueDate: string;
  /** Dias corridos até o vencimento. */
  days: number;
  /** Valor de hoje (como a carteira mostra). */
  value: number;
  /** Líquido estimado no vencimento pela taxa contratada, quando dá para calcular. */
  atMaturity: number | null;
  /** Papel do tipo coberto pelo FGC, de emissor coberto. */
  fgc: boolean;
}

/** Tudo o que tem data para vencer, do mais próximo ao mais distante. */
export function maturityCalendar(investments: Investment[], today: string, rates: RateAssumptions): MaturityItem[] {
  return active(investments)
    .filter((i) => i.dueDate && i.dueDate >= today)
    .map((i) => ({
      id: i.id,
      name: i.name,
      issuer: issuerName(i),
      assetClass: i.assetClass,
      dueDate: i.dueDate!,
      days: days(today, i.dueDate!),
      value: i.balance,
      atMaturity: maturityProjection(i, today, rates)?.net ?? null,
      fgc: isFgcCovered(i),
    }))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || b.value - a.value);
}

export interface MaturedItem extends MaturityItem {
  /** Crédito na conta com valor parecido nos dias do vencimento, quando existe. */
  arrived: { date: string; amount: number } | null;
}

/** Papéis que já passaram do vencimento e o banco ainda lista: conferir se o dinheiro caiu na conta. */
export function maturedItems(investments: Investment[], transactions: Transaction[], today: string): MaturedItem[] {
  return active(investments)
    .filter((i) => i.dueDate && i.dueDate < today)
    .map((i) => {
      const min = Math.min(i.balance, grossOf(i)) * 0.97;
      const max = grossOf(i) * 1.05;
      const credit = transactions
        .filter((t) => t.amount >= min && t.amount <= max && days(i.dueDate!, t.date) >= 0 && days(i.dueDate!, t.date) <= 15)
        .sort((a, b) => a.date.localeCompare(b.date))[0];
      return {
        id: i.id, name: i.name, issuer: issuerName(i), assetClass: i.assetClass, dueDate: i.dueDate!, days: days(today, i.dueDate!), value: i.balance,
        atMaturity: null, fgc: isFgcCovered(i), arrived: credit ? { date: credit.date, amount: credit.amount } : null,
      };
    })
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}

/** Quanto vence em cada ano (valor de hoje). */
export function maturityByYear(items: MaturityItem[]): { year: string; total: number; count: number }[] {
  const map = new Map<string, { year: string; total: number; count: number }>();
  for (const it of items) {
    const y = it.dueDate.slice(0, 4);
    const row = map.get(y) ?? { year: y, total: 0, count: 0 };
    row.total += it.value;
    row.count += 1;
    map.set(y, row);
  }
  return [...map.values()].sort((a, b) => a.year.localeCompare(b.year));
}

/** Resumo de liquidez: o que vence logo, o que não tem data e o prazo médio ponderado pelo valor. */
export function maturitySummary(investments: Investment[], items: MaturityItem[]) {
  const sum = (list: MaturityItem[]) => list.reduce((s, i) => s + i.value, 0);
  const dated = sum(items);
  const undated = active(investments).filter((i) => !i.dueDate).reduce((s, i) => s + i.balance, 0);
  return {
    in30: sum(items.filter((i) => i.days <= 30)),
    in30Count: items.filter((i) => i.days <= 30).length,
    in12m: sum(items.filter((i) => i.days <= 365)),
    in12mCount: items.filter((i) => i.days <= 365).length,
    dated,
    undated,
    /** Prazo médio em anos, ponderado pelo valor, só do que tem vencimento. */
    averageYears: dated > 0 ? items.reduce((s, i) => s + i.value * i.days, 0) / dated / 365 : null,
    next: items[0] ?? null,
  };
}

/** Papel coberto pelo FGC: tipo coberto (CDB, LCI, LCA, RDB...) e emissor que não seja de fora do FGC. */
export function isFgcCovered(i: Investment): boolean {
  if (i.currency === 'USD' || !FGC_ELIGIBLE.test(i.name)) return false;
  if (i.assetClass !== 'Renda fixa') return false;
  const prof = issuerProfile(i);
  return prof ? prof.fgc : true;
}

export interface FgcRow {
  /** Chave do emissor (id da ficha ou o nome). */
  id: string;
  issuer: string;
  count: number;
  /** Bruto de hoje nos papéis cobertos (principal + juros, que é o que o FGC olha). */
  total: number;
  covered: number;
  /** Quanto passa do limite hoje. */
  excess: number;
  /** % do limite usado hoje (pode passar de 100). */
  usedPct: number;
  /** Maior valor que a soma atinge até os vencimentos, pela taxa contratada, e quando. */
  peak: number;
  peakDate: string | null;
  peakExcess: number;
  /** Data do último vencimento entre os papéis do emissor. */
  lastDue: string | null;
  papers: { id: string; name: string; gross: number; dueDate: string | null }[];
}

/**
 * Cobertura do FGC por emissor: soma do bruto de hoje frente ao limite de R$ 250 mil e o pico até os vencimentos
 * (os juros também contam para o limite, então quem está perto dele hoje pode passar adiante).
 */
export function fgcCoverage(investments: Investment[], today: string, rates: RateAssumptions): FgcRow[] {
  const groups = new Map<string, { issuer: string; list: Investment[] }>();
  for (const i of active(investments)) {
    if (!isFgcCovered(i)) continue;
    const prof = issuerProfile(i);
    const issuer = issuerName(i);
    const key = prof?.id ?? issuer.toLowerCase();
    const g = groups.get(key) ?? { issuer, list: [] };
    g.list.push(i);
    groups.set(key, g);
  }
  const valueAt = (i: Investment, date: string) => {
    if (i.dueDate && i.dueDate < date) return 0;
    const rate = projectedAnnualRate(i, rates) ?? 0;
    return grossOf(i) * (1 + rate / 100) ** (Math.max(0, days(today, date)) / 365);
  };
  return [...groups.entries()]
    .map(([id, g]) => {
      const total = g.list.reduce((s, i) => s + grossOf(i), 0);
      const dues = [...new Set(g.list.map((i) => i.dueDate).filter((d): d is string => Boolean(d && d >= today)))].sort();
      let peak = total;
      let peakDate: string | null = null;
      for (const d of dues) {
        const v = g.list.reduce((s, i) => s + valueAt(i, d), 0);
        if (v > peak + 0.5) {
          peak = v;
          peakDate = d;
        }
      }
      return {
        id,
        issuer: g.issuer,
        count: g.list.length,
        total,
        covered: Math.min(total, FGC_LIMIT),
        excess: Math.max(0, total - FGC_LIMIT),
        usedPct: (total / FGC_LIMIT) * 100,
        peak,
        peakDate,
        peakExcess: Math.max(0, peak - FGC_LIMIT),
        lastDue: dues[dues.length - 1] ?? null,
        papers: g.list
          .map((i) => ({ id: i.id, name: i.name, gross: grossOf(i), dueDate: i.dueDate ?? null }))
          .sort((a, b) => b.gross - a.gross),
      };
    })
    .sort((a, b) => b.total - a.total);
}

/** Totais: quanto da carteira está dentro do FGC, quanto passa do limite e quanto não tem FGC. */
export function fgcSummary(investments: Investment[], rows: FgcRow[]) {
  const total = active(investments).reduce((s, i) => s + i.balance, 0);
  const covered = rows.reduce((s, r) => s + r.covered, 0);
  const excess = rows.reduce((s, r) => s + r.excess, 0);
  const eligible = rows.reduce((s, r) => s + r.total, 0);
  return {
    covered,
    excess,
    /** Fora do FGC por natureza (Tesouro, fundos, crédito privado, exterior...). */
    outside: Math.max(0, total - Math.min(total, eligible)),
    /** % do teto global de R$ 1 milhão a cada 4 anos. */
    globalPct: (covered / FGC_GLOBAL_LIMIT) * 100,
    overIssuers: rows.filter((r) => r.excess > 0).length,
    willPassIssuers: rows.filter((r) => r.excess === 0 && r.peakExcess > 0).length,
  };
}
