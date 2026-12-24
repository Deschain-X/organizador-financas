// Módulos das 30 melhorias: IR, liquidez, reserva, parcelas, agenda, concentração, choque, mês a mês, pasta do IR e avisos.
import { describe, expect, it } from 'vitest';
import type { CardSummary, Dashboard, Investment, Transaction } from './types';
import { buildModel } from './model';
import { incomeTaxRate, issueYear, paperTaxRate, taxTreatment } from './tax';
import { liquidityLadder, reserveFunds } from './liquidity';
import { cashAgenda, futureInstallments } from './agenda';
import { concentration } from './concentration';
import { shock } from './shock';
import { compound, monthlyReturns } from './returns';
import { taxCsv, taxReport } from './tax-report';
import { visible } from './alerts';
import { yearBalance } from './cost';
import { benchmark } from './benchmark';
import { fgcRoom } from './fgc-room';
import { fgcCoverage } from './maturities';
import { radarTax, taxNote } from './radar';

const today = '2026-12-24';
const rates = { cdi: 14, ipca: 5 };
let n = 0;
const inv = (o: Partial<Investment>): Investment => ({ id: `i${++n}`, source: 'pluggy', institution: 'XP', name: 'CDB', code: null, assetClass: 'Renda fixa', quantity: null, price: null, balance: 1000, updatedAt: '', ...o });
const tx = (o: Partial<Transaction>): Transaction => ({ id: `t${++n}`, accountId: 'cc', date: '2026-12-01', description: 'x', amount: -10, category: 'Compras', source: 'pluggy', ...o }) as Transaction;
const model = (investments: Investment[], recentTransactions: Transaction[] = []) => buildModel({ investments, recentTransactions, rates } as never, 'mercado', today);

describe('IR (Lei 15.588/2026)', () => {
  it('LCI e LCA compradas a partir de 2027 pagam 5%; as antigas seguem isentas', () => {
    expect(taxTreatment({ name: 'LCA BANCO PINE', purchaseDate: '2026-12-31' })).toBe('isento');
    expect(taxTreatment({ name: 'LCA BANCO PINE', purchaseDate: '2027-01-01' })).toBe('lei5');
    expect(paperTaxRate({ name: 'LCI X', purchaseDate: '2027-03-01' }, 30)).toBe(5);
  });
  it('CRA usa o ano de emissão do código, não a data da compra', () => {
    expect(issueYear({ name: 'CRA', code: 'CRA022001E2' })).toBe(2022);
    expect(taxTreatment({ name: 'CRA ECO', code: 'CRA022001E2', purchaseDate: '2027-05-01' })).toBe('isento');
    expect(taxTreatment({ name: 'CRA ECO', code: 'CRA027001E2', purchaseDate: '2027-05-01' })).toBe('lei5');
  });
  it('debênture incentivada segue isenta e CDB segue a tabela', () => {
    expect(taxTreatment({ name: 'Debênture incentivada X', purchaseDate: '2027-05-01' })).toBe('isento');
    expect([180, 181, 361, 721].map(incomeTaxRate)).toEqual([22.5, 20, 17.5, 15]);
    expect(taxTreatment({ name: 'CDB X' })).toBe('regressiva');
  });
  it('o Radar aplica a mesma regra', () => {
    const lca = { kind: 'LCA', taxFree: true } as const;
    expect(radarTax(lca, 400, '2026-12-31')).toBe(0);
    expect(radarTax(lca, 400, '2027-01-01')).toBe(0.05);
    expect(taxNote(lca, '2027-01-01')).toBe('IR de 5%');
    expect(radarTax({ kind: 'Debênture incentivada', taxFree: true }, 400, '2027-01-01')).toBe(0);
  });
});

describe('liquidez e reserva', () => {
  const list = [
    inv({ id: 'longo', name: 'CDB BANCO X', balance: 50_000, dueDate: '2030-01-01' }),
    inv({ id: 'diario', name: 'CDB liquidez diária', balance: 20_000 }),
    inv({ id: 'curto', name: 'LCI BANCO Y', balance: 10_000, dueDate: '2027-06-01' }),
  ];
  it('a escada soma tudo e acumula', () => {
    const l = liquidityLadder(model(list), 5000);
    expect(l.map((r) => r.total)).toEqual([25_000, 0, 10_000, 50_000]);
    expect(l.at(-1)!.cumulative).toBe(85_000);
    expect(l.reduce((s, r) => s + r.pct, 0)).toBeCloseTo(100);
  });
  it('título longo não vira reserva; o que a pessoa marcou manda', () => {
    const p = model(list).positions;
    const acc = [{ kind: 'conta', balance: 5000 }, { kind: 'cartao', balance: 900 }] as never;
    expect(reserveFunds(p, acc, [], today).total).toBe(25_000);
    expect(reserveFunds(p, acc, [{ kind: 'reserva', investmentIds: ['curto'] }] as never, today).total).toBe(15_000);
  });
});

