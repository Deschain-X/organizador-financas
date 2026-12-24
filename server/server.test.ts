import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from './app';
import { openDb } from './db';
import { parseStatement } from './importers';
import { loanAnnualRate, mapTransaction, purchaseFrom, syncPluggy, type PluggyLike } from './pluggy';
import { fetchQuote, refreshIpca, refreshQuotes } from './quotes';
import { foreignGain, maturityProjection } from '../shared/history';

const setup = (password?: string) => {
  const db = openDb(':memory:');
  const status = { pluggy: null, quotes: null, error: null };
  const app = createApp({ db, status, runSync: async () => 'ok', password, today: () => '2026-12-12' });
  return { db, app };
};

describe('importers', () => {
  it('lê CSV da conta Nubank', () => {
    const csv = 'Data,Valor,Identificador,Descrição\n05/12/2026,-45.90,abc-1,Compra no débito - IFOOD\n06/12/2026,5000.00,abc-2,Transferência recebida - Salario';
    const t = parseStatement(csv, 'nu');
    expect(t).toHaveLength(2);
    expect(t[0]).toMatchObject({ date: '2026-12-05', amount: -45.9, category: 'Restaurantes e delivery', id: 'import:nu:abc-1' });
  });
  it('lê CSV do cartão Nubank (positivo = compra)', () => {
    const csv = 'date,title,amount\n2026-12-01,Netflix.com,55.90\n2026-12-02,Pagamento recebido,-1000.00';
    const t = parseStatement(csv, 'nucard');
    expect(t[0]).toMatchObject({ amount: -55.9, category: 'Assinaturas' });
    expect(t[1].category).toBe('Pagamento de fatura');
  });
  it('lê OFX', () => {
    const ofx = `OFXHEADER:100\n<OFX><BANKTRANLIST>\n<STMTTRN>\n<TRNTYPE>DEBIT\n<DTPOSTED>20261203120000\n<TRNAMT>-180,35\n<FITID>123\n<MEMO>CEEE EQUATORIAL\n</STMTTRN>\n</BANKTRANLIST></OFX>`;
    expect(parseStatement(ofx, 'bb')[0]).toMatchObject({ date: '2026-12-03', amount: -180.35, category: 'Contas da casa' });
  });
});

