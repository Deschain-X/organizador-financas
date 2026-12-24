import { describe, expect, it } from 'vitest';
import { fgcCoverage, fgcSummary, issuerName, maturityByYear, maturityCalendar, maturitySummary } from './maturities';
import type { Investment } from './types';

const inv = (p: Partial<Investment>): Investment => ({
  id: p.name!, source: 'pluggy', institution: 'XP', name: '', code: null, assetClass: 'Renda fixa',
  quantity: null, price: null, balance: 0, updatedAt: '2026-12-12', ...p,
});
const rates = { cdi: 14, ipca: 4.5 };
const today = '2026-12-12';

describe('calendário de vencimentos', () => {
  const list = [
    inv({ name: 'CDB C6 BANK - JAN/2028', balance: 100_000, dueDate: '2028-01-10', rateType: 'CDI', rate: 105 }),
    inv({ name: 'LCA BANCO DIGIMAIS', balance: 50_000, dueDate: '2026-12-30' }),
    inv({ name: 'CRA ECO 2029', balance: 40_000, dueDate: '2029-05-15' }),
    inv({ name: 'Fundo ARX Fuji', assetClass: 'Fundos', balance: 60_000 }),
    inv({ name: 'CDB vencido', balance: 10_000, dueDate: '2026-12-01' }),
    inv({ name: 'CDB resgatado', balance: 10_000, dueDate: '2027-01-01', status: 'withdrawn' }),
  ];
  const items = maturityCalendar(list, today, rates);

  it('ordena por data e deixa de fora o que não tem vencimento, já venceu ou foi resgatado', () => {
    expect(items.map((i) => i.name)).toEqual(['LCA BANCO DIGIMAIS', 'CDB C6 BANK - JAN/2028', 'CRA ECO 2029']);
    expect(items[0].days).toBe(18);
    expect(items[0].fgc).toBe(true);
    expect(items[2].fgc).toBe(false);
    expect(items[1].atMaturity).toBeGreaterThan(100_000);
  });

  it('soma por ano e resume a liquidez', () => {
    expect(maturityByYear(items)).toEqual([
      { year: '2026', total: 50_000, count: 1 },
      { year: '2028', total: 100_000, count: 1 },
      { year: '2029', total: 40_000, count: 1 },
    ]);
    const s = maturitySummary(list, items);
    expect(s.in30).toBe(50_000);
    expect(s.in12m).toBe(50_000);
    expect(s.undated).toBe(60_000); // o papel vencido e ainda listado não conta como "sem data"
    expect(s.averageYears).toBeGreaterThan(1);
    expect(s.next?.name).toBe('LCA BANCO DIGIMAIS');
  });
});

describe('cobertura do FGC', () => {
  it('soma o bruto por emissor, mede o excesso e acha o pico até o vencimento', () => {
    const list = [
      inv({ name: 'CDB C6 BANK - JAN/2028', balance: 195_000, gross: 200_000, dueDate: '2028-01-10', rateType: 'CDI', rate: 100 }),
      inv({ name: 'LCA C6', balance: 40_000, dueDate: '2027-06-10', rateType: 'CDI', rate: 90 }),
      inv({ name: 'CDB BANCO DIGIMAIS', balance: 71_000, dueDate: '2027-02-10', rateType: 'CDI', rate: 120 }),
      inv({ name: 'DEB VAMOS', balance: 100_000, dueDate: '2030-01-01' }),
      inv({ name: 'Tesouro Selic 2029', assetClass: 'Tesouro Direto', balance: 30_000, dueDate: '2029-03-01' }),
    ];
    const rows = fgcCoverage(list, today, rates);
    expect(rows.map((r) => r.id)).toEqual(['c6', 'digimais']);
    const c6 = rows[0];
    expect(c6.total).toBe(240_000);
    expect(c6.excess).toBe(0);
    // Com os juros, a soma passa de R$ 250 mil antes do primeiro vencimento.
    expect(c6.peak).toBeGreaterThan(250_000);
    expect(c6.peakDate).toBe('2027-06-10');
    expect(c6.peakExcess).toBeGreaterThan(0);
    const s = fgcSummary(list, rows);
    expect(s.covered).toBe(311_000);
    expect(s.excess).toBe(0);
    expect(s.willPassIssuers).toBe(1);
    expect(s.outside).toBeGreaterThan(120_000);
  });

  it('acima do limite hoje: mostra quanto passa', () => {
    const rows = fgcCoverage([inv({ name: 'CDB C6 BANK', balance: 378_000 })], today, rates);
    expect(rows[0].excess).toBe(128_000);
    expect(rows[0].covered).toBe(250_000);
    expect(Math.round(rows[0].usedPct)).toBe(151);
  });

  it('emissor sem ficha: usa o nome do papel sem tipo, data e taxa', () => {
    expect(issuerName(inv({ name: 'CDB BANCO XYZ - MAR/2028 - 110% CDI' }))).toBe('BANCO XYZ');
  });
});
