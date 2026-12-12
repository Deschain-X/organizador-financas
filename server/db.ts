import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import type { Account, Budgets, Investment, Liability, Snapshot, Targets, Transaction } from '../shared/types';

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
  `);

  const getSetting = <T>(key: string, fallback: T): T => {
    const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string } | undefined;
    return row ? (JSON.parse(row.value) as T) : fallback;
  };
  const setSetting = (key: string, value: unknown) =>
    db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, JSON.stringify(value));

  return {
    raw: db,
    getSetting,
    setSetting,
    targets: () => getSetting<Targets>('targets', {}),
    budgets: () => getSetting<Budgets>('budgets', {}),
    referenceRate: () => getSetting<number>('referenceRate', 14),

    accounts: (): Account[] =>
      db.prepare('SELECT id, source, institution, name, kind, balance, updated_at AS updatedAt FROM accounts ORDER BY institution, name').all() as Account[],
    upsertAccount(a: Account) {
      db.prepare(
        `INSERT INTO accounts VALUES (@id, @source, @institution, @name, @kind, @balance, @updatedAt)
         ON CONFLICT(id) DO UPDATE SET institution=excluded.institution, name=excluded.name, kind=excluded.kind,
           balance=excluded.balance, updated_at=excluded.updated_at`,
      ).run(a);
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

    investments: (): Investment[] =>
      db
        .prepare(
          `SELECT id, source, institution, name, code, asset_class AS assetClass, quantity, price, balance, updated_at AS updatedAt
           FROM investments ORDER BY balance DESC`,
        )
        .all() as Investment[],
    upsertInvestment(i: Investment) {
      db.prepare(
        `INSERT INTO investments VALUES (@id, @source, @institution, @name, @code, @assetClass, @quantity, @price, @balance, @updatedAt)
         ON CONFLICT(id) DO UPDATE SET institution=excluded.institution, name=excluded.name, code=excluded.code,
           asset_class=excluded.asset_class, quantity=excluded.quantity, price=excluded.price, balance=excluded.balance,
           updated_at=excluded.updated_at`,
      ).run(i);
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
      db.prepare(`DELETE FROM ${table} WHERE id = ?`).run(id);
    },

    snapshots: (): Snapshot[] =>
      db.prepare('SELECT date, assets, liabilities, net_worth AS netWorth FROM snapshots ORDER BY date').all() as Snapshot[],
    saveSnapshot(s: Snapshot) {
      db.prepare(
        `INSERT INTO snapshots VALUES (@date, @assets, @liabilities, @netWorth)
         ON CONFLICT(date) DO UPDATE SET assets=excluded.assets, liabilities=excluded.liabilities, net_worth=excluded.net_worth`,
      ).run(s);
    },
  };
}