describe('pluggy', () => {
  it('converte sinal de transações de cartão e conta', () => {
    const base = { id: '1', accountId: 'a', date: new Date('2026-12-01'), description: 'UBER *TRIP', amount: 30, category: 'Taxi and ride-hailing', creditCardMetadata: null } as never;
    expect(mapTransaction({ ...(base as object), type: 'DEBIT' } as never).amount).toBe(-30);
    expect(mapTransaction({ ...(base as object), type: 'CREDIT' } as never).amount).toBe(30);
  });
  it('compra parcelada cai no mês de cada parcela; à vista fica na data da compra', () => {
    const base = { id: '1', accountId: 'k', date: new Date('2026-12-03'), description: 'JIM.COM', amount: 1500, type: 'DEBIT', category: null } as never;
    const parcela = mapTransaction({ ...(base as object), creditCardMetadata: { purchaseDate: new Date('2026-10-24'), installmentNumber: 2, totalInstallments: 3 } } as never);
    expect(parcela).toMatchObject({ date: '2026-12-03', description: 'JIM.COM (parcela 2/3)' });
    const avista = mapTransaction({ ...(base as object), creditCardMetadata: { purchaseDate: new Date('2026-11-28'), totalInstallments: 1 } } as never);
    expect(avista).toMatchObject({ date: '2026-11-28', description: 'JIM.COM' });
    // Última parcela ainda pendente, sem número de parcela, prevista para a fatura de dezembro.
    const prevista = mapTransaction({ ...(base as object), date: new Date('2026-10-24'), status: 'PENDING',
      creditCardMetadata: { purchaseDate: new Date('2026-10-24'), billPostDate: '2026-12-01' } } as never);
    expect(prevista).toMatchObject({ date: '2026-12-01', description: 'JIM.COM (parcela prevista)' });
    const pendenteAVista = mapTransaction({ ...(base as object), date: new Date('2026-12-10'), status: 'PENDING',
      creditCardMetadata: { purchaseDate: new Date('2026-12-10'), billPostDate: '2027-01-01' } } as never);
    expect(pendenteAVista.date).toBe('2026-12-10');
  });
  it('normaliza taxa do financiamento', () => {
    expect(loanAnnualRate({ interestRates: [{ preFixedRate: 0.0899, taxPeriodicity: 'YEARLY' }], CET: null } as never)).toBeCloseTo(8.99);
    expect(loanAnnualRate({ interestRates: [{ preFixedRate: 1, taxPeriodicity: 'MONTHLY' }], CET: null } as never)).toBeCloseTo(12.68, 1);
  });
  it('sincroniza contas, transações, investimentos e financiamento', async () => {
    const { db } = setup();
    const fake: PluggyLike = {
      fetchItem: async () => ({ connector: { name: 'Nubank' } }),
      fetchAccounts: async () => ({
        results: [
          { id: 'c1', type: 'BANK', subtype: 'CHECKING_ACCOUNT', balance: 2500, name: 'Conta', marketingName: 'NuConta' },
          { id: 'k1', type: 'CREDIT', subtype: 'CREDIT_CARD', balance: 900, name: 'Cartão', marketingName: null },
        ] as never,
      }),
      fetchAllTransactions: async (accountId) =>
        accountId === 'k1'
          ? ([{ id: 't1', accountId: 'k1', date: new Date('2026-12-02'), description: 'IFOOD', amount: 60, type: 'DEBIT', category: null, creditCardMetadata: null }] as never)
          : [],
      fetchInvestments: async () => ({
        results: [{ id: 'i1', name: 'Tesouro Selic 2029', code: null, type: 'FIXED_INCOME', subtype: 'TREASURY', balance: 10000, quantity: 1, value: 10000, status: 'ACTIVE', institution: null }] as never,
      }),
      fetchLoans: async () => ({
        results: [{ id: 'l1', productName: 'Financiamento habitacional', contractAmount: 300000, payments: { contractOutstandingBalance: 250000 }, installments: { dueInstallments: 280 }, interestRates: [], CET: 0.1 }] as never,
      }),
    };
    const counts = await syncPluggy(db, fake, ['item1']);
    expect(counts).toEqual({ accounts: 2, transactions: 1, investments: 1, loans: 1 });
    expect(db.accounts().find((a) => a.kind === 'cartao')!.balance).toBe(900);
    expect(db.investments()[0].assetClass).toBe('Tesouro Direto');
    expect(db.liabilities()[0]).toMatchObject({ outstanding: 250000, remainingInstallments: 280, annualRate: 10 });
  });
  it('guarda taxa e valor aplicado, resgates, faturas e limite do cartão', async () => {
    const { db, app } = setup();
    const fake: PluggyLike = {
      fetchItem: async () => ({ connector: { name: 'MeuPluggy' } }),
      fetchAccounts: async () => ({
        results: [
          {
            id: 'k1', type: 'CREDIT', subtype: 'CREDIT_CARD', balance: 900, name: 'Cartão', marketingName: 'Nu ultravioleta',
            creditData: { balanceDueDate: new Date('2026-12-20'), minimumPayment: 90, creditLimit: null, availableCreditLimit: null,
              disaggregatedCreditLimits: [{ creditLineLimitType: 'LIMITE_CREDITO_TOTAL', limitAmount: 10000, availableAmount: 9100 }] },
          },
        ] as never,
      }),
      fetchAllTransactions: async () => [],
      fetchCreditCardBills: async () => ({ results: [{ id: 'b1', dueDate: new Date('2026-11-20'), totalAmount: 1500, minimumPaymentAmount: 150 }] as never }),
      fetchInvestments: async () => ({
        results: [
          { id: 'i1', name: 'CDB Banco X', code: null, type: 'FIXED_INCOME', subtype: 'CDB', balance: 11000, quantity: 1, value: 11000, status: 'ACTIVE',
            institution: null, amountOriginal: 10000, purchaseDate: new Date('2025-12-01'), dueDate: new Date('2028-12-01'), rateType: 'CDI', rate: 110, fixedAnnualRate: null },
          { id: 'i2', name: 'Fundo Y', code: null, type: 'MUTUAL_FUND', subtype: 'STOCK_FUND', balance: 0, quantity: 0, value: 0, status: 'TOTAL_WITHDRAWAL',
            institution: null, lastTwelveMonthsRate: 12 },
        ] as never,
      }),
      fetchInvestmentTransactions: async () => ({ results: [{ type: 'SELL', movementType: 'DEBIT', date: new Date('2026-06-10'), amount: 5000, netAmount: 4900 }] as never }),
      fetchLoans: async () => ({ results: [] }),
    };
    const counts = await syncPluggy(db, fake, ['item1']);
    expect(counts.investments).toBe(1);
    expect(db.investments()).toHaveLength(1);
    expect(db.investments()[0]).toMatchObject({ amountOriginal: 10000, purchaseDate: '2025-12-01', dueDate: '2028-12-01', rateType: 'CDI', rate: 110 });
    expect(db.withdrawnInvestments()[0]).toMatchObject({ withdrawnDate: '2026-06-10', withdrawnAmount: 4900 });
    expect(db.accounts()[0]).toMatchObject({ creditLimit: 10000, availableLimit: 9100, dueDate: '2026-12-20', minimumPayment: 90 });

    const d = (await request(app).get('/api/dashboard').expect(200)).body;
    expect(d.cards[0]).toMatchObject({ openBill: 900, creditLimit: 10000, bills: [{ dueDate: '2026-11-20', total: 1500 }] });
    expect(d.netWorthMonthly).toHaveLength(12);
    // Em junho o fundo resgatado ainda existia; em dezembro só o CDB.
    expect(d.netWorthMonthly.find((r: { month: string }) => r.month === '2026-05').invested).toBeGreaterThan(14000);
    expect(d.netWorthMonthly.at(-1).invested).toBe(11000);
  });
});

