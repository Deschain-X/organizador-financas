import { describe, expect, it } from 'vitest';
import { goalCurrent, goalProgress, sanitizeGoals } from './goals';
import type { Goal, Investment, Liability, NetWorthMonth } from './types';

const month = (m: string, netWorth: number, invested: number): NetWorthMonth => ({ month: m, cash: 0, invested, property: 0, cardDebt: 0, loans: 0, assets: netWorth, liabilities: 0, netWorth });
const data = {
  netWorth: { assets: 2_100_000, liabilities: 100_000, netWorth: 2_000_000, cash: 50_000, invested: 1_700_000, property: 350_000 },
  netWorthMonthly: [month('2026-09', 1_910_000, 1_640_000), month('2026-10', 1_940_000, 1_660_000), month('2026-11', 1_970_000, 1_680_000), month('2026-12', 2_000_000, 1_700_000)],
  investments: [
    { id: 'fuji', balance: 174_000, status: 'active' },
    { id: 'cdb', balance: 100_000, status: 'active' },
  ] as Investment[],
  liabilities: [{ id: 'cx', source: 'manual', institution: 'Caixa', name: 'Financiamento', outstanding: 100_000, installment: 2500, remainingInstallments: 50, annualRate: 9 }] as Liability[],
  accounts: [],
};
const goal = (p: Partial<Goal>): Goal => ({ id: 'g', name: 'Meta', kind: 'patrimonio', target: 3_000_000, startValue: 1_800_000, startDate: '2026-06-01', ...p });
const today = '2026-12-12';

describe('metas', () => {
  it('patrimônio: progresso, ritmo dos últimos 3 meses, previsão e quanto precisa por mês', () => {
    const p = goalProgress(goal({ deadline: '2028-12' }), data, today);
    expect(p.current).toBe(2_000_000);
    expect(p.pct).toBeCloseTo((200 / 1200) * 100, 4);
    expect(p.remaining).toBe(1_000_000);
    expect(p.pace).toBe(30_000);
    expect(p.eta).toBe('2029-10');
    expect(p.monthsLeft).toBe(24);
    expect(p.neededPerMonth).toBeCloseTo(1_000_000 / 24, 4);
    expect(p.onTrack).toBe(false);
    expect(p.milestones).toEqual([]);
  });

  it('reserva soma o dinheiro em conta com as aplicações escolhidas', () => {
    const g = goal({ kind: 'reserva', target: 250_000, investmentIds: ['fuji'], startValue: 112_000 });
    expect(goalCurrent(g, data)).toBe(224_000);
    const p = goalProgress(g, data, today);
    expect(p.milestones).toEqual([25, 50, 75]);
    expect(p.remaining).toBe(26_000);
  });

  it('dívida: avança conforme o saldo devedor cai e prevê pelo número de parcelas', () => {
    const p = goalProgress(goal({ kind: 'divida', target: 0, liabilityId: 'cx', startValue: 125_000 }), data, today);
    expect(p.pct).toBe(20);
    expect(p.remaining).toBe(100_000);
    expect(p.pace).toBe(2_000);
    expect(p.eta).toBe('2031-02');
  });

  it('meta batida fica em 100% com todos os marcos', () => {
    const p = goalProgress(goal({ target: 1_900_000 }), data, today);
    expect(p.done).toBe(true);
    expect(p.pct).toBe(100);
    expect(p.onTrack).toBe(true);
    expect(p.milestones).toEqual([25, 50, 75, 100]);
  });

  it('limpa o que chega do navegador', () => {
    const out = sanitizeGoals(
      [
        { name: '  Primeiro milhão  ', kind: 'investido', target: '1000000', startValue: 5, deadline: '2030-06', id: 'a b<c>' },
        { name: 'Sem alvo', kind: 'patrimonio', target: 0, startValue: 1 },
        { name: 'Tipo errado', kind: 'x', target: 10, startValue: 1 },
        { name: 'Quitar', kind: 'divida', startValue: 100, liabilityId: 'cx', deadline: 'ontem' },
      ],
      today,
    );
    expect(out).toHaveLength(2);
    expect(out[0]).toMatchObject({ id: 'abc', name: 'Primeiro milhão', target: 1_000_000, deadline: '2030-06', startDate: today });
    expect(out[1]).toMatchObject({ kind: 'divida', target: 0, deadline: null, liabilityId: 'cx' });
    expect(sanitizeGoals('x', today)).toEqual([]);
  });
});
