// Em quanto tempo cada aplicação vira dinheiro na conta. Lê as posições da base única; não refaz valores.
import type { Account, Goal } from './types';
import type { Model, Position } from './model';
import { fundProfile } from './funds';

export type LiquidityStep = 'd1' | 'd30' | 'd365' | 'depois';
export const LIQUIDITY_STEPS: { id: LiquidityStep; label: string; hint: string }[] = [
  { id: 'd1', label: 'Em 1 dia', hint: 'saldo em conta e resgate diário' },
  { id: 'd30', label: 'Em até 30 dias', hint: 'bolsa, resgates com prazo e o que vence no mês' },
  { id: 'd365', label: 'Em até 1 ano', hint: 'o que vence nos próximos 12 meses' },
  { id: 'depois', label: 'Só depois', hint: 'vencimento distante ou sem resgate' },
];

const DAY = 86_400_000;
const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);
const byDays = (d: number): LiquidityStep => (d <= 2 ? 'd1' : d <= 35 ? 'd30' : d <= 365 ? 'd365' : 'depois');
const DAILY = /liquidez di[aá]ria|liq\.? ?di[aá]ria|resgate di[aá]rio|caixinha|cofrinho/i;

/** Degrau de liquidez e o porquê. `safe`: renda fixa de baixo risco que serve de reserva. */
export function liquidityOf(p: Position, today: string): { step: LiquidityStep; why: string; safe: boolean } {
  const i = p.inv;
  if (p.matured) return { step: 'd1', why: 'já venceu', safe: true };
  const fund = fundProfile(i);
  if (fund) {
    const t = fund.liquidity;
    const safe = fund.risk === 'baixo';
    if (/^sem resgate/i.test(t)) return { step: 'depois', why: t, safe: false };
    if (/di[aá]ri/i.test(t)) return { step: i.currency === 'USD' ? 'd30' : 'd1', why: t, safe };
    const n = Number(t.match(/(\d+)\s*dia/)?.[1]);
    if (Number.isFinite(n)) return { step: byDays(n), why: t, safe };
  }
  if (DAILY.test(i.name)) return { step: 'd1', why: 'resgate diário', safe: true };
  if (i.assetClass === 'Tesouro Direto') return { step: 'd1', why: 'o Tesouro recompra todo dia útil, pelo preço do dia', safe: /selic|\blft\b/i.test(i.name) };
  if (i.currency === 'USD' || i.assetClass === 'Exterior') {
    if (i.dueDate) return { step: byDays(Math.max(3, days(today, i.dueDate))), why: 'vence nessa data; vender antes depende do mercado', safe: false };
    return { step: 'd30', why: 'venda no exterior e câmbio levam alguns dias', safe: false };
  }
  if (i.assetClass === 'Ações' || (i.assetClass === 'FIIs' && i.code)) return { step: 'd30', why: 'vende na bolsa e recebe em 2 dias úteis', safe: false };
  if (i.dueDate) return { step: byDays(Math.max(0, days(today, i.dueDate))), why: 'no vencimento', safe: false };
  if (i.assetClass === 'Fundos') return { step: 'd30', why: 'prazo de resgate não informado; a maioria paga em até 30 dias', safe: false };
  return { step: 'depois', why: 'sem prazo de resgate informado', safe: false };
}

export interface LadderRow { id: LiquidityStep; label: string; hint: string; total: number; pct: number; cumulative: number; items: { id: string; name: string; value: number; why: string }[] }

/** Escada de liquidez: quanto vira dinheiro em cada prazo, com o saldo em conta no primeiro degrau. */
export function liquidityLadder(model: Model, cash: number): LadderRow[] {
  const total = Math.max(0, cash) + model.positions.reduce((s, p) => s + p.value, 0);
  let acc = 0;
  return LIQUIDITY_STEPS.map((st) => {
    const items = model.positions
      .filter((p) => p.value > 0)
      .map((p) => ({ p, l: liquidityOf(p, model.today) }))
      .filter((x) => x.l.step === st.id)
      .map(({ p, l }) => ({ id: p.id, name: p.inv.code ?? p.inv.name, value: p.value, why: l.why }));
    if (st.id === 'd1' && cash > 0) items.push({ id: 'conta', name: 'Saldo em conta', value: cash, why: 'na hora' });
    items.sort((a, b) => b.value - a.value);
    const sum = items.reduce((s, x) => s + x.value, 0);
    acc += sum;
    return { ...st, total: sum, pct: total > 0 ? (sum / total) * 100 : 0, cumulative: acc, items };
  });
}

/**
 * Dinheiro que serve de reserva de emergência: saldo em conta, o que a pessoa marcou na meta de reserva e,
 * sem meta marcada, a renda fixa de baixo risco com resgate em 1 dia. Prazo longo não conta.
 */
export function reserveFunds(positions: Position[], accounts: Account[], goals: Goal[], today: string) {
  const cash = accounts.filter((a) => a.kind === 'conta' || a.kind === 'poupanca').reduce((s, a) => s + Math.max(0, a.balance), 0);
  const marked = new Set(goals.filter((g) => g.kind === 'reserva').flatMap((g) => g.investmentIds ?? []));
  const used = positions.filter((p) => {
    if (marked.size) return marked.has(p.id);
    const l = liquidityOf(p, today);
    return l.step === 'd1' && l.safe;
  });
  return { cash, invested: used.reduce((s, p) => s + p.market, 0), total: cash + used.reduce((s, p) => s + p.market, 0), marked: marked.size > 0, items: used.map((p) => p.inv.code ?? p.inv.name) };
}
