import { describe, expect, it } from 'vitest';
import { assetMetrics, cdiBetween } from './report';
import { issuerProfile } from './asset-reports';
import type { Investment } from './types';
import { buildModel } from './model';

/** Relatório de uma aplicação lido da base única, como no app. */
const metrics = (target: Investment, all: Investment[], cdi: [string, number][], today: string) => {
  const model = buildModel({ investments: all, recentTransactions: [], rates: { cdi: 14, ipca: 4.5 } }, 'mercado', today);
  return assetMetrics(model.byId.get(target.id)!, model, cdi);
};

const inv = (p: Partial<Investment>): Investment => ({
  id: p.name!, source: 'pluggy', institution: 'XP', name: '', code: null, assetClass: 'Renda fixa',
  quantity: null, price: null, balance: 0, updatedAt: '2026-12-12', ...p,
});

// 1% ao dia em 3 dias seguidos
const idx: [string, number][] = [['2026-01-01', 1.01], ['2026-01-02', 1.0201], ['2026-01-03', 1.030301]];

describe('relatório por ativo', () => {
  it('CDI do período conta a partir do dia seguinte à compra', () => {
    expect(cdiBetween(idx, '2026-01-02', '2026-01-03')).toBeCloseTo(2.01, 2);
    expect(cdiBetween(idx, '2025-12-01', '2026-01-03')).toBeNull();
  });

  it('esconde o CDI em papel que paga juros', () => {
    const d = inv({ name: 'CRA ECO 2029', balance: 50, amountOriginal: 40, purchaseDate: '2026-01-01' });
    const m = metrics(d, [d], idx, '2026-01-03');
    expect(m.pctOfCdi).toBeNull();
    expect(m.cdiNote).toMatch(/juros/);
  });

  it('compara com o CDI e soma o FGC por emissor', () => {
    const a = inv({ name: 'CDB C6 BANK', balance: 200_000, gross: 202_000, amountOriginal: 196_000, purchaseDate: '2026-01-02' });
    const b = inv({ name: 'LCA C6', balance: 100_000 });
    const c = inv({ name: 'DEB VAMOS', balance: 100_000 });
    const long: [string, number][] = [['2026-01-01', 1.01], ['2026-01-02', 1.0201], ['2026-12-01', 1.0302]];
    const m = metrics(a, [a, b, c], long, '2026-12-01');
    expect(m.pctOfCdi).toBeCloseTo((202 / 196 - 1) * 100 / (1.0302 / 1.01 - 1) / 100 * 100, 1);
    expect(m.issuer?.fgcTotal).toBe(302_000);
    expect(m.issuer?.count).toBe(2);
    expect(m.taxEstimate).toBe(2000);
    expect(issuerProfile(c)?.id).toBe('vamos');
  });

  it('não confunde CDB pós-fixado com Tesouro', () => {
    expect(issuerProfile(inv({ name: 'CDB PICPAY IPCA+ 2029' }))?.id).toBe('picpay');
    expect(issuerProfile(inv({ name: 'Tesouro IPCA+ 2033', id: 'manual:ntnb-2033' }))?.id).toBe('tesouro');
  });
});

describe('debênture sem o tipo no nome', () => {
  it('não mostra % do CDI (pode pagar juros ou amortizar)', () => {
    const d = inv({ name: 'VBRR11', balance: 50, amountOriginal: 40, purchaseDate: '2025-01-01' });
    expect(metrics(d, [d], [['2025-01-01', 1], ['2026-12-01', 1.3]], '2026-12-01').pctOfCdi).toBeNull();
    expect(issuerProfile(inv({ name: 'BRADES 6.5 22/01/30' }))?.id).toBe('bradesco');
  });
});
