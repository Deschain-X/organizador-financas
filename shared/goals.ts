// Metas com progresso: chegar a um patrimônio, a um total investido, montar uma reserva ou quitar uma dívida.
import type { Dashboard, Goal } from './types';
import { addMonths } from './analysis';

type Data = Pick<Dashboard, 'netWorth' | 'netWorthMonthly' | 'investments' | 'liabilities' | 'accounts'>;

/** Valor de hoje do que a meta acompanha. Para dívida, é o saldo devedor. */
export function goalCurrent(g: Pick<Goal, 'kind' | 'liabilityId' | 'investmentIds'>, d: Data): number {
  if (g.kind === 'patrimonio') return d.netWorth.netWorth;
  if (g.kind === 'investido') return d.netWorth.invested;
  if (g.kind === 'divida') {
    const list = g.liabilityId ? d.liabilities.filter((l) => l.id === g.liabilityId) : d.liabilities;
    return list.reduce((s, l) => s + l.outstanding, 0);
  }
  // Reserva: dinheiro em conta mais as aplicações escolhidas.
  const ids = new Set(g.investmentIds ?? []);
  return d.netWorth.cash + d.investments.filter((i) => i.status !== 'withdrawn' && ids.has(i.id)).reduce((s, i) => s + i.balance, 0);
}

export interface GoalProgress {
  current: number;
  /** 0 a 100. */
  pct: number;
  /** Quanto falta (para dívida: quanto ainda deve). */
  remaining: number;
  done: boolean;
  /** Variação média por mês nos últimos meses, no sentido da meta (positivo = avançando). Null sem histórico. */
  pace: number | null;
  /** Mês em que chega lá no ritmo atual (AAAA-MM). */
  eta: string | null;
  /** Meses até o prazo (0 = este mês; negativo = prazo vencido). */
  monthsLeft: number | null;
  /** Quanto precisa avançar por mês para cumprir o prazo. */
  neededPerMonth: number | null;
  /** No ritmo atual, chega antes do prazo? Null sem prazo ou sem ritmo. */
  onTrack: boolean | null;
  /** Marcos de 25, 50, 75 e 100% já alcançados. */
  milestones: number[];
}

const monthsBetween = (from: string, to: string) => {
  const [y1, m1] = from.split('-').map(Number);
  const [y2, m2] = to.split('-').map(Number);
  return (y2 - y1) * 12 + (m2 - m1);
};

export function goalProgress(g: Goal, d: Data, today: string): GoalProgress {
  const current = goalCurrent(g, d);
  const debt = g.kind === 'divida';
  const target = debt ? 0 : g.target;
  const span = debt ? g.startValue : g.target - g.startValue;
  const advanced = debt ? g.startValue - current : current - g.startValue;
  const remaining = Math.max(0, debt ? current : g.target - current);
  const done = remaining <= 0.5;
  const pct = done ? 100 : span > 0 ? Math.min(100, Math.max(0, (advanced / span) * 100)) : 0;

  // Ritmo: variação média dos últimos 3 meses fechados do histórico (ou das parcelas, para dívida).
  let pace: number | null = null;
  const hist = d.netWorthMonthly;
  if (g.kind === 'patrimonio' || g.kind === 'investido') {
    const key = g.kind === 'patrimonio' ? 'netWorth' : 'invested';
    const n = Math.min(3, hist.length - 1);
    if (n >= 1) pace = (hist[hist.length - 1][key] - hist[hist.length - 1 - n][key]) / n;
  } else if (debt) {
    const list = g.liabilityId ? d.liabilities.filter((l) => l.id === g.liabilityId) : d.liabilities;
    const perMonth = list.reduce((s, l) => s + (l.remainingInstallments && l.remainingInstallments > 0 ? l.outstanding / l.remainingInstallments : 0), 0);
    pace = perMonth > 0 ? perMonth : null;
  } else if (g.startDate && g.startDate < today) {
    const months = (Date.parse(today) - Date.parse(g.startDate)) / (30.44 * 86_400_000);
    if (months >= 1) pace = advanced / months;
  }

  const month = today.slice(0, 7);
  const eta = done ? month : pace && pace > 0 ? addMonths(month, Math.min(1200, Math.ceil(remaining / pace))) : null;
  const monthsLeft = g.deadline ? monthsBetween(month, g.deadline) : null;
  const neededPerMonth = !done && monthsLeft !== null ? remaining / Math.max(1, monthsLeft) : null;
  const onTrack = done ? true : g.deadline && eta ? eta <= g.deadline : g.deadline && pace !== null ? false : null;
  void target;
  return { current, pct, remaining, done, pace, eta, monthsLeft, neededPerMonth, onTrack, milestones: [25, 50, 75, 100].filter((m) => pct >= m) };
}

const KINDS = ['patrimonio', 'investido', 'reserva', 'divida'] as const;

/** Limpa a lista de metas vinda do navegador (tipos, tamanhos e números válidos). */
export function sanitizeGoals(list: unknown, today: string): Goal[] {
  if (!Array.isArray(list)) return [];
  const out: Goal[] = [];
  for (const [k, raw] of list.slice(0, 20).entries()) {
    const g = raw as Partial<Goal> | null;
    if (!g || !KINDS.includes(g.kind as Goal['kind'])) continue;
    const name = String(g.name ?? '').trim().slice(0, 60);
    const target = Number(g.target);
    const start = Number(g.startValue);
    if (!name || !Number.isFinite(start)) continue;
    if (g.kind !== 'divida' && !(target > 0)) continue;
    out.push({
      id: String(g.id || `m${Date.now()}${k}`).replace(/[^\w-]/g, '').slice(0, 40),
      name,
      kind: g.kind as Goal['kind'],
      target: g.kind === 'divida' ? 0 : target,
      deadline: typeof g.deadline === 'string' && /^\d{4}-\d{2}$/.test(g.deadline) ? g.deadline : null,
      liabilityId: g.kind === 'divida' && g.liabilityId ? String(g.liabilityId).slice(0, 120) : null,
      investmentIds: g.kind === 'reserva' && Array.isArray(g.investmentIds) ? g.investmentIds.map((x) => String(x).slice(0, 120)).slice(0, 100) : [],
      startValue: start,
      startDate: typeof g.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(g.startDate) ? g.startDate : today,
    });
  }
  return out;
}