describe('quotes', () => {
  const fakeFetch = (price: number) => (async () => new Response(JSON.stringify({ chart: { result: [{ meta: { regularMarketPrice: price } }] } }))) as never;
  it('busca preço sem token e atualiza saldo pelo número de cotas', async () => {
    expect(await fetchQuote('PETR4', fakeFetch(38.5), '')).toBe(38.5);
    const { db } = setup();
    db.upsertInvestment({ id: 'x', source: 'manual', institution: 'XP', name: 'PETR4', code: 'PETR4', assetClass: 'Ações', quantity: 100, price: 30, balance: 3000, updatedAt: '' });
    const r = await refreshQuotes(db, fakeFetch(40));
    expect(r.updated).toBe(1);
    expect(db.investments()[0].balance).toBe(4000);
  });
});

describe('API', () => {
  it('cadastra itens manuais e monta o painel', async () => {
    const { app } = setup();
    await request(app).post('/api/accounts').send({ institution: 'Banco do Brasil', name: 'Conta BB', balance: 800 }).expect(201);
    await request(app).post('/api/investments').send({ code: 'hglg11', quantity: 10, price: 160 }).expect(201);
    await request(app).post('/api/liabilities').send({ outstanding: 200000, annualRate: 9.5 }).expect(201);
    await request(app).post('/api/transactions').send({ date: '2026-12-05', description: 'Zaffari', amount: -350 }).expect(201);
    await request(app).put('/api/settings').send({ targets: { FIIs: 50, 'Renda fixa': 40 } }).expect(400);
    await request(app).put('/api/settings').send({ targets: { FIIs: 50, 'Renda fixa': 50 }, budgets: { Mercado: 300 } }).expect(200);

    const d = (await request(app).get('/api/dashboard').expect(200)).body;
    expect(d.netWorth).toMatchObject({ assets: 2400, liabilities: 200000 });
    expect(d.investments[0]).toMatchObject({ code: 'HGLG11', assetClass: 'FIIs', balance: 1600 });
    expect(d.spending.expenses).toBe(350);
    expect(d.suggestions.map((s: { title: string }) => s.title)).toContain('Mercado passou do orçamento');
    expect(d.history).toHaveLength(1);

    const split = (await request(app).post('/api/contribution').send({ amount: 1000 }).expect(200)).body;
    expect(split['Renda fixa']).toBeCloseTo(1000);
  });
  it('mantém categoria corrigida à mão após nova sincronização', async () => {
    const { app, db } = setup();
    const { id } = (await request(app).post('/api/transactions').send({ date: '2026-12-05', description: 'Loja X', amount: -50 })).body;
    await request(app).patch(`/api/transactions/${id}`).send({ category: 'Lazer' }).expect(200);
    db.upsertTransaction({ id, accountId: 'manual', date: '2026-12-05', description: 'Loja X', amount: -50, category: 'Outros gastos', source: 'manual' });
    expect(db.transactions()[0].category).toBe('Lazer');
  });
  it('importa extrato', async () => {
    const { app } = setup();
    const r = await request(app).post('/api/import?account=nu').set('Content-Type', 'text/csv').send('date,title,amount\n2026-12-01,Spotify,21.90');
    expect(r.body.imported).toBe(1);
  });
  it('salva conexões de banco e gera token do Pluggy', async () => {
    const db = openDb(':memory:');
    let synced = 0;
    const fake = {
      fetchItem: async () => ({ connector: { name: 'MeuPluggy' }, status: 'UPDATED' }),
      createConnectToken: async () => ({ accessToken: 'tok' }),
    } as unknown as PluggyLike;
    const app = createApp({ db, status: { pluggy: null, quotes: null, error: null }, runSync: async () => synced++, pluggy: fake });
    expect((await request(app).post('/api/pluggy/connect-token').expect(200)).body.accessToken).toBe('tok');
    await request(app).post('/api/pluggy/items').send({ itemId: 'nao-e-id' }).expect(400);
    const id = '3f2a1b4c-5d6e-7f80-9a1b-2c3d4e5f6a7b';
    await request(app).post('/api/pluggy/items').send({ itemId: id }).expect(201);
    await request(app).post('/api/pluggy/items').send({ itemId: id }).expect(201);
    expect(synced).toBe(2);
    const st = (await request(app).get('/api/pluggy').expect(200)).body;
    expect(st).toEqual({ configured: true, items: [{ id, name: 'MeuPluggy', status: 'UPDATED' }] });
    await request(app).delete(`/api/pluggy/items/${id}`).expect(200);
    expect((await request(app).get('/api/pluggy')).body.items).toEqual([]);
  });
  it('cadastra posições da conta internacional em dólar e converte pela cotação', async () => {
    const db = openDb(':memory:');
    const prices: Record<string, number> = { 'USDBRL=X': 5.4, VOO: 500 };
    const app = createApp({ db, status: { pluggy: null, quotes: null, error: null }, runSync: async () => 0, quote: async (c) => prices[c] ?? null, today: () => '2026-12-12' });
    await request(app).post('/api/foreign-positions').send({ quantity: 'abc' }).expect(400);
    await request(app).post('/api/foreign-positions').send({ ticker: 'NAOEXISTE', quantity: 1 }).expect(400);
    await request(app).post('/api/foreign-positions').send({ quantity: 50000 }).expect(200);
    await request(app).post('/api/foreign-positions').send({ quantity: 10000 }).expect(200); // atualiza o caixa
    await request(app).post('/api/foreign-positions').send({ ticker: 'voo', quantity: 20, avgPrice: 400, purchaseFx: 5 }).expect(200);
    const d = (await request(app).get('/api/dashboard')).body;
    const caixa = d.investments.find((i: { id: string }) => i.id === 'manual:us:caixa');
    const voo = d.investments.find((i: { id: string }) => i.id === 'manual:us:voo');
    expect(d.investments).toHaveLength(2);
    expect(caixa).toMatchObject({ code: null, currency: 'USD', quantity: 10000, price: 1, fxRate: 5.4, balance: 54000 });
    expect(voo).toMatchObject({ code: 'VOO', assetClass: 'Exterior', quantity: 20, price: 500, balance: 54000, avgPrice: 400, purchaseFx: 5 });
    expect(d.netWorth.invested).toBe(108000);
    expect(d.rates).toMatchObject({ cdi: 13.65, ipca: 5.2 });
  });
  it('cadastra bonds e fundos em dólar pelo saldo e valor aplicado', async () => {
    const db = openDb(':memory:');
    const app = createApp({ db, status: { pluggy: null, quotes: null, error: null }, runSync: async () => 0, quote: async (c) => (c === 'USDBRL=X' ? 5 : null), today: () => '2026-12-12' });
    await request(app).post('/api/foreign-positions').send({ kind: 'bond', name: 'Klabin SA', value: 1000 }).expect(400); // sem vencimento
    await request(app).post('/api/foreign-positions').send({ kind: 'bond', name: 'Klabin SA', value: 999.63, invested: 1008.9, rate: 5.49, dueDate: '2029-04-03' }).expect(200);
    await request(app).post('/api/foreign-positions').send({ kind: 'fund', name: 'JP Morgan Global High Yield Bond (A)', value: 21110.58, invested: 20875 }).expect(200);
    await request(app).post('/api/foreign-positions').send({ kind: 'fund', name: 'JP Morgan Global High Yield Bond (A)', value: 21200, invested: 20875 }).expect(200); // atualiza
    const d = (await request(app).get('/api/dashboard')).body;
    expect(d.investments).toHaveLength(2);
    const bond = d.investments.find((i: { name: string }) => i.name === 'Klabin SA');
    const fund = d.investments.find((i: { name: string }) => i.name.startsWith('JP'));
    expect(bond).toMatchObject({ id: 'manual:us:bond:klabin-sa', code: null, dueDate: '2029-04-03', fixedRate: 5.49, avgPrice: 1 });
    expect(bond.balance).toBeCloseTo(999.63 * 5, 6);
    expect(foreignGain(bond)!.usdGain).toBeCloseTo(999.63 - 1008.9, 6);
    expect(fund.balance).toBeCloseTo(21200 * 5, 6);
    const p = maturityProjection(bond, '2026-12-12', d.rates)!;
    expect(p).toMatchObject({ foreign: true, taxRate: 0 });
    expect(p.gross).toBeCloseTo(999.63 * 5 * 1.0549 ** ((Date.parse('2029-04-03') - Date.parse('2026-12-12')) / 86_400_000 / 365), 4);
  });
  it('atualiza ativos em dólar na rodada de cotações', async () => {
    const { db } = setup();
    db.upsertInvestment({ id: 'manual:us:voo', source: 'manual', institution: 'XP Global', name: 'VOO', code: 'VOO', assetClass: 'Exterior', quantity: 2, price: 400, balance: 4000, updatedAt: '', currency: 'USD', fxRate: 5 });
    const urls: string[] = [];
    const f = (async (u: string) => {
      urls.push(u);
      return new Response(JSON.stringify({ chart: { result: [{ meta: { regularMarketPrice: u.includes('USDBRL') ? 5.5 : 510 } }] } }));
    }) as never;
    const r = await refreshQuotes(db, f);
    expect(r.updated).toBe(1);
    expect(urls.some((u) => u.includes('/VOO?'))).toBe(true);
    expect(db.investments()[0]).toMatchObject({ price: 510, fxRate: 5.5, balance: 2 * 510 * 5.5 });
  });
  it('busca câmbio no Yahoo sem o sufixo da B3', async () => {
    let url = '';
    const f = (async (u: string) => {
      url = u;
      return new Response(JSON.stringify({ chart: { result: [{ meta: { regularMarketPrice: 5.4 } }] } }));
    }) as never;
    expect(await fetchQuote('USDBRL=X', f, 'token-brapi')).toBe(5.4);
    expect(url).toContain('USDBRL%3DX?');
    await fetchQuote('PETR4', f, '');
    expect(url).toContain('PETR4.SA?');
  });
  it('sem chaves do Pluggy, explica o que falta', async () => {
    const { app } = setup();
    expect((await request(app).post('/api/pluggy/connect-token').expect(400)).body.error).toMatch(/PLUGGY_CLIENT_ID/);
  });
  it('exige senha quando configurada', async () => {
    const { app } = setup('segredo');
    await request(app).get('/api/dashboard').expect(401);
    await request(app).get('/api/dashboard').auth('andre', 'segredo').expect(200);
  });
});

