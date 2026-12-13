import { describe, expect, it } from 'vitest';
import { benchmark, buildIpcaIndex, indexAt } from './benchmark';
import type { Investment } from './types';
import { buildModel } from './model';

const inv = (p: Partial<Investment>): Investment => ({
  id: p.name!, source: 'pluggy', institution: 'XP', name: '', code: null, assetClass: 'Renda fixa',
  quantity: null, price: null, balance: 0, updatedAt: '2026-12-12', ...p,
});

// CDI de 1% ao mês (um ponto no fim de cada mês) e IPCA de 0,5% ao mês em 2026.
const months = Array.from({ length: 12 }, (_, k) => `2026-${String(k + 1).padStart(2, '0')}`);
const cdi: [string, number][] = [['2025-12-31', 1], ...months.map((m, k) => [`${m}-28`, 1.01 ** (k + 1)] as [string, number])];
const ipcaMonthly = Object.fromEntries(months.slice(0, 10).map((m) => [m, 0.5]));

describe('IPCA acumulado', () => {
  const { index, officialThrough } = buildIpcaIndex(ipcaMonthly, '2026-01', '2026-12', 6.17);
  it('acumula mês a mês e usa a projeção onde não há número oficial', () => {
    expect(officialThrough).toBe('2026-10');
    expect(index[0]).toEqual(['2025-12-31', 1]);
    expect(index[10][0]).toBe('2026-10-31');
    expect(index[10][1]).toBeCloseTo(1.005 ** 10, 6);
    // 6,17% ao ano ≈ 0,5% ao mês
    expect(index[12][1]).toBeCloseTo(1.005 ** 12, 3);
  });
  it('interpola dentro do mês', () => {
    expect(indexAt(index, '2025-12-01')).toBeNull();
    expect(indexAt(index, '2026-01-31')).toBeCloseTo(1.005, 6);
    const mid = indexAt(index, '2026-01-16')!;
    expect(mid).toBeGreaterThan(1.002);
    expect(mid).toBeLessThan(1.003);
    expect(indexAt(index, '2027-05-01')).toBeCloseTo(index[12][1], 6);
  });
});

describe('carteira contra CDI e IPCA', () => {
  const { index: ipca } = buildIpcaIndex(ipcaMonthly, '2026-01', '2026-12', 6.17);
  const today = '2026-12-12';
  const list = [
    inv({ name: 'CDB C6 BANK', balance: 112_000, gross: 115_000, amountOriginal: 100_000, purchaseDate: '2026-01-02' }),
    inv({ name: 'LCA BANCO PINE', balance: 52_000, amountOriginal: 50_000, purchaseDate: '2026-07-01' }),
    inv({ name: 'CRA ECO 2029', balance: 40_000, amountOriginal: 40_000, purchaseDate: '2026-02-01' }),
    inv({ name: 'Fundo sem data', assetClass: 'Fundos', balance: 30_000 }),
    inv({ name: 'Bond', balance: 20_000, currency: 'USD', amountOriginal: 18_000, purchaseDate: '2024-03-01' }),
    inv({ name: 'CDB antigo', balance: 10_000, amountOriginal: 9_000, purchaseDate: '2024-02-01' }),
  ];
  const b = benchmark(buildModel({ investments: list, recentTransactions: [], rates: { cdi: 14, ipca: 4.5 } }, 'mercado', today), cdi, ipca);

  it('só entra o que dá para comparar, e diz o que ficou de fora', () => {
    expect(b.assets.map((a) => a.name)).toEqual(['CDB C6 BANK', 'LCA BANCO PINE']);
    expect(b.coverage.count).toBe(2);
    expect(b.excluded.map((e) => e.count).reduce((s, n) => s + n, 0)).toBe(4);
    expect(b.excluded.some((e) => /rendimentos pelo caminho/.test(e.reason))).toBe(true);
    expect(b.excluded.some((e) => /histórico do CDI/.test(e.reason))).toBe(true);
  });

  it('compara cada aplicação e a soma com o CDI e a inflação do mesmo período', () => {
    const c6 = b.assets[0];
    expect(c6.value).toBe(115_000);
    // 11 meses de CDI a 1% (o índice de dezembro ainda não saiu no dia 12)
    expect(c6.atCdi).toBeCloseTo(100_000 * 1.01 ** 11, 0);
    expect(c6.pctOfCdi).toBeCloseTo((15 / ((1.01 ** 11 - 1) * 100)) * 100, 1);
    expect(c6.realPct).toBeGreaterThan(8);
    expect(b.totals.applied).toBe(150_000);
    expect(b.totals.portfolio).toBe(167_000);
    expect(b.totals.cdi).toBeCloseTo(c6.atCdi + b.assets[1].atCdi, 6);
    expect(b.totals.pctOfCdi).toBeGreaterThan(100);
  });

  it('a linha do tempo começa na primeira compra e termina no valor real de hoje', () => {
    expect(b.points[0].date).toBe('2026-01-31');
    expect(b.points[0].applied).toBe(100_000);
    const last = b.points[b.points.length - 1];
    expect(last.date).toBe(today);
    expect(last.applied).toBe(150_000);
    expect(last.portfolio).toBeCloseTo(167_000, 6);
    expect(last.cdi).toBeCloseTo(b.totals.cdi, 6);
    // Aporte de julho aparece como degrau no aplicado
    const jun = b.points.find((p) => p.date === '2026-06-30')!;
    const jul = b.points.find((p) => p.date === '2026-07-31')!;
    expect(jul.applied - jun.applied).toBe(50_000);
  });
});

describe('todos os ativos no desempenho', () => {
  const { index: ipca } = buildIpcaIndex(ipcaMonthly, '2026-01', '2026-12', 6.17);
  const today = '2026-12-12';
  const list = [
    // Paga juros e foi comprado antes do extrato: estimado pela taxa contratada.
    inv({ name: 'CRA ECO 2029', rateType: 'IPCA', fixedRate: 7, balance: 40_000, amountOriginal: 40_000, purchaseDate: '2026-01-02' }),
    // Fundo sem valor de compra: últimos 12 meses do banco.
    inv({ name: 'Fundo X', assetClass: 'Fundos', balance: 33_000, twelveMonthRate: 10 }),
    // Dólar entra, com o câmbio dentro do resultado.
    inv({ name: 'Wellington', assetClass: 'Exterior', balance: 20_000, currency: 'USD', amountOriginal: 18_000, purchaseDate: '2026-02-01' }),
  ];
  const model = buildModel({ investments: list, recentTransactions: [{ id: 't', accountId: 'a', date: '2026-06-01', description: 'x', amount: -1, category: null } as never], rates: { cdi: 14, ipca: 4.5 } }, 'curva', today);
  const ipca2 = buildIpcaIndex(ipcaMonthly, '2025-11', '2026-12', 6.17).index;
  const b = benchmark(model, [['2025-11-28', 0.99], ...cdi], ipca2);
  it('entram com a base de cada linha', () => {
    const by = new Map(b.assets.map((a) => [a.name, a]));
    expect(b.excluded).toEqual([]);
    expect(by.get('CRA ECO 2029')!.basis).toBe('taxa');
    expect(by.get('CRA ECO 2029')!.value).toBeCloseTo(40_000 * (1.045 * 1.07) ** (344 / 365), 0);
    expect(by.get('Fundo X')!.basis).toBe('12m');
    expect(by.get('Fundo X')!.applied).toBeCloseTo(30_000, 6);
    expect(by.get('Fundo X')!.purchaseDate).toBe('2025-12-12');
    expect(by.get('Wellington')!.currency).toBe('USD');
  });
});
