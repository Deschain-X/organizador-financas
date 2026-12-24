import express, { type NextFunction, type Request, type Response } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { allocation, categoryReport, monthTotals, netWorth, suggestions, addMonths, splitContribution } from '../shared/analysis';
import { assetClassFromTicker, categorize } from '../shared/categorize';
import { brandLogo } from './logos';
import { buildIpcaIndex } from '../shared/benchmark';
import { sanitizeGoals } from '../shared/goals';
import { refreshVehicles, type Vehicle } from './fipe';
import { refreshRadar } from './radar';
import { creditOverview, recordCreditRun } from './credit';
import { EMPTY_CREDIT_MARKET } from '../shared/credit-market';
import { EMPTY_RADAR, type Radar } from '../shared/radar';
import { buildModel } from '../shared/model';
import { reserveFunds } from '../shared/liquidity';
import { monthlyReturns } from '../shared/returns';
import { taxCsv, taxReport } from '../shared/tax-report';
import { listBackups, manualBackup, restoreBackup } from './backup';
import type { Fetcher } from './quotes';
import { cardSummaries, monthEnd, netWorthByDay, netWorthByMonth, portfolioEarnings } from '../shared/history';
import { ASSET_CLASSES, CATEGORIES, type Category, type Dashboard, type FixedExpense, type Goal, type Investment, type Liability, type Account } from '../shared/types';
import type { DB } from './db';
import { parseStatement } from './importers';
import { allItemIds, type PluggyLike } from './pluggy';
import { FX_CODE, fetchQuote } from './quotes';

export interface SyncStatus {
  pluggy: string | null;
  quotes: string | null;
  error: string | null;
}

export interface AppDeps {
  db: DB;
  status: SyncStatus;
  runSync: () => Promise<unknown>;
  pluggy?: PluggyLike | null;
  password?: string;
  today?: () => string;
  /** Cotação (injetável nos testes). */
  quote?: (code: string, currency?: 'BRL' | 'USD') => Promise<number | null>;
  /** Acesso à internet para a FIPE (injetável nos testes). */
  fetcher?: Fetcher;
}

const todayBr = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });

export function recordSnapshot(db: DB, date = todayBr()) {
  const nw = netWorth(db.accounts(), db.investments(), db.liabilities());
  db.saveSnapshot({ date, assets: nw.assets, liabilities: nw.liabilities, netWorth: nw.netWorth });
  db.savePositions(date, db.investments().filter((i) => i.status !== 'withdrawn').map((i) => ({ id: i.id, balance: i.balance, gross: i.gross ?? null })));
}

/** Aplicações em carteira, completadas com a data e o valor de compra que o banco não informa. */
function portfolio(db: DB): Investment[] {
  const costs = db.getSetting<Record<string, { date?: string; amount?: number; multi?: boolean }>>('investmentPurchases3', {});
  // Data e valor de compra informados à mão (exterior, Inco...): completam o que o banco não manda e sobrevivem à sincronização.
  const manualBuys = db.getSetting<Record<string, { date: string; amount: number }>>('purchaseOverrides', {});
  return db.investments().map((i) => {
    const m = manualBuys[i.id];
    if (m && (!i.amountOriginal || !i.purchaseDate)) i = { ...i, amountOriginal: i.amountOriginal || m.amount, purchaseDate: i.purchaseDate ?? m.date };
    const c = costs[i.id];
    return c?.multi && !i.amountOriginal ? { ...i, costBasis: c.amount ?? null, costDate: c.date ?? null } : i;
  });
}

function buildTaxReport(db: DB, year: number, today: string) {
  const end = `${year}-12-31`;
  const on = db.positionsOn(end);
  return taxReport({
    year, today, accounts: db.accounts(), investments: portfolio(db), withdrawn: db.withdrawnInvestments(), liabilities: db.liabilities(),
    transactions: db.transactions(`${year}-01-01`), closes: db.getSetting('monthlyCloses', {}), recorded: today > end && Object.keys(on).length ? on : null,
  });
}