describe('Pix na conta', () => {
  const me = { documentNumber: { type: 'CPF', value: '111.222.333-44' }, name: 'Andre' };
  const pix = (amount: number, other: Record<string, unknown> | null, description = 'Transferência enviada pelo Pix') => mapTransaction({
    id: 'p', accountId: 'a', date: new Date('2026-11-10T12:00:00Z'), description, amount: Math.abs(amount),
    type: amount < 0 ? 'DEBIT' : 'CREDIT', operationType: 'PIX', category: 'Transfers',
    paymentData: other ? (amount < 0 ? { payer: me, receiver: other } : { payer: other, receiver: me }) : null,
  } as never, false, '11122233344');

  it('compra por Pix para empresa conta como gasto', () => {
    const t = pix(-80, { documentNumber: { type: 'CNPJ', value: '12.345.678/0001-90' }, name: 'Padaria Pao Bom' });
    expect(t.description).toBe('Pix para Padaria Pao Bom');
    expect(['Transferências', 'Salário e renda']).not.toContain(t.category);
  });
  it('Pix para outra pessoa conta como gasto', () => {
    expect(pix(-150, { documentNumber: { type: 'CPF', value: '999.888.777-66' }, name: 'Joao Silva' }).category).toBe('Outros gastos');
  });
  it('Pix entre contas suas não é gasto', () => {
    expect(pix(-5000, { documentNumber: { type: 'CPF', value: '11122233344' }, name: 'Andre' }).category).toBe('Transferências');
  });
  it('Pix para a corretora não é gasto', () => {
    expect(pix(-10000, { documentNumber: { type: 'CNPJ', value: '02.332.886/0001-04' }, name: 'XP Investimentos CCTVM' }).category).toBe('Transferências');
  });
  it('Pix recebido de pessoa física é atendimento (ganho); de empresa é transferência', () => {
    expect(pix(200, { documentNumber: { type: 'CPF', value: '999.888.777-66' }, name: 'Joao Silva' }).category).toBe('Atendimentos');
    expect(pix(200, { documentNumber: { type: 'CNPJ', value: '12.345.678/0001-90' }, name: 'Empresa X LTDA' }).category).toBe('Transferências');
  });
});

