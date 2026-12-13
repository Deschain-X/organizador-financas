import { describe, expect, it } from 'vitest';
import {
  curveValue,
  cardSummaries,
  foreignGain,
  incomeTaxRate,
  investmentGain,
  investmentValueAt,
  isTaxExempt,
  maturityProjection,
  monthEnd,
  assetProjection,
  netWorthByDay,
  netWorthByMonth,
  projectedAnnualRate,
  rateLabel,
} from './history';
import type { Account, Investment, Transaction } from './types';

const inv = (o: Partial<Investment>): Investment => ({
  id: 'i', source: 'pluggy', institution: 'XP', name: 'CDB', code: null, assetClass: 'Renda fixa', quantity: 1, price: null,
  balance: 0, updatedAt: '', status: 'active', ...o,
});
const tx = (accountId: string, date: string, amount: number, category: Transaction['category'] = 'Compras'): Transaction => ({
  id: `${accountId}${date}${amount}`, accountId, date, description: 'x', amount, category, source: 'pluggy',
});

describe('rateLabel', () => {
  it('descreve as taxas como o investidor fala', () => {
    expect(rateLabel({ rateType: 'CDI', rate: 110, fixedRate: null })).toBe('110% do CDI');
    expect(rateLabel({ rateType: 'CDI', rate: 100, fixedRate: 1.5 })).toBe('CDI + 1,5% a.a.');
    expect(rateLabel({ rateType: 'IPCA', rate: 100, fixedRate: 6.5 })).toBe('IPCA + 6,5% a.a.');
    expect(rateLabel({ rateType: null, rate: null, fixedRate: 13.43 })).toBe('13,43% a.a. (pré)');
    expect(rateLabel({ rateType: null, rate: null, fixedRate: null, twelveMonthRate: 18.2 })).toBe('18,2% em 12 meses');
    expect(rateLabel({ rateType: null, rate: null, fixedRate: null })).toBeNull();
  });
});

describe('investimentos', () => {
  it('calcula o ganho total e ao ano', () => {
    const g = investmentGain(inv({ amountOriginal: 1000, balance: 1210, purchaseDate: '2024-12-12' }), '2026-12-12')!;
    expect(g.gain).toBe(210);
    expect(g.totalPct).toBeCloseTo(21);
    expect(g.annualPct!).toBeCloseTo(10, 0);
    expect(investmentGain(inv({ balance: 500 }), '2026-12-12')).toBeNull();
  });
  it('estima o valor no passado', () => {
    const today = '2026-12-31';
    const cdb = inv({ amountOriginal: 1000, balance: 1210, purchaseDate: '2024-12-31' });
    expect(investmentValueAt(cdb, '2024-06-30', today)).toBe(0); // ainda não comprado
    expect(investmentValueAt(cdb, '2025-12-31', today)).toBeCloseTo(1100, -1); // metade do caminho, juros compostos
    expect(investmentValueAt(cdb, today, today)).toBe(1210);
    const fundo = inv({ balance: 1100, twelveMonthRate: 10 });
    expect(investmentValueAt(fundo, '2025-12-31', today)).toBeCloseTo(1000, 0);
    const resgatado = inv({ status: 'withdrawn', amountOriginal: 1000, purchaseDate: '2025-12-31', withdrawnDate: '2026-06-30', withdrawnAmount: 1050 });
    expect(investmentValueAt(resgatado, '2026-03-31', today)).toBeGreaterThan(1000);
    expect(investmentValueAt(resgatado, '2026-07-31', today)).toBe(0);
    const acao = inv({ code: 'PETR4', quantity: 100, balance: 4000, assetClass: 'Ações' });
    expect(investmentValueAt(acao, '2026-06-30', today, { '2026-06': 35 })).toBe(3500);
  });
});

describe('exterior', () => {
  it('separa ganho em dólar e variação cambial', () => {
    const g = foreignGain(inv({ code: 'VOO', currency: 'USD', quantity: 10, price: 550, avgPrice: 500, fxRate: 5.5, purchaseFx: 5, balance: 30250 }))!;
    expect(g.usdValue).toBe(5500);
    expect(g.usdGain).toBe(500);
    expect(g.usdPct).toBeCloseTo(10);
    expect(g.fxPct).toBeCloseTo(10);
    expect(g.brlPct).toBeCloseTo(21);
    expect(foreignGain(inv({}))).toBeNull();
  });
  it('usa preço e dólar de cada mês na evolução do patrimônio', () => {
    const voo = inv({ code: 'VOO', currency: 'USD', assetClass: 'Exterior', quantity: 10, price: 550, fxRate: 5.5, balance: 30250 });
    const [nov, dec] = netWorthByMonth({
      today: '2026-12-12', accounts: [], investments: [voo], withdrawn: [], liabilities: [], transactions: [], months: 2,
      closes: { VOO: { '2026-11': 500 }, 'USDBRL=X': { '2026-11': 5 } },
    });
    expect(nov.invested).toBe(25000);
    expect(dec.invested).toBe(30250);
  });
});