export function buildDashboard(db: DB, status: SyncStatus, today = todayBr()): Dashboard {
  const month = today.slice(0, 7);
  const accounts = db.accounts();
  const investments = portfolio(db);
  const liabilities = db.liabilities();
  const transactions = db.transactions(`${addMonths(month, -12)}-01`);
  const targets = db.targets();
  const budgets = db.budgets();
  const { income, expenses } = monthTotals(transactions, month);
  const historyInput = {
    today,
    accounts,
    investments,
    withdrawn: db.withdrawnInvestments(),
    liabilities,
    transactions,
    closes: db.getSetting<Record<string, Record<string, number>>>('monthlyCloses', {}),
  };
  // Valores na curva saem da mesma base única do navegador (shared/model.ts), para histórico e telas baterem.
  const curvedFromModel = (r: { cdi: number; ipca: number }) => {
    const m = buildModel({ investments, recentTransactions: transactions, rates: r }, 'curva', today);
    return investments.map((i) => (m.byId.has(i.id) ? { ...i, balance: m.byId.get(i.id)!.curve } : i));
  };
  const rates = db.rates();
  const goals = db.getSetting<Goal[]>('goals', []);
  const model = buildModel({ investments, recentTransactions: transactions, rates, firstSeen: db.firstSeen() }, 'mercado', today);
  const daily = db.getSetting<Record<string, number>>('cdiDaily', {});
  // CDI acumulado dia a dia (base 1 no primeiro dia), para comparar cada aplicação com o CDI do período.
  let idx = 1;
  const cdiIndex = Object.keys(daily).sort().map((d) => [d, (idx *= 1 + daily[d] / 100)] as [string, number]);
  const recorded: Record<string, Record<string, number>> = {};
  for (let k = 0; k <= 12; k++) {
    const d = monthEnd(addMonths(month, -k));
    const on = db.positionsOn(d);
    if (Object.keys(on).length) recorded[d] = on;
  }
  const monthly = Array.from({ length: 12 }, (_, i) => addMonths(month, i - 11)).map((m) => ({ month: m, ...monthTotals(transactions, m) }));

  return {
    month,
    netWorth: netWorth(accounts, investments, liabilities),
    history: db.snapshots(),
    netWorthMonthly: (() => {
      // Mês com saldo real gravado no último dia (ou hoje, no mês atual) usa o valor gravado, não a estimativa.
      const snaps = new Map(db.snapshots().map((x) => [x.date, x]));
      return netWorthByMonth(historyInput).map((r) => {
        const end = r.month === month ? today : monthEnd(r.month);
        const snap = snaps.get(end);
        return snap
          ? { ...r, assets: snap.assets, liabilities: snap.liabilities, netWorth: snap.netWorth, source: 'registrado' as const }
          : { ...r, source: 'estimado' as const };
      });
    })(),
    netWorthMonthlyCurve: (() => {
      const r = { cdi: db.referenceRate(), ipca: db.ipcaProjection() };
      return netWorthByMonth({ ...historyInput, investments: curvedFromModel(r) }).map((x) => ({ ...x, source: 'estimado' as const }));
    })(),
    portfolioEarnings: portfolioEarnings(investments, historyInput.withdrawn, today, { cdi: db.referenceRate(), ipca: db.ipcaProjection() }, historyInput.closes),
    // O mesmo rendimento com a renda fixa avaliada na curva (taxa contratada), para o alternador "A mercado | Na curva".
    portfolioEarningsCurve: (() => {
      const r = { cdi: db.referenceRate(), ipca: db.ipcaProjection() };
      return portfolioEarnings(curvedFromModel(r), historyInput.withdrawn, today, r, historyInput.closes);
    })(),
    netWorthDaily: netWorthByDay(historyInput),
    cards: cardSummaries(accounts, db.cardBills(), transactions, today),
    rates,
    spending: {
      income,
      expenses,
      savingsRate: income > 0 ? (income - expenses) / income : null,
      byCategory: categoryReport(transactions, month, budgets),
      monthly,
    },
    allocation: allocation(investments, targets),
    suggestions: suggestions({ today, accounts, investments, liabilities, transactions, targets, budgets, referenceRate: rates.cdi, reserve: reserveFunds(model.positions, accounts, goals, today) }),
    accounts,
    investments,
    liabilities,
    recentTransactions: transactions.slice(0, 3000),
    fixedExpenses: db.fixedExpenses(),
    cancelledSubs: db.getSetting<Record<string, string>>('cancelledSubs', {}),
    firstSeen: db.firstSeen(),
    creditMarket: db.getSetting('creditMarket', EMPTY_CREDIT_MARKET),
    cdiIndex,
    ...(() => {
      // IPCA acumulado desde o primeiro dia do histórico do CDI (ou 3 anos), para a comparação da carteira com a inflação.
      const first = Object.keys(db.getSetting<Record<string, number>>('cdiDaily', {})).sort()[0];
      const from = first ? first.slice(0, 7) : addMonths(month, -36);
      const { index, officialThrough } = buildIpcaIndex(db.getSetting<Record<string, number>>('ipcaMonthly', {}), from, month, db.ipcaProjection());
      return { ipcaIndex: index, ipcaOfficialThrough: officialThrough };
    })(),
    goals,
    dismissed: db.getSetting('dismissed', {}),
    monthlyReturns: monthlyReturns({ today, investments, withdrawn: historyInput.withdrawn, transactions, closes: historyInput.closes, cdiIndex, recorded }),
    lastSync: status,
  };
}