describe('aprender categoria', () => {
  it('corrigir um Pix vale para os outros com a mesma descrição, inclusive os próximos', () => {
    const db = openDb(':memory:');
    const tx = (id: string, date: string) => ({ id, accountId: 'nu', date, description: 'Pix para Mari Souza', amount: -200, category: 'Outros gastos' as const, source: 'pluggy' as const });
    db.upsertTransaction(tx('a', '2026-10-01'));
    db.upsertTransaction(tx('b', '2026-11-01'));
    expect(db.learnCategory('a', 'Contas da casa')).toBe(2);
    db.upsertTransaction(tx('b', '2026-11-01'));
    db.upsertTransaction(tx('c', '2026-12-01'));
    expect(db.transactions().map((t) => t.category)).toEqual(['Contas da casa', 'Contas da casa', 'Contas da casa']);
  });
});

describe('Pix devolvido', () => {
  it('Pix errado e a devolução se anulam; o Pix certo continua gasto', () => {
    const db = openDb(':memory:');
    const base = { accountId: 'nu', source: 'pluggy' as const };
    db.upsertTransaction({ ...base, id: 'a', date: '2026-05-07', description: 'Pix para Orci', amount: -7770, category: 'Outros gastos' });
    db.upsertTransaction({ ...base, id: 'b', date: '2026-05-07', description: 'Crédito em conta', amount: 7770, category: 'Transferências' });
    db.upsertTransaction({ ...base, id: 'c', date: '2026-05-07', description: 'Pix para Orci', amount: -70, category: 'Outros gastos' });
    expect(db.pairReversals()).toBe(1);
    const cat = Object.fromEntries(db.transactions().map((t) => [t.id, t.category]));
    expect(cat).toEqual({ a: 'Transferências', b: 'Transferências', c: 'Outros gastos' });
  });
});

