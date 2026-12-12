import { describe, expect, it } from 'vitest';
import type { Transaction } from './types';
import { carGroup, carReport } from './car';

const tx = (date: string, description: string, amount: number, category: Transaction['category'] = 'Transporte'): Transaction =>
  ({ id: description + date, accountId: 'a', date, description, amount, category, source: 'pluggy' }) as Transaction;

describe('carReport', () => {
  it('separa combustível, seguro e manutenção e soma por mês', () => {
    expect(carGroup('ONIXDISTRIBUIDORA')).toBe('Combustível');
    expect(carGroup('Pix para Wagner')).toBe('Manutenção');
    expect(carGroup('bradesco')).toBe('Seguro');
    const r = carReport([
      tx('2026-11-03', 'ONIXDISTRIBUIDORA', -280),
      tx('2026-11-10', 'bradesco', -1200),
      tx('2026-12-02', 'Pix para Wagner', -150),
      tx('2026-12-05', 'IPVA 2026', -900, 'Impostos'),
      tx('2026-12-06', 'Mercado', -50, 'Mercado'),
      tx('2025-10-01', 'ONIXDISTRIBUIDORA', -280),
      tx('2025-12-26', 'Pix para SECRETARIA DA FAZENDA', -2000),
      tx('2026-04-27', 'SIGAPAY', -5),
    ], '2026-12-12');
    expect(r.total).toBe(4535);
    expect(r.months).toHaveLength(13);
    expect(r.months.at(-1)).toMatchObject({ month: '2026-12', total: 1050, Manutenção: 150, 'Impostos e taxas': 900 });
    expect(r.byGroup.map((g) => g.group)).toEqual(['Combustível', 'Seguro', 'Manutenção', 'Impostos e taxas', 'Estacionamento e pedágio']);
  });
});
