import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from './app';
import { openDb } from './db';
import { parseStatement } from './importers';
import { loanAnnualRate, mapTransaction, syncPluggy, type PluggyLike } from './pluggy';
import { fetchQuote, refreshQuotes } from './quotes';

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