describe('valor no vencimento', () => {
  const r = { cdi: 10, ipca: 4 };
  it('converte cada tipo de taxa para taxa anual', () => {
    expect(projectedAnnualRate({ rateType: null, rate: null, fixedRate: 12 }, r)).toBe(12);
    expect(projectedAnnualRate({ rateType: 'IPCA', rate: 100, fixedRate: 6 }, r)).toBeCloseTo(10.24);
    expect(projectedAnnualRate({ rateType: 'CDI', rate: 100, fixedRate: 2 }, r)).toBeCloseTo(12.2);
    expect(projectedAnnualRate({ rateType: 'CDI', rate: 100, fixedRate: null }, r)).toBeCloseTo(10, 6);
    // 110% do CDI pela taxa diária: um pouco mais que 11%
    expect(projectedAnnualRate({ rateType: 'CDI', rate: 110, fixedRate: null }, r)!).toBeGreaterThan(11);
    expect(projectedAnnualRate({ rateType: 'CDI', rate: 110, fixedRate: null }, r)!).toBeLessThan(11.1);
    expect(projectedAnnualRate({ rateType: 'IPCA', rate: 100, fixedRate: null }, r)).toBeNull();
  });
  it('IR regressivo e isenção', () => {
    expect([100, 300, 600, 1000].map(incomeTaxRate)).toEqual([22.5, 20, 17.5, 15]);
    expect(isTaxExempt({ name: 'CRA - ECO SECURITIZADORA' })).toBe(true);
    expect(isTaxExempt({ name: 'LCI Banco X' })).toBe(true);
    expect(isTaxExempt({ name: 'CDB - BANCO PINE S/A' })).toBe(false);
    expect(isTaxExempt({ name: 'DEBENTURES - MOVIDA' })).toBe(false);
  });
  it('projeta do valor aplicado até o vencimento, bruto e líquido', () => {
    const cdb = inv({ name: 'CDB - Banco X', amountOriginal: 10000, balance: 10800, purchaseDate: '2026-01-01', dueDate: '2028-01-01', rateType: null, fixedRate: 12 });
    const p = maturityProjection(cdb, '2026-12-12', r)!;
    expect(p.gross).toBeCloseTo(10000 * 1.12 ** (730 / 365), 0);
    expect(p.taxRate).toBe(15);
    expect(p.net).toBeCloseTo(p.gross - (p.gross - 10000) * 0.15, 6);
    expect(p.gainVsToday).toBeCloseTo(p.net - 10800, 6);
    const cra = { ...cdb, name: 'CRA - Y' };
    expect(maturityProjection(cra, '2026-12-12', r)!.net).toBeCloseTo(p.gross, 6);
    // CRI que já amortizou metade: projeta do valor de hoje, não do aplicado.
    const amort = maturityProjection({ ...cdb, name: 'CRI - Z', balance: 5500 }, '2026-12-12', r)!;
    expect(amort.amortized).toBe(true);
    expect(amort.gross).toBeCloseTo(5500 * 1.12 ** ((Date.parse('2028-01-01') - Date.parse('2026-12-12')) / 86_400_000 / 365), 0);
    expect(maturityProjection({ ...cdb, dueDate: '2026-06-01' }, '2026-12-12', r)).toBeNull(); // já venceu
    expect(maturityProjection({ ...cdb, fixedRate: null }, '2026-12-12', r)).toBeNull(); // sem taxa
  });
});