const num = (v: unknown) => (v === '' || v === null || v === undefined ? null : Number(v));

export function createApp({ db, status, runSync, password, today, pluggy, fetcher, quote = (c, cur) => fetchQuote(c, fetch, cur === 'USD' ? '' : undefined, cur) }: AppDeps) {
  const app = express();
  app.use(express.json({ limit: '5mb' }));
  app.use(express.text({ limit: '5mb', type: ['text/*', 'application/x-ofx'] }));

  // Senha simples (HTTP Basic). Obrigatória se o app ficar acessível pela internet.
  if (password) {
    app.use((req: Request, res: Response, next: NextFunction) => {
      const [, b64] = (req.headers.authorization ?? '').split(' ');
      const pass = Buffer.from(b64 ?? '', 'base64').toString().split(':').slice(1).join(':');
      const ok = pass.length === password.length && crypto.timingSafeEqual(Buffer.from(pass), Buffer.from(password));
      if (ok) return next();
      res.set('WWW-Authenticate', 'Basic realm="Organizador de financas"').status(401).send('Senha necessária');
    });
  }

  const api = express.Router();
  // Toda importação que muda a carteira (arquivo, lançamento manual, exterior, sincronização) roda o score de novo.
  api.use((req, res, next) => {
    if (req.method === 'POST' && /^\/(import|investments|foreign-positions|sync|pluggy\/items)\b/.test(req.path)) {
      res.on('finish', () => {
        if (res.statusCode >= 400) return;
        try { recordCreditRun(db, today?.() ?? todayBr(), 'carteira'); } catch (e) { console.warn('[score]', (e as Error).message); }
      });
    }
    next();
  });
  api.get('/dashboard', (_req, res) => {
    db.materializeFixed(today?.() ?? todayBr());
    res.json(buildDashboard(db, status, today?.()));
  });
  api.get('/meta', (_req, res) => res.json({ categories: CATEGORIES, assetClasses: ASSET_CLASSES }));

  api.post('/sync', async (_req, res) => {
    try {
      res.json({ ok: true, result: await runSync() });
    } catch (e) {
      res.status(502).json({ ok: false, error: (e as Error).message });
    }
  });

  // Conexão com os bancos (Pluggy)
  api.get('/pluggy', async (_req, res) => {
    const ids = allItemIds(db);
    const items = await Promise.all(
      ids.map(async (id) => {
        if (!pluggy) return { id, name: null, status: null };
        try {
          const it = (await pluggy.fetchItem(id)) as { connector: { name: string }; status?: string };
          return { id, name: it.connector.name, status: it.status ?? null };
        } catch (e) {
          return { id, name: null, status: `erro: ${(e as Error).message}` };
        }
      }),
    );
    res.json({ configured: Boolean(pluggy), items });
  });
  api.post('/pluggy/connect-token', async (_req, res) => {
    if (!pluggy?.createConnectToken) return void res.status(400).json({ error: 'Preencha PLUGGY_CLIENT_ID e PLUGGY_CLIENT_SECRET no .env e reinicie o app.' });
    try {
      res.json(await pluggy.createConnectToken());
    } catch (e) {
      res.status(502).json({ error: `Pluggy recusou as chaves: ${(e as Error).message}` });
    }
  });
  api.post('/pluggy/items', async (req, res) => {
    const id = String(req.body?.itemId ?? '').trim();
    if (!/^[0-9a-f-]{20,}$/i.test(id)) return void res.status(400).json({ error: 'Item ID inválido.' });
    const saved = db.getSetting<string[]>('pluggyItems', []);
    if (!saved.includes(id)) db.setSetting('pluggyItems', [...saved, id]);
    res.status(201).json({ ok: true });
    void runSync().catch(() => {});
  });
  api.delete('/pluggy/items/:id', (req, res) => {
    db.setSetting('pluggyItems', db.getSetting<string[]>('pluggyItems', []).filter((i) => i !== req.params.id));
    res.json({ ok: true });
  });

  // Configurações: metas de alocação, orçamentos e taxa de referência
  api.get('/settings', (_req, res) =>
    res.json({ targets: db.targets(), budgets: db.budgets(), referenceRate: db.referenceRate(), ipcaProjection: db.ipcaProjection(), ratesAuto: db.rates().source.auto, ratesSource: db.rates().source }),
  );
  api.put('/subscriptions/cancelled', (req, res) => {
    const key = String(req.body?.key ?? '').slice(0, 80);
    if (!key) return void res.status(400).json({ error: 'Assinatura não informada.' });
    const map = { ...db.getSetting<Record<string, string>>('cancelledSubs', {}) };
    if (req.body?.cancelled) map[key] = today?.() ?? todayBr();
    else delete map[key];
    db.setSetting('cancelledSubs', map);
    res.json(map);
  });
  // Avisos e sugestões: "Feito" some por 60 dias, "Adiar" por 7; sem status, volta a aparecer.
  api.put('/dismissed', (req, res) => {
    const key = String(req.body?.key ?? '').slice(0, 200);
    const mark = req.body?.status;
    if (!key || (mark !== null && mark !== 'feito' && mark !== 'adiado')) return void res.status(400).json({ error: 'Aviso não informado.' });
    const now = today?.() ?? todayBr();
    const map = Object.fromEntries(Object.entries(db.getSetting<Dashboard['dismissed']>('dismissed', {})).filter(([k, v]) => k !== key && v.until > now));
    const until = new Date(Date.parse(now) + (mark === 'feito' ? 60 : 7) * 86_400_000).toISOString().slice(0, 10);
    if (mark) map[key] = { status: mark, until };
    db.setSetting('dismissed', map);
    res.json(map);
  });
  api.post('/undo', (req, res) => {
    if (!db.undoRemove(String(req.body?.token ?? ''))) return void res.status(404).json({ error: 'Não dá mais para desfazer esta exclusão.' });
    recordSnapshot(db);
    res.json({ ok: true });
  });

  // Cópias de segurança
  api.get('/backups', (_req, res) => res.json(listBackups(db)));
  api.post('/backups', async (_req, res) => {
    try {
      res.status(201).json({ name: await manualBackup(db) });
    } catch (e) {
      res.status(400).json({ error: (e as Error).message });
    }
  });
  api.post('/backups/restore', async (req, res) => {
    try {
      res.json(await restoreBackup(db, String(req.body?.name ?? '')));
    } catch (e) {
      res.status(400).json({ error: (e as Error).message });
    }
  });

  // Pasta do imposto de renda
  api.get(/^\/tax\/(\d{4})(\.csv)?$/, (req, res) => {
    const [year, csv] = [Number(req.params[0]), req.params[1]];
    const now = today?.() ?? todayBr();
    if (year < 2000 || year > Number(now.slice(0, 4))) return void res.status(400).json({ error: 'Ano inválido.' });
    const report = buildTaxReport(db, year, now);
    if (!csv) return void res.json(report);
    res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="imposto-de-renda-${year}.csv"` }).send(taxCsv(report));
  });

  api.put('/goals', (req, res) => {
    const goals = sanitizeGoals(req.body, today?.() ?? todayBr());
    db.setSetting('goals', goals);
    res.json(goals);
  });
  api.put('/fixed-expenses', (req, res) => {
    const list = Array.isArray(req.body) ? req.body : [];
    const clean = list
      .filter((f: Partial<FixedExpense>) => f && f.description && Number(f.amount) > 0 && CATEGORIES.includes(f.category as Category))
      .map((f: FixedExpense, i: number) => ({
        id: String(f.id || `f${Date.now()}${i}`).replace(/[^\w-]/g, ''),
        description: String(f.description).slice(0, 80),
        amount: Math.abs(Number(f.amount)),
        category: f.category,
        day: Math.min(28, Math.max(1, Number(f.day) || 5)),
        since: /^\d{4}-\d{2}$/.test(f.since) ? f.since : (today?.() ?? todayBr()).slice(0, 7),
      }));
    db.saveFixedExpenses(clean, today?.() ?? todayBr());
    res.json(clean);
  });
  api.put('/settings', (req, res) => {
    const { targets, budgets, referenceRate, ipcaProjection, ratesAuto } = req.body ?? {};
    for (const v of [referenceRate, ipcaProjection]) if (v !== undefined && !(Number(v) >= 0 && Number(v) < 100)) return void res.status(400).json({ error: 'Informe a taxa em % ao ano, entre 0 e 100.' });
    if (targets) {
      const sum = Object.values(targets as Record<string, number>).reduce((s, v) => s + Number(v || 0), 0);
      if (sum > 0 && Math.abs(sum - 100) > 0.5) return void res.status(400).json({ error: `As metas somam ${sum}%, precisam somar 100%.` });
      db.setSetting('targets', targets);
    }
    if (budgets) db.setSetting('budgets', budgets);
    if (ipcaProjection !== undefined) db.setSetting('ipcaProjection', Number(ipcaProjection));
    if (referenceRate !== undefined) db.setSetting('referenceRate', Number(referenceRate));
    // Digitar uma taxa passa para o modo manual; o botão de Ajustes volta ao automático.
    if (typeof ratesAuto === 'boolean') db.setSetting('ratesAuto', ratesAuto);
    else if (referenceRate !== undefined || ipcaProjection !== undefined) db.setSetting('ratesAuto', false);
    res.json({ ok: true });
  });

  api.post('/contribution', (req, res) => {
    const amount = Number(req.body?.amount);
    if (!(amount > 0)) return void res.status(400).json({ error: 'Informe um valor positivo.' });
    res.json(splitContribution(allocation(db.investments(), db.targets()), amount));
  });

  // Lançamentos manuais
  api.post('/transactions', (req, res) => {
    const b = req.body ?? {};
    if (!b.date || !b.description || !Number.isFinite(Number(b.amount))) return void res.status(400).json({ error: 'Data, descrição e valor são obrigatórios.' });
    const amount = Number(b.amount);
    const chosen = CATEGORIES.includes(b.category) ? b.category : null;
    const id = `manual:${crypto.randomUUID()}`;
    const category = chosen ?? categorize(b.description, amount);
    db.upsertTransaction({ id, accountId: b.accountId ?? 'manual', date: b.date, description: b.description, amount, category, source: 'manual' });
    if (chosen) db.setCategory(id, chosen);
    res.status(201).json({ id });
  });
  api.patch('/transactions/:id', (req, res) => {
    if (!CATEGORIES.includes(req.body?.category)) return void res.status(400).json({ error: 'Categoria inválida.' });
    if (req.body.onlyThis) db.setCategory(req.params.id, req.body.category);
    const changed = req.body.onlyThis ? 1 : db.learnCategory(req.params.id, req.body.category);
    res.json({ ok: true, changed });
  });
  api.delete('/transactions/:id', (req, res) => {
    const undo = db.remove('transactions', req.params.id);
    res.json({ ok: true, undo });
  });

  api.post('/import', (req, res) => {
    const accountId = String(req.query.account ?? 'import');
    const content = typeof req.body === 'string' ? req.body : String(req.body?.content ?? '');
    const txs = parseStatement(content, accountId);
    for (const t of txs) db.upsertTransaction(t);
    res.json({ imported: txs.length });
  });

  api.post('/accounts', (req, res) => {
    const b = req.body ?? {};
    const a: Account = {
      id: b.id ?? `manual:${crypto.randomUUID()}`,
      source: 'manual',
      institution: b.institution ?? '',
      name: b.name ?? 'Conta',
      kind: ['conta', 'poupanca', 'cartao', 'bem'].includes(b.kind) ? b.kind : 'conta',
      balance: Number(b.balance ?? 0),
      updatedAt: new Date().toISOString(),
      creditLimit: num(b.creditLimit),
      availableLimit: num(b.availableLimit),
      dueDate: b.dueDate || null,
      minimumPayment: num(b.minimumPayment),
    };
    db.upsertAccount(a);
    recordSnapshot(db);
    res.status(201).json(a);
  });
  // Veículo pela Tabela FIPE: cria o bem e passa a atualizar o valor todo mês.
  api.post('/vehicles', async (req, res) => {
    const b = req.body ?? {};
    const fipeCode = String(b.fipeCode ?? '').trim();
    const yearId = String(b.yearId ?? '').trim();
    if (!/^\d{6}-\d$/.test(fipeCode) || !/^\d{4}-\d$/.test(yearId)) return void res.status(400).json({ error: 'Informe o código FIPE (ex.: 024197-0) e o ano-combustível como a FIPE lista (ex.: 2023-5 para flex).' });
    const id = `manual:veiculo:${fipeCode}:${yearId}`;
    const prev = db.accounts().find((a) => a.id === id);
    db.upsertAccount({ id, source: 'manual', institution: 'Veículo', name: String(b.name || prev?.name || 'Carro'), kind: 'bem', balance: prev?.balance ?? Number(b.balance ?? 0), updatedAt: new Date().toISOString() });
    const list = db.getSetting<Vehicle[]>('vehicles', []).filter((v) => v.accountId !== id);
    list.push({ accountId: id, fipeCode, yearId });
    db.setSetting('vehicles', list);
    try {
      await refreshVehicles(db, fetcher ?? fetch, today?.() ?? todayBr(), true);
    } catch (e) {
      return void res.status(201).json({ id, warning: `Cadastrado, mas a FIPE não respondeu agora (${(e as Error).message}).` });
    }
    recordSnapshot(db);
    res.status(201).json({ id, vehicle: db.getSetting<Vehicle[]>('vehicles', []).find((v) => v.accountId === id) });
  });
  // Radar de produtos: taxas do dia (Tesouro, debêntures ANBIMA, prateleira bancária da XP e dos bancos no Open Finance).
  const radarPayload = (radar: Radar) => {
    // Códigos de debênture que já estão na carteira (pelo nome, código ou ref do banco).
    const text = db.investments().map((i) => `${i.name} ${i.code ?? ''} ${i.ref ?? ''}`.toUpperCase()).join(' ');
    const owned = radar.items.filter((i) => i.code && new RegExp(`\\b${i.code}\\b`).test(text)).map((i) => i.id);
    return { ...radar, owned, cdi: db.referenceRate(), ipca: db.ipcaProjection() };
  };
  api.get('/credit', (_req, res) => {
    res.json(creditOverview(db, today?.() ?? todayBr()));
  });
  api.post('/credit/run', (_req, res) => {
    const t = today?.() ?? todayBr();
    recordCreditRun(db, t, 'manual');
    res.json(creditOverview(db, t));
  });
  api.get('/radar', (_req, res) => {
    res.json(radarPayload(db.getSetting<Radar>('radar', EMPTY_RADAR)));
  });
  api.post('/radar/refresh', async (_req, res) => {
    try {
      res.json(radarPayload(await refreshRadar(db, fetcher ?? fetch, today?.() ?? todayBr(), true)));
    } catch (e) {
      res.status(502).json({ error: (e as Error).message });
    }
  });
  api.delete('/accounts/:id', (req, res) => {
    const undo = db.remove('accounts', req.params.id);
    recordSnapshot(db);
    res.json({ ok: true, undo });
  });

  api.post('/investments', (req, res) => {
    const b = req.body ?? {};
    const code = b.code ? String(b.code).toUpperCase().trim() : null;
    const quantity = num(b.quantity);
    const price = num(b.price);
    const balance = num(b.balance) ?? (quantity && price ? quantity * price : 0);
    const i: Investment = {
      id: b.id ?? `manual:${crypto.randomUUID()}`,
      source: 'manual',
      institution: b.institution ?? 'XP',
      name: b.name || code || 'Investimento',
      code,
      assetClass: ASSET_CLASSES.includes(b.assetClass) ? b.assetClass : code ? assetClassFromTicker(code) : 'Outros',
      quantity,
      price,
      balance,
      updatedAt: new Date().toISOString(),
      // Opcional: título fora do Open Finance (ex.: Tesouro que a conexão não trouxe).
      amountOriginal: num(b.amountOriginal),
      purchaseDate: b.purchaseDate ?? null,
      dueDate: b.dueDate ?? null,
      rateType: b.rateType ?? null,
      rate: num(b.rate),
      fixedRate: num(b.fixedRate),
    };
    db.upsertInvestment(i);
    recordSnapshot(db);
    res.status(201).json(i);
  });
  // Conta internacional (fora do Open Finance), em dólar:
  // - ticker (ação, ETF, REIT): quantidade de cotas, preço do Yahoo;
  // - bond ou fundo (nome, sem ticker): saldo de hoje e valor aplicado em US$, atualizados à mão;
  // - sem ticker e sem nome: caixa em US$.
  api.post('/foreign-positions', async (req, res) => {
    const b = req.body ?? {};
    const ticker = String(b.ticker ?? '').trim().toUpperCase();
    if (ticker && !/^[A-Z0-9][A-Z0-9.\-]{0,15}$/.test(ticker)) return void res.status(400).json({ error: 'Ticker inválido (ex.: VOO, AAPL, BRK-B ou o código Yahoo de um fundo, como 0P0000XXXX.F).' });
    const name = String(b.name ?? '').trim();
    const kind: 'ticker' | 'bond' | 'fund' | 'cash' = ticker ? 'ticker' : !name ? 'cash' : b.kind === 'bond' || b.dueDate ? 'bond' : 'fund';
    const slug = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
    const id = `manual:us:${kind === 'ticker' ? ticker.toLowerCase() : kind === 'cash' ? 'caixa' : `${kind}:${slug(name)}`}`;
    // Bond/fundo: quantidade = valor aplicado e preço = saldo / aplicado (preço médio 1), para o ganho em US$ sair do mesmo cálculo.
    const value = Number(kind === 'ticker' ? b.quantity : b.value ?? b.quantity);
    if (!(value >= 0)) return void res.status(400).json({ error: kind === 'ticker' ? 'Informe a quantidade de cotas.' : 'Informe o saldo em dólares.' });
    const invested = num(b.invested);
    const dueDate = kind === 'bond' ? (typeof b.dueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b.dueDate) ? b.dueDate : null) : null;
    if (kind === 'bond' && !dueDate) return void res.status(400).json({ error: 'Informe o vencimento do bond.' });
    const prev = db.investments().find((i) => i.id === id);
    const others = db.investments().filter((i) => i.currency === 'USD');
    let fx = prev?.fxRate ?? others.find((i) => i.fxRate)?.fxRate ?? null;
    let quantity = value;
    let price: number | null = 1;
    let avgPrice = num(b.avgPrice) ?? prev?.avgPrice ?? null;
    if (kind === 'ticker') price = prev?.price ?? null;
    else if ((kind === 'bond' || kind === 'fund') && invested && invested > 0) {
      quantity = invested;
      price = value / invested;
      avgPrice = 1;
    } else if (kind !== 'cash') avgPrice = null;
    try {
      fx = (await quote(FX_CODE)) ?? fx;
      if (kind === 'ticker') price = (await quote(ticker, 'USD')) ?? price;
    } catch {
      /* sem internet: mantém a última cotação */
    }
    if (kind === 'ticker' && price === null) return void res.status(400).json({ error: `Não achei a cotação de ${ticker}. Confira o ticker.` });
    const i: Investment = {
      id,
      source: 'manual',
      institution: b.institution || prev?.institution || 'XP Global',
      name: kind === 'ticker' ? name || prev?.name || ticker : kind === 'cash' ? 'Caixa (US$)' : name,
      code: ticker || null,
      assetClass: 'Exterior',
      quantity,
      price,
      balance: fx && price ? quantity * price * fx : 0,
      updatedAt: new Date().toISOString(),
      currency: 'USD',
      fxRate: fx,
      avgPrice,
      purchaseFx: num(b.purchaseFx) ?? prev?.purchaseFx ?? null,
      dueDate,
      fixedRate: kind === 'bond' ? num(b.rate) : null,
      rateType: null,
    };
    db.upsertInvestment(i);
    recordSnapshot(db);
    res.json(i);
  });
  // Data e valor de compra (em R$) de uma aplicação que o banco não informa. Em dólar: usd × câmbio do dia da compra.
  api.post('/investments/:id/purchase', (req, res) => {
    const b = req.body ?? {};
    const id = String(req.params.id);
    if (!db.investments().some((i) => i.id === id)) return void res.status(404).json({ error: 'Aplicação não encontrada.' });
    const date = typeof b.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b.date) ? b.date : null;
    const amount = num(b.amount) ?? (num(b.usd) && num(b.fx) ? num(b.usd)! * num(b.fx)! : null);
    if (!date || !amount || !(amount > 0)) return void res.status(400).json({ error: 'Informe a data (AAAA-MM-DD) e o valor aplicado em reais (ou usd e fx).' });
    const all = db.getSetting<Record<string, { date: string; amount: number }>>('purchaseOverrides', {});
    all[id] = { date, amount };
    db.setSetting('purchaseOverrides', all);
    res.json({ id, date, amount });
  });
  api.delete('/investments/:id', (req, res) => {
    const undo = db.remove('investments', req.params.id);
    recordSnapshot(db);
    res.json({ ok: true, undo });
  });

  api.post('/liabilities', (req, res) => {
    const b = req.body ?? {};
    const l: Liability = {
      id: b.id ?? `manual:${crypto.randomUUID()}`,
      source: 'manual',
      institution: b.institution ?? 'Caixa',
      name: b.name ?? 'Financiamento imobiliário',
      outstanding: Number(b.outstanding ?? 0),
      installment: num(b.installment),
      remainingInstallments: num(b.remainingInstallments),
      annualRate: num(b.annualRate),
    };
    db.upsertLiability(l);
    recordSnapshot(db);
    res.status(201).json(l);
  });
  api.delete('/liabilities/:id', (req, res) => {
    const undo = db.remove('liabilities', req.params.id);
    recordSnapshot(db);
    res.json({ ok: true, undo });
  });

  // Logo de uma marca do catálogo: buscado no site dela na primeira vez e guardado em data/logos.
  api.get('/logo/:id', async (req, res) => {
    const logo = await brandLogo(String(req.params.id)).catch(() => null);
    if (!logo) return void res.status(404).end();
    res.set({ 'Content-Type': logo.type, 'Cache-Control': 'public, max-age=604800', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'", 'X-Content-Type-Options': 'nosniff' });
    res.sendFile(logo.file);
  });

  app.use('/api', api);

  // Em produção, serve a interface já compilada.
  const dist = path.resolve('dist');
  if (fs.existsSync(path.join(dist, 'index.html'))) {
    app.use(express.static(dist));
    app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
  }
  return app;
}