describe('estorno que chega como débito', () => {
  it('EST ANUIDADE no cartão vira crédito e abate a anuidade', () => {
    const t = mapTransaction({ id: 'e', accountId: 'xp', date: new Date('2026-11-25T12:00:00Z'), description: 'EST ANUIDADE CARTAO', amount: 350, type: 'DEBIT' } as never, true);
    expect(t.amount).toBe(350);
    expect(t.category).toBe('Tarifas e juros');
  });
});

describe('gasto fixo (financiamento)', () => {
  it('vira um lançamento por mês e entra nos gastos', async () => {
    const { db, app } = setup();
    const r = await request(app).put('/api/fixed-expenses').send([{ description: 'Financiamento imobiliário (Caixa)', amount: 2500, category: 'Moradia', day: 5, since: '2026-01' }]);
    expect(r.status).toBe(200);
    const fixed = db.transactions().filter((t) => t.id.startsWith('fixed:'));
    expect(fixed).toHaveLength(12);
    expect(fixed.every((t) => t.amount === -2500 && t.category === 'Moradia')).toBe(true);
    const d = await request(app).get('/api/dashboard');
    expect(d.body.fixedExpenses).toHaveLength(1);
    expect(d.body.spending.expenses).toBe(2500);
    await request(app).put('/api/fixed-expenses').send([]);
    expect(db.transactions().filter((t) => t.id.startsWith('fixed:'))).toHaveLength(0);
  });
});

describe('ficha dos fundos', () => {
  it('usa a rentabilidade estimada do fundo na projeção', async () => {
    const { assetProjection } = await import('../shared/history');
    const { fundProfile } = await import('../shared/funds');
    expect(fundProfile({ name: 'ARX Fuji FIC de FIF RF CP RL' })?.expectedRate).toBe(14.5);
    expect(fundProfile({ name: 'Recovery GPA/CBD II FIM CP RL – Subclasse A' })?.expectedRate).toBe(0);
    const inv = { id: 'x', name: 'Kapitalo K10 Advisory FIF em Cotas de FIM', institution: 'XP', assetClass: 'Multimercado', balance: 1000, status: 'active', twelveMonthRate: 12.09 } as never;
    const [p] = assetProjection([inv], { cdi: 14, ipca: 4.5 } as never, 1);
    expect(p.basis).toBe('estimada');
    expect(p.rate).toBe(13);
  });
});

describe('Pix devolvido: mesma pessoa', () => {
  const base = { accountId: 'nu', source: 'pluggy' as const };
  it('só pareia quando volta da mesma pessoa (ou sem nome)', () => {
    const db = openDb(':memory:');
    db.upsertTransaction({ ...base, id: 'k1', date: '2026-07-21', description: 'Transferência enviada pelo Pix|CARLOS SOUZA', amount: -270, category: 'Outros gastos' });
    db.upsertTransaction({ ...base, id: 'k2', date: '2026-07-21', description: 'Transferência Recebida|Carlos Souza', amount: 270, category: 'Transferências' });
    db.upsertTransaction({ ...base, id: 'v1', date: '2026-03-02', description: 'Pix para Verônica Lima', amount: -200, category: 'Outros gastos' });
    db.upsertTransaction({ ...base, id: 'v2', date: '2026-03-02', description: 'Pix de VERONICA LIMA', amount: 200, category: 'Transferências' });
    db.upsertTransaction({ ...base, id: 'j1', date: '2026-04-02', description: 'Pix para Joyce', amount: -200, category: 'Outros gastos' });
    db.upsertTransaction({ ...base, id: 'j2', date: '2026-04-02', description: 'Pix de Carla', amount: 200, category: 'Transferências' });
    expect(db.pairReversals()).toBe(2);
    const cat = Object.fromEntries(db.transactions().map((t) => [t.id, t.category]));
    expect(cat.k1).toBe('Transferências');
    expect(cat.v1).toBe('Transferências');
    expect(cat.j1).toBe('Outros gastos');
  });
  it('recebeu e devolveu o mesmo valor à mesma pessoa em poucos dias', () => {
    const db = openDb(':memory:');
    db.upsertTransaction({ ...base, id: 'm1', date: '2026-01-12', description: 'Pix de Marilza Souza', amount: 356.4, category: 'Transferências' });
    db.upsertTransaction({ ...base, id: 'm2', date: '2026-01-20', description: 'Pix para MARILZA SOUZA', amount: -356.4, category: 'Outros gastos' });
    db.upsertTransaction({ ...base, id: 'r1', date: '2026-07-16', description: 'Pix de Claudia', amount: 300, category: 'Transferências' });
    db.upsertTransaction({ ...base, id: 'r2', date: '2026-07-16', description: 'Pix para Claudia', amount: -100, category: 'Outros gastos' });
    expect(db.pairReversals()).toBe(1);
    const cat = Object.fromEntries(db.transactions().map((t) => [t.id, t.category]));
    expect(cat.m2).toBe('Transferências');
    expect(cat.r2).toBe('Outros gastos');
  });
  it('crédito de confiança revertido não mexe nos gastos', () => {
    const db = openDb(':memory:');
    db.upsertTransaction({ ...base, id: 'c1', date: '2026-06-22', description: 'Crédito de confiança de Adaptaorg', amount: 1188, category: 'Assinaturas' });
    db.upsertTransaction({ ...base, id: 'c2', date: '2026-07-05', description: 'Reversão do Crédito de confiança', amount: -1188, category: 'Assinaturas' });
    expect(db.pairReversals()).toBe(1);
    expect(db.transactions().every((t) => t.category === 'Transferências')).toBe(true);
  });
});