describe('netWorthByMonth', () => {
  it('conta internacional: o câmbio enviado só entra no mês em que foi enviado', () => {
    const accounts: Account[] = [{ id: 'c', source: 'pluggy', institution: 'XP', name: 'XP', kind: 'conta', balance: 0, updatedAt: '' }];
    const usd = inv({ name: 'Caixa (US$)', code: null, currency: 'USD', assetClass: 'Exterior', quantity: 50000, price: 1, fxRate: 5, balance: 250000 });
    const transactions = [{ ...tx('c', '2026-12-05', -79000, 'Transferências'), description: 'Cambio VD Intern' }];
    const [nov, dec] = netWorthByMonth({ today: '2026-12-12', accounts, investments: [usd], withdrawn: [], liabilities: [], transactions, months: 2 });
    expect(nov).toMatchObject({ cash: 79000, invested: 171000, netWorth: 250000 });
    expect(dec).toMatchObject({ cash: 0, invested: 250000, netWorth: 250000 });
  });
  it('reconstrói contas, cartão e aplicações de trás para frente', () => {
    const accounts: Account[] = [
      { id: 'c', source: 'pluggy', institution: 'Nu', name: 'Conta', kind: 'conta', balance: 5000, updatedAt: '' },
      { id: 'k', source: 'pluggy', institution: 'Nu', name: 'Cartão', kind: 'cartao', balance: 800, updatedAt: '' },
    ];
    const transactions = [
      tx('c', '2026-12-05', 6000, 'Salário e renda'),
      tx('c', '2026-11-20', -10000, 'Investimentos'), // compra do CDB
      tx('k', '2026-12-03', -800),
      tx('k', '2026-12-10', 1200, 'Pagamento de fatura'),
    ];
    const cdb = inv({ amountOriginal: 10000, balance: 10100, purchaseDate: '2026-11-20' });
    const rows = netWorthByMonth({ today: '2026-12-12', accounts, investments: [cdb], withdrawn: [], liabilities: [], transactions, months: 3 });
    expect(rows.map((r) => r.month)).toEqual(['2026-10', '2026-11', '2026-12']);
    const [oct, nov, dec] = rows;
    expect(dec).toMatchObject({ cash: 5000, invested: 10100, cardDebt: 800, netWorth: 14300 });
    expect(nov.cash).toBe(-1000); // 5000 - 6000 de salário que ainda não tinha entrado
    expect(nov.cardDebt).toBe(1200); // 800 + 800 de compra - 1200 de pagamento, invertidos
    expect(nov.invested).toBeGreaterThan(10000);
    expect(oct.cash).toBe(9000); // antes da compra do CDB
    expect(oct.invested).toBe(0);
  });
  it('conta como aplicado, antes do resgate, um fundo que o banco não lista mais', () => {
    const accounts: Account[] = [{ id: 'c', source: 'pluggy', institution: 'XP', name: 'XP', kind: 'conta', balance: 240000, updatedAt: '' }];
    const transactions = [
      { ...tx('c', '2026-12-05', 240000, 'Investimentos'), description: 'RESGATE ARX Fuji FIC de FIF RF CP RL' },
      { ...tx('c', '2026-12-06', 50, 'Investimentos'), description: 'Resgate de Cashback' },
    ];
    const known = inv({ name: 'Fundo 24 Horas FIRF RL', balance: 0 });
    const rows = netWorthByMonth({ today: '2026-12-12', accounts, investments: [known], withdrawn: [], liabilities: [], transactions, months: 2 });
    expect(rows[0]).toMatchObject({ month: '2026-11', cash: -50, invested: 240000 });
    expect(rows[0].netWorth).toBe(240000 - 50); // só o cashback "aparece" como ganho do mês
    expect(rows[1].netWorth).toBe(240000);
  });
  it('desfaz resgates parciais de um fundo sem valor de compra', () => {
    const accounts: Account[] = [{ id: 'c', source: 'pluggy', institution: 'XP', name: 'XP', kind: 'conta', balance: 1000, updatedAt: '' }];
    const fundo = inv({ name: 'ARX Fuji FIC de FIF RF CP RL', assetClass: 'Fundos', balance: 174000 });
    const transactions = [{ ...tx('c', '2026-12-05', 1000, 'Investimentos'), description: 'RESGATE ARX Fuji FIC de FIF RF CP RL' }];
    const [nov, dec] = netWorthByMonth({ today: '2026-12-12', accounts, investments: [fundo], withdrawn: [], liabilities: [], transactions, months: 2 });
    expect(nov).toMatchObject({ cash: 0, invested: 175000, netWorth: 175000 });
    expect(dec.netWorth).toBe(175000);
  });
  it('calcula o fim do mês', () => {
    expect(monthEnd('2026-02')).toBe('2026-02-28');
    expect(monthEnd('2026-12')).toBe('2026-12-31');
  });
});