describe('parcelas e agenda', () => {
  const txs = [
    tx({ accountId: 'c1', date: '2026-11-10', description: 'Loja (parcela 1/4)', amount: -100 }),
    tx({ accountId: 'c1', date: '2026-12-10', description: 'Loja (parcela 2/4)', amount: -100 }),
    tx({ accountId: 'c1', date: '2026-12-10', description: 'Fim (parcela 3/3)', amount: -50 }),
  ];
  it('conta só o que falta de cada compra, sem repetir', () => {
    expect(futureInstallments(txs, today).map((f) => [f.month, f.n, f.amount])).toEqual([['2027-01', 3, 100], ['2027-02', 4, 100]]);
  });
  it('financiamento repetido nos gastos fixos entra uma vez', () => {
    const data = {
      cards: [{ id: 'c1', institution: 'Banco', openBill: 300, dueDate: '2027-01-05' }] as CardSummary[],
      liabilities: [{ id: 'l', name: 'Casa', institution: 'Y', outstanding: 100_000, installment: 1000 }],
      fixedExpenses: [{ id: 'f', description: 'Financiamento', amount: 1000, day: 18, since: '2026-01' }, { id: 'g', description: 'Escola', amount: 500, day: 5, since: '2026-01' }],
      recentTransactions: txs, rates,
    };
    const a = cashAgenda(data as never, [], today);
    expect(a.months).toHaveLength(12);
    const feb = a.months.find((m) => m.month === '2027-02')!;
    expect(feb.out).toBe(1000 + 500 + 100);
    // Em janeiro a parcela já está dentro da fatura aberta.
    expect(a.months.find((m) => m.month === '2027-01')!.out).toBe(1000 + 500 + 300);
  });
});

describe('concentração, choque e FGC', () => {
  const list = [
    inv({ id: 'a', name: 'CDB BANCO C6', balance: 200_000, dueDate: '2028-01-01', rateType: 'CDI', rate: 100 }),
    inv({ id: 'b', name: 'LCI BANCO C6', balance: 100_000, dueDate: '2028-01-01', rateType: 'CDI', rate: 90 }),
    inv({ id: 'pre', name: 'Tesouro Prefixado 2031', assetClass: 'Tesouro Direto', balance: 100_000, dueDate: '2031-01-01', rateType: 'PRE', fixedRate: 13 }),
    inv({ id: 'usd', name: 'Fundo lá fora', assetClass: 'Exterior', currency: 'USD', balance: 50_000 }),
  ];
  const m = model(list);
  it('junta o mesmo devedor', () => {
    const c = concentration(m);
    expect(c.debtors[0]).toMatchObject({ value: 300_000, count: 2, sector: 'Bancos' });
    expect(c.sectors.reduce((s, r) => s + r.pct, 0)).toBeCloseTo(100);
  });
  it('sem choque nada muda; dólar e juros batem só em quem devem', () => {
    expect(shock(m, { rates: 0, dollar: 0, debtor: null })).toMatchObject({ before: 450_000, after: 450_000 });
    expect(shock(m, { rates: 0, dollar: -20, debtor: null }).dollar).toBe(-10_000);
    const up = shock(m, { rates: 1, dollar: 0, debtor: null });
    expect(up.items.map((i) => i.id)).toEqual(['pre']);
    expect(up.rates).toBeLessThan(0);
  });
  it('calote: o FGC devolve até R$ 250 mil no banco', () => {
    const r = shock(m, { rates: 0, dollar: 0, debtor: concentration(m).debtors[0].key });
    expect(r.fgcPays).toBe(250_000);
    expect(r.credit).toBe(-50_000);
  });
  it('espaço no FGC por oferta', () => {
    const room = fgcRoom(fgcCoverage(list, today, rates));
    expect(room({ kind: 'CDB', issuer: 'Banco C6 S.A.', name: 'CDB C6' })).toEqual({ used: 300_000, room: 0 });
    expect(room({ kind: 'LCA', issuer: 'Banco Novo', name: 'LCA' })).toEqual({ used: 0, room: 250_000 });
    expect(room({ kind: 'Debênture', issuer: 'Banco C6', name: 'x' })).toBeNull();
  });
});