describe('ignorar lançamento', () => {
  it('ignorar uma parcela ignora todas, inclusive as futuras, e sai dos gastos', () => {
    const db = openDb(':memory:');
    const p = (id: string, n: number, date: string) => ({ id, accountId: 'nu', date, description: `Adaptaorg ${n}/12`, amount: -99, category: 'Educação' as const, source: 'pluggy' as const });
    db.upsertTransaction(p('a', 3, '2026-08-11'));
    db.upsertTransaction(p('b', 7, '2026-12-11'));
    expect(db.learnCategory('a', 'Ignorado')).toBe(2);
    db.upsertTransaction(p('c', 8, '2027-01-11'));
    expect(db.transactions().every((t) => t.category === 'Ignorado')).toBe(true);
  });
});

describe('Transferência Recebida|NOME (sem dados do Pix)', () => {
  const tx = (description: string, amount: number) => mapTransaction({
    id: 't', accountId: 'a', date: new Date('2026-05-10T12:00:00Z'), description, amount: Math.abs(amount), type: amount < 0 ? 'DEBIT' : 'CREDIT',
  } as never, false, null, 'ANDRE DA SILVA SOUZA');
  it('de outra pessoa é atendimento; do próprio titular é transferência', () => {
    expect(tx('Transferência Recebida|Luiz Rocha', 250).category).toBe('Atendimentos');
    expect(tx('Transferência Recebida|ANDRE DA SILVA SOUZA', 3000).category).toBe('Transferências');
    expect(tx('Transferência enviada pelo Pix|ANDRE SOUZA', -3000).category).toBe('Transferências');
    expect(tx('Transferência enviada pelo Pix|Padaria Pao Bom', -40).category).not.toBe('Transferências');
  });
});

describe('compra em dólar', () => {
  it('usa o valor em reais (amountInAccountCurrency), não o valor em dólar', () => {
    const t = mapTransaction({ id: 'u', accountId: 'nu', date: new Date('2026-09-10T12:00:00Z'), description: '1Password', amount: 71.88, amountInAccountCurrency: 402.5, currencyCode: 'USD', type: 'DEBIT' } as never, true);
    expect(t.amount).toBe(-402.5);
    const b = mapTransaction({ id: 'b', accountId: 'nu', date: new Date('2026-09-10T12:00:00Z'), description: 'Padaria', amount: 20, amountInAccountCurrency: null, currencyCode: 'BRL', type: 'DEBIT' } as never, true);
    expect(b.amount).toBe(-20);
  });
});

describe('regra aprendida sobrevive à mudança de formato', () => {
  it('"Transferência enviada pelo Pix|LUIZA X" e "Pix para LUIZA X" são a mesma regra', () => {
    const db = openDb(':memory:');
    db.upsertTransaction({ id: 'a', accountId: 'nu', date: '2026-02-01', description: 'Transferência enviada pelo Pix|LUIZA X', amount: -50, category: 'Outros gastos', source: 'pluggy' });
    db.learnCategory('a', 'Consultório');
    db.upsertTransaction({ id: 'b', accountId: 'nu', date: '2026-03-01', description: 'Pix para LUIZA X', amount: -50, category: 'Outros gastos', source: 'pluggy' });
    expect(db.transactions().find((t) => t.id === 'b')?.category).toBe('Consultório');
  });
});