describe('cartões', () => {
  it('resume fatura, limite e gastos do mês', () => {
    const accounts: Account[] = [{ id: 'k', source: 'pluggy', institution: 'Nu', name: 'Ultravioleta', kind: 'cartao', balance: 900, updatedAt: '', creditLimit: 5000, availableLimit: null }];
    const bills = [
      { id: 'b2', accountId: 'k', dueDate: '2026-11-03', total: 1500, minimum: null },
      { id: 'b1', accountId: 'k', dueDate: '2026-10-03', total: 1200, minimum: null },
    ];
    const [c] = cardSummaries(accounts, bills, [tx('k', '2026-12-02', -300), tx('k', '2026-11-15', -200), tx('k', '2026-12-04', 900, 'Pagamento de fatura')], '2026-12-12');
    expect(c).toMatchObject({ openBill: 900, availableLimit: 4100, spentThisMonth: 300, spentLastMonth: 200 });
    expect(c.bills.map((b) => b.dueDate)).toEqual(['2026-10-03', '2026-11-03']);
  });
});

describe('patrimônio dia a dia', () => {
  it('desfaz os lançamentos de depois de cada dia', () => {
    const conta: Account = { id: 'c', source: 'pluggy', institution: 'Nubank', name: 'Conta', kind: 'conta', balance: 1000, updatedAt: '' };
    const rows = netWorthByDay({
      today: '2026-12-03', accounts: [conta], investments: [], withdrawn: [], liabilities: [],
      transactions: [tx('c', '2026-12-02', -200), tx('c', '2026-12-03', 500)],
    });
    expect(rows.map((r) => r.date)).toEqual(['2026-12-01', '2026-12-02', '2026-12-03']);
    expect(rows.map((r) => r.netWorth)).toEqual([700, 500, 1000]);
  });
});

describe('projeção por aplicação', () => {
  it('usa a taxa de cada uma e cai para 12 meses ou CDI', () => {
    const r = { cdi: 10, ipca: 4 };
    const [pre, fundo, acao] = assetProjection([
      inv({ id: 'a', balance: 10000, fixedRate: 12 }),
      inv({ id: 'b', balance: 5000, twelveMonthRate: 80 }),
      inv({ id: 'c', balance: 1000, assetClass: 'Ações' }),
      inv({ id: 'd', balance: 0, fixedRate: 12 }),
    ], r, 2);
    expect(pre.basis).toBe('contratada');
    expect(pre.values[2]).toBeCloseTo(12544);
    expect(fundo.rate).toBe(25);
    expect(fundo.basis).toBe('12 meses');
    expect(acao.basis).toBe('CDI');
    expect(acao.monthlyYield).toBeCloseTo(1000 * (1.1 ** (1 / 12) - 1));
  });
});

describe('curveValue', () => {
  const base = { id: 'x', source: 'pluggy', institution: 'XP', code: null, quantity: null, price: null, updatedAt: '' } as const;
  const r = { cdi: 14, ipca: 4.5 };
  it('usa o bruto da conexão nos CDBs e a taxa contratada nas isentas', () => {
    expect(curveValue({ ...base, name: 'CDB C6', assetClass: 'Renda fixa', balance: 253993.74, gross: 265100.73 }, '2026-12-12', r)).toBe(265100.73);
    const cra = { ...base, name: 'CRA Minerva', assetClass: 'Renda fixa' as const, balance: 43555.75, gross: 43555.75, amountOriginal: 48191.95, purchaseDate: '2024-07-19', rateType: null, fixedRate: 12.3, dueDate: '2029-03-15' };
    const c = curveValue(cra, '2026-12-12', r);
    // XP mostra R$ 49.907,10: juros semestrais, último pagamento em 15/09/2026.
    expect(c).toBeGreaterThan(49000);
    expect(c).toBeLessThan(50200);
    // Mercado muito abaixo do aplicado: usa a curva desde a compra.
    const mrv = { ...base, name: 'CRI MRV', assetClass: 'Renda fixa' as const, balance: 22726, amountOriginal: 31529, purchaseDate: '2026-02-23', dueDate: '2032-09-15', rateType: 'IPCA', fixedRate: 8.9 };
    expect(curveValue(mrv, '2026-12-12', r)).toBeGreaterThan(32000);
    expect(curveValue({ ...mrv, source: 'manual', balance: 41178.69 }, '2026-12-12', r)).toBe(41178.69);
    // Menos da metade do aplicado: perda real, fica a mercado.
    expect(curveValue({ ...mrv, name: 'Debêntures CVC', balance: 4921, amountOriginal: 10801 }, '2026-12-12', r)).toBe(4921);
    expect(curveValue({ ...base, name: 'Fundo', assetClass: 'Fundos', balance: 100, gross: 101 }, '2026-12-12', r)).toBe(100); // fundo não tem curva: igual a mercado
  });
});