describe('rentabilidade mês a mês', () => {
  it('usa os valores gravados e não conta aporte como ganho', () => {
    const old = inv({ id: 'v', balance: 1100, amountOriginal: 1000, purchaseDate: '2026-01-01' });
    const novo = inv({ id: 'n', balance: 510, amountOriginal: 500, purchaseDate: '2026-12-10' });
    const [r] = monthlyReturns({ today, investments: [old, novo], withdrawn: [], transactions: [], cdiIndex: [['2026-11-30', 1], [today, 1.01]], recorded: { '2026-11-30': { v: 1080 } }, months: 1 });
    expect(r).toMatchObject({ month: '2026-12', gain: 30, base: 1580, source: 'real' });
    expect(r.cdiPct).toBeCloseTo(1);
  });
  it('compõe os meses', () => {
    const row = (pct: number) => ({ month: 'x', gain: 1, base: 100, pct, cdiPct: 1, source: 'real' as const });
    const c = compound([row(10), row(10)]);
    expect(c.pct).toBeCloseTo(21);
    expect(c.cdi).toBeCloseTo(2.01);
  });
});

describe('um só número de ganho', () => {
  it('a ponte do Desempenho fecha com o ganho da Carteira', () => {
    const m = model([
      inv({ name: 'CDB BANCO C6', balance: 11_000, amountOriginal: 10_000, purchaseDate: '2026-02-01' }),
      inv({ name: 'CRI pagador', balance: 5200, amountOriginal: 5000, purchaseDate: '2024-01-01' }),
      inv({ name: 'Sem custo', balance: 900 }),
    ]);
    const b = benchmark(m, [['2025-12-01', 1], [today, 1.14]], [['2025-12-01', 1], [today, 1.05]]);
    expect(m.gains.gain - b.bridge.notCompared + b.bridge.partial).toBeCloseTo(b.points.at(-1)!.portfolio - b.points.at(-1)!.applied, 0);
  });
});

describe('pasta do IR', () => {
  const r = taxReport({
    year: 2026, today, accounts: [{ id: 'cc', kind: 'conta', name: 'Conta; principal', institution: 'B', balance: 100 }] as never, liabilities: [], withdrawn: [],
    investments: [inv({ name: '=SOMA(A1)', amountOriginal: 900 })], transactions: [],
  });
  it('ano aberto usa hoje e o custo de compra', () => {
    expect(r).toMatchObject({ asOf: today, closed: false });
    expect(r.positions[0]).toMatchObject({ cost: 900, value: 1000 });
  });
  it('a planilha não executa fórmula nem quebra a coluna', () => {
    const csv = taxCsv(r);
    expect(csv.startsWith('\ufeff')).toBe(true);
    expect(csv).toContain("'=SOMA(A1)");
    expect(csv).toContain('"Conta; principal"');
    expect(csv).toContain('900,00');
  });
});

describe('avisos e sobra', () => {
  it('feito e adiado somem até a data', () => {
    const items = [{ key: 'a' }, { key: 'b' }];
    expect(visible(items, { a: { status: 'adiado', until: '2026-12-31' }, b: { status: 'feito', until: today } } as never, today)).toEqual([{ key: 'b' }]);
  });
  it('a sobra do trabalho não inclui juros recebidos', () => {
    const y = yearBalance({
      month: '2026-12', portfolioEarnings: null,
      recentTransactions: [
        tx({ date: '2026-11-05', description: 'Pagamento salario', amount: 1000, category: 'Salário e renda' }),
        tx({ date: '2026-11-06', description: 'Rendimento juros CRA', amount: 200, category: 'Salário e renda' }),
        tx({ date: '2026-11-07', amount: -400 }),
        tx({ date: '2026-12-07', amount: -999 }),
      ],
    } as unknown as Dashboard);
    expect(y).toMatchObject({ work: 1000, interest: 200, spend: 400, surplus: 600, months: ['2026-11'] });
  });
});