describe('metas e inflação', () => {
  it('salva as metas limpas e devolve no painel', async () => {
    const { app } = setup();
    const res = await request(app).put('/api/goals').send([
      { name: 'Dois milhões', kind: 'patrimonio', target: 2_000_000, startValue: 1_500_000, deadline: '2030-12' },
      { name: 'Quebrada', kind: 'nada', target: 1, startValue: 0 },
    ]);
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    const dash = await request(app).get('/api/dashboard');
    expect(dash.body.goals[0]).toMatchObject({ name: 'Dois milhões', kind: 'patrimonio', target: 2_000_000, deadline: '2030-12', startDate: '2026-12-12' });
  });

  it('baixa o IPCA mensal do Banco Central e monta o índice (projeção onde falta)', async () => {
    const { app, db } = setup();
    let calls = 0;
    const fetcher = (async (url: string) => {
      calls++;
      expect(url).toContain('bcdata.sgs.433');
      return { ok: true, json: async () => [{ data: '01/10/2026', valor: '0.50' }, { data: '01/11/2026', valor: '0.40' }] };
    }) as never;
    await refreshIpca(db, fetcher, '2026-12-12');
    await refreshIpca(db, fetcher, '2026-12-12');
    // 2016–2019 uma vez e 2020 até hoje (a API aceita no máximo 10 anos por consulta); no mesmo dia não busca de novo.
    expect(calls).toBe(2);
    expect(db.getSetting('ipcaMonthly', {})).toEqual({ '2026-10': 0.5, '2026-11': 0.4 });
    db.setSetting('cdiDaily', { '2026-10-01': 0.05 });
    const dash = (await request(app).get('/api/dashboard')).body;
    expect(dash.ipcaOfficialThrough).toBe('2026-11');
    expect(dash.ipcaIndex[0]).toEqual(['2026-09-30', 1]);
    expect(dash.ipcaIndex[2][1]).toBeCloseTo(1.005 * 1.004, 6);
    expect(dash.ipcaIndex).toHaveLength(4);
  });
});

describe('compra do fundo pelas movimentações', () => {
  it('soma compras menos vendas e pega a primeira data', () => {
    const p = purchaseFrom([
      { type: 'BUY', movementType: 'CREDIT', date: new Date('2026-01-01'), amount: 1000, netAmount: 1000, quantity: 1000 },
      { type: 'BUY', movementType: 'CREDIT', date: new Date('2026-01-11'), amount: 1000, netAmount: 1000, quantity: 1000 },
      { type: 'SELL', movementType: 'DEBIT', date: new Date('2026-08-01'), amount: 1500, netAmount: 1500, quantity: 1200 },
    ] as never, 800);
    // 800 cotas × preço médio de 1,00 = 800; data média entre as duas compras.
    expect(p).toEqual({ date: '2026-01-06', amount: 800, multi: true });
    expect(purchaseFrom([{ type: 'BUY', movementType: 'CREDIT', date: new Date('2026-02-24'), amount: 30000, netAmount: 30000 }] as never)).toEqual({ date: '2026-02-24', amount: 30000 });
    expect(purchaseFrom([{ type: 'BUY', date: new Date('2026-01-01'), amount: 10 }, { type: 'SELL', date: new Date('2026-02-01'), amount: 5 }] as never, 3)).toBeNull();
  });
});

describe('compra informada à mão', () => {
  it('completa data e valor de compra e sobrevive à sincronização', async () => {
    const { app } = setup();
    const created = (await request(app).post('/api/investments').send({ name: 'Inco Ideale', institution: 'Inco', assetClass: 'Renda fixa', balance: 4413 })).body;
    await request(app).post(`/api/investments/${encodeURIComponent(created.id)}/purchase`).send({ date: '2025-03-10' }).expect(400);
    await request(app).post('/api/investments/nao-existe/purchase').send({ date: '2025-03-10', amount: 4000 }).expect(404);
    await request(app).post(`/api/investments/${encodeURIComponent(created.id)}/purchase`).send({ date: '2025-03-10', usd: 700, fx: 5.8 }).expect(200);
    const dash = (await request(app).get('/api/dashboard')).body;
    const i = dash.investments.find((x: { id: string }) => x.id === created.id);
    expect(i.purchaseDate).toBe('2025-03-10');
    expect(i.amountOriginal).toBeCloseTo(4060);
  });
});

describe('veículo pela FIPE', () => {
  it('cadastra o carro, busca o preço e guarda como bem', async () => {
    const db = openDb(':memory:');
    let calls = 0;
    const fetcher = (async (url: string) => {
      calls++;
      expect(url).toContain('/cars/024197-0/years/2023-5');
      return { ok: true, json: async () => ({ price: 'R$ 80.251,00', referenceMonth: 'dezembro de 2026', model: '208 Griffe' }) };
    }) as never;
    const app = createApp({ db, status: { pluggy: null, quotes: null, error: null }, runSync: async () => 'ok', today: () => '2026-12-13', fetcher });
    await request(app).post('/api/vehicles').send({ fipeCode: 'abc', yearId: '2023-5' }).expect(400);
    const r = await request(app).post('/api/vehicles').send({ name: 'Peugeot 208 Griffe', fipeCode: '024197-0', yearId: '2023-5' }).expect(201);
    expect(r.body.vehicle.price).toBe(80251);
    const acc = db.accounts().find((a) => a.id === r.body.id)!;
    expect(acc.kind).toBe('bem');
    expect(acc.balance).toBe(80251);
    const { refreshVehicles } = await import('./fipe');
    await refreshVehicles(db, fetcher, '2026-12-20');
    expect(calls).toBe(1); // mesmo mês: não consulta de novo
  });
});
