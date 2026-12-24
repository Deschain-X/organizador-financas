import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import type { FixedExpense, Account, Budgets, CardBill, Investment, Liability, Snapshot, Targets, Transaction } from '../shared/types';
import { normalize } from '../shared/categorize';

interface TrashItem { token: string; table: 'accounts' | 'transactions' | 'investments' | 'liabilities'; row: Record<string, unknown> }

export type DB = ReturnType<typeof openDb>;

export function openDb(file = process.env.DB_FILE ?? 'data/financas.db') {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.exec(`
    CREATE TABLE IF NOT EXISTS accounts (
      id TEXT PRIMARY KEY, source TEXT, institution TEXT, name TEXT, kind TEXT, balance REAL, updated_at TEXT);
    CREATE TABLE IF NOT EXISTS transactions (
      id TEXT PRIMARY KEY, account_id TEXT, date TEXT, description TEXT, amount REAL,
      category TEXT, category_locked INTEGER DEFAULT 0, source TEXT);
    CREATE INDEX IF NOT EXISTS tx_date ON transactions(date);
    CREATE TABLE IF NOT EXISTS investments (
      id TEXT PRIMARY KEY, source TEXT, institution TEXT, name TEXT, code TEXT, asset_class TEXT,
      quantity REAL, price REAL, balance REAL, updated_at TEXT);
    CREATE TABLE IF NOT EXISTS liabilities (
      id TEXT PRIMARY KEY, source TEXT, institution TEXT, name TEXT, outstanding REAL,
      installment REAL, remaining_installments INTEGER, annual_rate REAL);
    CREATE TABLE IF NOT EXISTS snapshots (
      date TEXT PRIMARY KEY, assets REAL, liabilities REAL, net_worth REAL);
    CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
    CREATE TABLE IF NOT EXISTS position_snapshots (
      date TEXT, id TEXT, balance REAL, gross REAL, PRIMARY KEY (date, id));
    CREATE TABLE IF NOT EXISTS card_bills (
      id TEXT PRIMARY KEY, account_id TEXT, due_date TEXT, total REAL, minimum REAL);
  `);

  // Colunas acrescentadas depois da primeira versão (bancos já existentes ganham as colunas sem perder dados).
  const addColumns = (table: string, cols: Record<string, string>) => {
    const have = new Set((db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name));
    for (const [name, type] of Object.entries(cols)) if (!have.has(name)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${type}`);
  };
  addColumns('accounts', { credit_limit: 'REAL', available_limit: 'REAL', due_date: 'TEXT', minimum_payment: 'REAL' });
  addColumns('investments', {
    amount_original: 'REAL', purchase_date: 'TEXT', due_date: 'TEXT', rate_type: 'TEXT', rate: 'REAL', fixed_rate: 'REAL',
    twelve_month_rate: 'REAL', status: "TEXT DEFAULT 'active'", withdrawn_date: 'TEXT', withdrawn_amount: 'REAL',
    currency: "TEXT DEFAULT 'BRL'", avg_price: 'REAL', fx_rate: 'REAL', purchase_fx: 'REAL', custody: 'TEXT', gross: 'REAL', ref: 'TEXT',
  });
  // A primeira versão da conta internacional era um saldo único com code USDBRL=X: vira a posição "Caixa (US$)".
  db.prepare(
    `UPDATE investments SET id = 'manual:us:caixa', code = NULL, currency = 'USD', fx_rate = price, price = 1, name = 'Caixa (US$)'
     WHERE id = 'manual:conta-internacional' AND NOT EXISTS (SELECT 1 FROM investments WHERE id = 'manual:us:caixa')`,
  ).run();

  const INV_COLS = `id, source, institution, name, code, asset_class AS assetClass, quantity, price, balance, updated_at AS updatedAt,
    amount_original AS amountOriginal, purchase_date AS purchaseDate, due_date AS dueDate, rate_type AS rateType, rate,
    fixed_rate AS fixedRate, twelve_month_rate AS twelveMonthRate, COALESCE(status, 'active') AS status,
    withdrawn_date AS withdrawnDate, withdrawn_amount AS withdrawnAmount, COALESCE(currency, 'BRL') AS currency,
    avg_price AS avgPrice, fx_rate AS fxRate, purchase_fx AS purchaseFx, custody, gross, ref`;
  const invDefaults = {
    amountOriginal: null, purchaseDate: null, dueDate: null, rateType: null, rate: null, fixedRate: null,
    twelveMonthRate: null, status: 'active', withdrawnDate: null, withdrawnAmount: null,
    currency: 'BRL', avgPrice: null, fxRate: null, purchaseFx: null, custody: null, gross: null, ref: null,
  };

  const ruleKey = (d: string) => normalize(d)
    .replace(/^transferencia enviada(?: pelo pix)?\s*\|\s*/, 'pix para ')
    .replace(/^transferencia recebida\s*\|\s*/, 'pix de ').replace(/\(parcela[^)]*\)/g, '').replace(/\b\d{1,2}\s*\/\s*\d{1,2}\b/g, '').replace(/\s+/g, ' ').trim();

  const getSetting = <T>(key: string, fallback: T): T => {
    const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string } | undefined;
    return row ? (JSON.parse(row.value) as T) : fallback;
  };
  const setSetting = (key: string, value: unknown) =>
    db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, JSON.stringify(value));

  // Uma vez: a categoria Carro (combustível, seguro, oficina, IPVA, estacionamento) saiu de Transporte.
  // Fica em Transporte só o que é Uber, táxi, 99 e metrô.
  if (!getSetting('migratedCarro', false)) {
    const transit = /uber|\b99\b|99app|99 pop|99\*|cabify|taxi|metro|trensurb|onibus|passagem/;
    const migrate = db.transaction(() => {
      const rows = db.prepare("SELECT id, description FROM transactions WHERE category = 'Transporte'").all() as { id: string; description: string }[];
      const upd = db.prepare("UPDATE transactions SET category = 'Carro' WHERE id = ?");
      for (const r of rows) if (!transit.test(normalize(r.description))) upd.run(r.id);
      const rules = getSetting<Record<string, string>>('categoryRules', {});
      for (const [k, v] of Object.entries(rules)) if (v === 'Transporte' && !transit.test(k)) rules[k] = 'Carro';
      setSetting('categoryRules', rules);
      const fixed = getSetting<FixedExpense[]>('fixedExpenses', []);
      setSetting('fixedExpenses', fixed.map((f) => (f.category === 'Transporte' && !transit.test(normalize(f.description)) ? { ...f, category: 'Carro' } : f)));
      setSetting('migratedCarro', true);
    });
    migrate();
  }

  /**
   * CDI e IPCA usados nas projeções. No automático (padrão): o último CDI do Banco Central e o IPCA que o mercado espera
   * para 12 meses (Focus). Sem número baixado, ou no manual, vale o que foi digitado em Ajustes.
   */
  const rates = () => {
    const auto = getSetting<boolean>('ratesAuto', true);
    const br = (iso: string) => iso.split('-').reverse().join('/');
    let cdi = getSetting<number>('referenceRate', 13.65);
    let ipca = getSetting<number>('ipcaProjection', 5.2);
    const source = { cdi: 'digitado em Ajustes', ipca: 'digitado em Ajustes', auto };
    if (auto) {
      const daily = getSetting<Record<string, number>>('cdiDaily', {});
      const last = Object.keys(daily).sort().pop();
      if (last && daily[last] > 0) {
        cdi = Math.round(((1 + daily[last] / 100) ** 252 - 1) * 10_000) / 100;
        source.cdi = `CDI de ${br(last)}, Banco Central`;
      }
      const focus = getSetting<{ value: number; date: string } | null>('ipcaFocus', null);
      if (focus) {
        ipca = Math.round(focus.value * 100) / 100;
        source.ipca = `expectativa do mercado para 12 meses, Focus de ${br(focus.date)}`;
      }
      // Ainda sem número baixado: diz que é o de reserva.
      if (source.cdi.startsWith('digitado')) source.cdi = 'valor guardado; o automático entra na próxima atualização';
      if (source.ipca.startsWith('digitado')) source.ipca = 'valor guardado; o automático entra na próxima atualização';
    }
    return { cdi, ipca, source };
  };

  return {
    raw: db,
    getSetting,
    setSetting,
    targets: () => getSetting<Targets>('targets', {}),
    budgets: () => getSetting<Budgets>('budgets', {}),
    referenceRate: () => rates().cdi,
    ipcaProjection: () => rates().ipca,
    rates,

    accounts: (): Account[] =>
      db
        .prepare(
          `SELECT id, source, institution, name, kind, balance, updated_at AS updatedAt, credit_limit AS creditLimit,
             available_limit AS availableLimit, due_date AS dueDate, minimum_payment AS minimumPayment
           FROM accounts ORDER BY institution, name`,
        )
        .all() as Account[],
    upsertAccount(a: Account) {
      db.prepare(
        `INSERT INTO accounts (id, source, institution, name, kind, balance, updated_at, credit_limit, available_limit, due_date, minimum_payment)
         VALUES (@id, @source, @institution, @name, @kind, @balance, @updatedAt, @creditLimit, @availableLimit, @dueDate, @minimumPayment)
         ON CONFLICT(id) DO UPDATE SET institution=excluded.institution, name=excluded.name, kind=excluded.kind,
           balance=excluded.balance, updated_at=excluded.updated_at, credit_limit=excluded.credit_limit,
           available_limit=excluded.available_limit, due_date=excluded.due_date, minimum_payment=excluded.minimum_payment`,
      ).run({ creditLimit: null, availableLimit: null, dueDate: null, minimumPayment: null, ...a });
    },

    cardBills: (): CardBill[] =>
      db.prepare('SELECT id, account_id AS accountId, due_date AS dueDate, total, minimum FROM card_bills ORDER BY due_date DESC').all() as CardBill[],
    upsertCardBill(b: CardBill) {
      db.prepare(
        `INSERT INTO card_bills VALUES (@id, @accountId, @dueDate, @total, @minimum)
         ON CONFLICT(id) DO UPDATE SET due_date=excluded.due_date, total=excluded.total, minimum=excluded.minimum`,
      ).run(b);
    },

    transactions: (from?: string): Transaction[] =>
      db
        .prepare(
          `SELECT id, account_id AS accountId, date, description, amount, category, source FROM transactions
           WHERE date >= ? ORDER BY date DESC, id`,
        )
        .all(from ?? '0000') as Transaction[],
    /** Insere ou atualiza; não sobrescreve categoria que o usuário corrigiu à mão. */
    upsertTransaction(t: Transaction) {
      const learned = getSetting<Record<string, string>>('categoryRules', {})[ruleKey(t.description)];
      if (learned) t = { ...t, category: learned as Transaction['category'] };
      db.prepare(
        `INSERT INTO transactions (id, account_id, date, description, amount, category, source)
         VALUES (@id, @accountId, @date, @description, @amount, @category, @source)
         ON CONFLICT(id) DO UPDATE SET date=excluded.date, description=excluded.description, amount=excluded.amount,
           category=CASE WHEN category_locked THEN category ELSE excluded.category END`,
      ).run(t);
    },
    setCategory(id: string, category: string) {
      db.prepare('UPDATE transactions SET category = ?, category_locked = 1 WHERE id = ?').run(category, id);
    },
    fixedExpenses: () => getSetting<FixedExpense[]>('fixedExpenses', []),
    /** Grava os gastos fixos e cria/atualiza um lançamento por mês, do início até o mês atual (no máximo 24 meses). */
    saveFixedExpenses(list: FixedExpense[], today: string) {
      setSetting('fixedExpenses', list);
      db.prepare("DELETE FROM transactions WHERE id LIKE 'fixed:%'").run();
      this.materializeFixed(today);
    },
    materializeFixed(today: string) {
      const cur = today.slice(0, 7);
      const step = (m: string, n: number) => { const [y, mo] = m.split('-').map(Number); const d = new Date(Date.UTC(y, mo - 1 + n, 1)); return d.toISOString().slice(0, 7); };
      const ins = db.prepare(
        `INSERT INTO transactions (id, account_id, date, description, amount, category, source, category_locked)
         VALUES (?, 'manual', ?, ?, ?, ?, 'manual', 1)
         ON CONFLICT(id) DO UPDATE SET date=excluded.date, description=excluded.description, amount=excluded.amount, category=excluded.category`,
      );
      for (const f of getSetting<FixedExpense[]>('fixedExpenses', [])) {
        let m = f.since > step(cur, -23) ? f.since : step(cur, -23);
        for (; m <= cur; m = step(m, 1)) {
          const day = String(Math.min(Math.max(1, f.day || 1), 28)).padStart(2, '0');
          ins.run(`fixed:${f.id}:${m}`, `${m}-${day}`, f.description, -Math.abs(f.amount), f.category);
        }
      }
    },
    /**
     * Pix devolvido: saída e entrada de mesmo valor na mesma conta em até 1 dia (ex.: Pix errado que a pessoa
     * devolveu) se anulam; as duas viram Transferências. Devolve quantos pares achou.
     */
    pairReversals(): number {
      const rows = db.prepare(
        `SELECT id, account_id AS accountId, date, description, amount, category, category_locked AS locked
         FROM transactions WHERE source = 'pluggy' ORDER BY date`,
      ).all() as (Transaction & { locked: number })[];
      // Primeiro nome da outra parte ("Pix para Fulana", "Transferência enviada|Fulana"); sem nome = null.
      const who = (d: string) => {
        const m = normalize(d).match(/(?:pix (?:para|de)|transferencia (?:enviada|recebida)(?: pelo pix)?\s*\|?)\s*([a-z]+)/);
        return m ? m[1] : null;
      };
      const used = new Set<string>();
      const upd = db.prepare("UPDATE transactions SET category = 'Transferências' WHERE id = ? AND NOT category_locked");
      let n = 0;
      for (const out of rows) {
        if (out.amount >= 0 || out.locked) continue;
        const desc = normalize(out.description);
        // Crédito provisório de contestação (Nubank) que foi revertido: os dois se anulam.
        const trust = /reversao do credito de confianca/.test(desc);
        if (!trust && !/\bpix\b|transferencia enviada/.test(desc)) continue;
        const name = who(out.description);
        const back = rows.find((r) => {
          if (used.has(r.id) || r.accountId !== out.accountId || r.amount !== -out.amount) return false;
          if (trust) return /credito de confianca/.test(normalize(r.description)) && !/reversao/.test(normalize(r.description));
          if (!['Transferências', 'Salário e renda', 'Atendimentos'].includes(r.category)) return false;
          const days = Math.abs(Date.parse(r.date) - Date.parse(out.date)) / 86_400_000;
          const other = who(r.description);
          // Mesma pessoa e mesmo valor em até 30 dias (ida e volta, em qualquer ordem); sem nome, só no mesmo dia.
          if (name && other) return name === other && days <= 30;
          return days <= 1;
        });
        if (!back) continue;
        used.add(back.id);
        upd.run(out.id);
        upd.run(back.id);
        n++;
      }
      return n;
    },
    /**
     * Corrige a categoria e aprende: todos os lançamentos com a mesma descrição (ex.: "Pix para Fulana"),
     * os antigos e os que vierem, passam a usar essa categoria. Devolve quantos foram alterados.
     */
    learnCategory(id: string, category: string): number {
      const row = db.prepare('SELECT description FROM transactions WHERE id = ?').get(id) as { description: string } | undefined;
      if (!row) return 0;
      const key = ruleKey(row.description);
      setSetting('categoryRules', { ...getSetting<Record<string, string>>('categoryRules', {}), [key]: category });
      const all = db.prepare('SELECT id, description FROM transactions').all() as { id: string; description: string }[];
      const upd = db.prepare('UPDATE transactions SET category = ? WHERE id = ?');
      let n = 0;
      for (const t of all) if (ruleKey(t.description) === key) { upd.run(category, t.id); n++; }
      db.prepare('UPDATE transactions SET category_locked = 1 WHERE id = ?').run(id);
      return n;
    },

    /** Aplicações em carteira hoje. */
    investments: (): Investment[] =>
      db.prepare(`SELECT ${INV_COLS} FROM investments WHERE COALESCE(status, 'active') = 'active' ORDER BY balance DESC`).all() as Investment[],
    /** Aplicações resgatadas por completo (usadas na evolução do patrimônio). */
    withdrawnInvestments: (): Investment[] =>
      db.prepare(`SELECT ${INV_COLS} FROM investments WHERE status = 'withdrawn' ORDER BY withdrawn_date DESC`).all() as Investment[],
    upsertInvestment(i: Investment) {
      db.prepare(
        `INSERT INTO investments (id, source, institution, name, code, asset_class, quantity, price, balance, updated_at,
           amount_original, purchase_date, due_date, rate_type, rate, fixed_rate, twelve_month_rate, status, withdrawn_date, withdrawn_amount,
           currency, avg_price, fx_rate, purchase_fx, custody, gross, ref)
         VALUES (@id, @source, @institution, @name, @code, @assetClass, @quantity, @price, @balance, @updatedAt,
           @amountOriginal, @purchaseDate, @dueDate, @rateType, @rate, @fixedRate, @twelveMonthRate, @status, @withdrawnDate, @withdrawnAmount,
           @currency, @avgPrice, @fxRate, @purchaseFx, @custody, @gross, @ref)
         ON CONFLICT(id) DO UPDATE SET institution=excluded.institution, name=excluded.name, code=excluded.code,
           asset_class=excluded.asset_class, quantity=excluded.quantity, price=excluded.price, balance=excluded.balance,
           updated_at=excluded.updated_at, amount_original=excluded.amount_original, purchase_date=excluded.purchase_date,
           due_date=excluded.due_date, rate_type=excluded.rate_type, rate=excluded.rate, fixed_rate=excluded.fixed_rate,
           twelve_month_rate=excluded.twelve_month_rate, status=excluded.status,
           withdrawn_date=COALESCE(excluded.withdrawn_date, withdrawn_date), withdrawn_amount=COALESCE(excluded.withdrawn_amount, withdrawn_amount),
           currency=excluded.currency, avg_price=excluded.avg_price, fx_rate=excluded.fx_rate, purchase_fx=excluded.purchase_fx,
           custody=COALESCE(excluded.custody, custody), gross=excluded.gross, ref=COALESCE(excluded.ref, ref)`,
      ).run({ ...invDefaults, ...i });
    },

    liabilities: (): Liability[] =>
      db
        .prepare(
          `SELECT id, source, institution, name, outstanding, installment, remaining_installments AS remainingInstallments,
           annual_rate AS annualRate FROM liabilities ORDER BY outstanding DESC`,
        )
        .all() as Liability[],
    upsertLiability(l: Liability) {
      db.prepare(
        `INSERT INTO liabilities VALUES (@id, @source, @institution, @name, @outstanding, @installment, @remainingInstallments, @annualRate)
         ON CONFLICT(id) DO UPDATE SET institution=excluded.institution, name=excluded.name, outstanding=excluded.outstanding,
           installment=excluded.installment, remaining_installments=excluded.remaining_installments,
           annual_rate=COALESCE(excluded.annual_rate, annual_rate)`,
      ).run(l);
    },

    remove(table: 'accounts' | 'transactions' | 'investments' | 'liabilities', id: string) {
      const row = db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(id) as Record<string, unknown> | undefined;
      if (!row) return null;
      db.prepare(`DELETE FROM ${table} WHERE id = ?`).run(id);
      // Guarda as últimas exclusões para o botão "Desfazer".
      const token = `${table}:${id}:${Date.now()}`;
      setSetting('trash', [{ token, table, row }, ...getSetting<TrashItem[]>('trash', [])].slice(0, 30));
      return token;
    },
    /** Desfaz uma exclusão: devolve a linha inteira, com a categoria corrigida à mão e tudo. */
    undoRemove(token: string): boolean {
      const trash = getSetting<TrashItem[]>('trash', []);
      const it = trash.find((t) => t.token === token);
      if (!it) return false;
      const cols = Object.keys(it.row);
      db.prepare(`INSERT OR IGNORE INTO ${it.table} (${cols.join(', ')}) VALUES (${cols.map((c) => `@${c}`).join(', ')})`).run(it.row);
      setSetting('trash', trash.filter((t) => t.token !== token));
      return true;
    },

    snapshots: (): Snapshot[] =>
      db.prepare('SELECT date, assets, liabilities, net_worth AS netWorth FROM snapshots ORDER BY date').all() as Snapshot[],
    /** Valor de cada aplicação no dia, para medir o desempenho dali em diante. */
    savePositions(date: string, rows: { id: string; balance: number; gross: number | null }[]) {
      const st = db.prepare(
        `INSERT INTO position_snapshots VALUES (?, ?, ?, ?) ON CONFLICT(date, id) DO UPDATE SET balance=excluded.balance, gross=excluded.gross`,
      );
      db.transaction(() => rows.forEach((r) => st.run(date, r.id, r.balance, r.gross)))();
    },
    /** Valores gravados de cada aplicação numa data (vazio quando o app não gravou esse dia). */
    positionsOn: (date: string): Record<string, number> => {
      const rows = db.prepare('SELECT id, balance FROM position_snapshots WHERE date = ?').all(date) as { id: string; balance: number }[];
      return Object.fromEntries(rows.map((r) => [r.id, r.balance]));
    },
    /** Primeiro dia registrado de cada aplicação. */
    firstSeen: (): Record<string, { date: string; balance: number; gross: number | null }> => {
      const rows = db
        .prepare(`SELECT p.id, p.date, p.balance, p.gross FROM position_snapshots p
                  JOIN (SELECT id, MIN(date) AS d FROM position_snapshots GROUP BY id) f ON f.id = p.id AND f.d = p.date`)
        .all() as { id: string; date: string; balance: number; gross: number | null }[];
      return Object.fromEntries(rows.map((r) => [r.id, { date: r.date, balance: r.balance, gross: r.gross }]));
    },
    saveSnapshot(s: Snapshot) {
      db.prepare(
        `INSERT INTO snapshots VALUES (@date, @assets, @liabilities, @netWorth)
         ON CONFLICT(date) DO UPDATE SET assets=excluded.assets, liabilities=excluded.liabilities, net_worth=excluded.net_worth`,
      ).run(s);
    },
  };
}
