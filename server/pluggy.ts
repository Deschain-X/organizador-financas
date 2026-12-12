import { PluggyClient } from 'pluggy-sdk';
import type { Account as PAccount, Investment as PInvestment, Loan, Transaction as PTransaction } from 'pluggy-sdk';
import { assetClassFromPluggy, categorize } from '../shared/categorize';
import type { Account, Investment, Liability, Transaction } from '../shared/types';
import type { DB } from './db';

/** Só o que usamos do cliente do Pluggy (facilita testar com um falso). */
export interface PluggyLike {
  fetchItem(id: string): Promise<{ connector: { name: string } }>;
  fetchAccounts(itemId: string): Promise<{ results: PAccount[] }>;
  fetchAllTransactions(accountId: string, options?: { dateFrom?: string }): Promise<PTransaction[]>;
  fetchInvestments(itemId: string): Promise<{ results: PInvestment[] }>;
  fetchLoans(itemId: string): Promise<{ results: Loan[] }>;
  createConnectToken?(itemId?: string): Promise<{ accessToken: string }>;
}

export function pluggyFromEnv(): PluggyLike | null {
  const { PLUGGY_CLIENT_ID, PLUGGY_CLIENT_SECRET } = process.env;
  if (!PLUGGY_CLIENT_ID || !PLUGGY_CLIENT_SECRET) return null;
  return new PluggyClient({ clientId: PLUGGY_CLIENT_ID, clientSecret: PLUGGY_CLIENT_SECRET }) as unknown as PluggyLike;
}

export function itemIdsFromEnv(): string[] {
  return (process.env.PLUGGY_ITEM_IDS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Conexões salvas pelo botão "Conectar banco" do app, somadas às do .env. */
export function allItemIds(db: DB): string[] {
  return [...new Set([...itemIdsFromEnv(), ...db.getSetting<string[]>('pluggyItems', [])])];
}

const isoDate = (d: Date | string) => new Date(d).toISOString().slice(0, 10);

export function mapAccount(a: PAccount, institution: string, now: string): Account {
  const kind = a.type === 'CREDIT' ? 'cartao' : a.subtype === 'SAVINGS_ACCOUNT' ? 'poupanca' : 'conta';
  return {
    id: `pluggy:${a.id}`,
    source: 'pluggy',
    institution,
    name: a.marketingName ?? a.name,
    kind,
    // No cartão o saldo do Pluggy é a fatura em aberto (valor positivo = dívida).
    balance: kind === 'cartao' ? Math.abs(a.balance) : a.balance,
    updatedAt: now,
  };
}

export function mapTransaction(t: PTransaction): Transaction {
  const amount = t.type === 'DEBIT' ? -Math.abs(t.amount) : Math.abs(t.amount);
  const description = t.merchant?.name || t.description;
  return {
    id: `pluggy:${t.id}`,
    accountId: `pluggy:${t.accountId}`,
    date: isoDate(t.creditCardMetadata?.purchaseDate ?? t.date),
    description,
    amount,
    category: categorize(`${description} ${t.description}`, amount, t.category),
    source: 'pluggy',
  };
}

export function mapInvestment(i: PInvestment, fallbackInstitution: string, now: string): Investment {
  return {
    id: `pluggy:${i.id}`,
    source: 'pluggy',
    institution: i.institution?.name ?? fallbackInstitution,
    name: i.name,
    // Só ativos de bolsa têm ticker cotável; debêntures, CRIs etc. trazem códigos que não estão na B3 à vista.
    code: i.code && /^[A-Z]{4}\d{1,2}$/.test(i.code) && (i.type === 'EQUITY' || i.type === 'ETF') ? i.code : null,
    assetClass: assetClassFromPluggy(i.type, i.subtype, i.name),
    quantity: i.quantity,
    price: i.value,
    balance: i.balance,
    updatedAt: now,
  };
}

/** Converte a taxa do contrato para % ao ano (o Open Finance pode mandar fração e/ou taxa mensal). */
export function loanAnnualRate(loan: Loan): number | null {
  const r = loan.interestRates?.find((x) => x.preFixedRate !== null) ?? loan.interestRates?.[0];
  const raw = r?.preFixedRate ?? r?.postFixedRate ?? null;
  if (raw === null || raw === undefined) return loan.CET !== null ? toPct(loan.CET) : null;
  const pct = toPct(raw);
  const monthly = r?.taxPeriodicity === 'MONTHLY';
  return monthly ? ((1 + pct / 100) ** 12 - 1) * 100 : pct;
}
const toPct = (v: number) => (Math.abs(v) < 1 ? v * 100 : v);

export function mapLoan(l: Loan, institution: string): Liability {
  return {
    id: `pluggy:${l.id}`,
    source: 'pluggy',
    institution,
    name: l.productName || 'Empréstimo',
    outstanding: l.payments?.contractOutstandingBalance ?? l.contractAmount ?? 0,
    installment: null,
    remainingInstallments: l.installments?.dueInstallments ?? l.installments?.contractRemainingNumber ?? null,
    annualRate: loanAnnualRate(l),
  };
}

export async function syncPluggy(db: DB, client: PluggyLike, itemIds: string[], monthsBack = 12) {
  const now = new Date().toISOString();
  const from = new Date();
  from.setMonth(from.getMonth() - monthsBack);
  const dateFrom = isoDate(from);
  const counts = { accounts: 0, transactions: 0, investments: 0, loans: 0 };

  for (const itemId of itemIds) {
    const item = await client.fetchItem(itemId);
    const connectorName = item.connector.name;

    const accounts = (await client.fetchAccounts(itemId)).results;
    // Pelo MeuPluggy o conector se chama "MeuPluggy"; o nome do banco vem do produto.
    const institution = /meu ?pluggy/i.test(connectorName) ? accounts[0]?.marketingName?.split(' ')[0] ?? connectorName : connectorName;
    for (const a of accounts) {
      db.upsertAccount(mapAccount(a, institution, now));
      counts.accounts++;
      const txs = await client.fetchAllTransactions(a.id, { dateFrom });
      for (const t of txs) {
        db.upsertTransaction(mapTransaction(t));
        counts.transactions++;
      }
    }

    // Investimentos e empréstimos são opcionais: nem todo banco libera esses produtos.
    try {
      for (const i of (await client.fetchInvestments(itemId)).results) {
        if (i.status === 'TOTAL_WITHDRAWAL') {
          db.remove('investments', `pluggy:${i.id}`);
          continue;
        }
        db.upsertInvestment(mapInvestment(i, institution, now));
        counts.investments++;
      }
    } catch (e) {
      console.warn(`[pluggy] investimentos indisponíveis para ${institution}:`, (e as Error).message);
    }
    try {
      for (const l of (await client.fetchLoans(itemId)).results) {
        db.upsertLiability(mapLoan(l, institution));
        counts.loans++;
      }
    } catch (e) {
      console.warn(`[pluggy] empréstimos indisponíveis para ${institution}:`, (e as Error).message);
    }
  }
  return counts;
}
