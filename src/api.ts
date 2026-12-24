import type { Dashboard } from '../shared/types';
import type { Radar } from '../shared/radar';
import type { CreditOverview } from '../server/credit';
import type { BackupFile } from '../server/backup';
import type { TaxReport } from '../shared/tax-report';

export type RadarPayload = Radar & { owned: string[]; cdi: number; ipca: number };

async function call<T>(method: string, url: string, body?: unknown, contentType = 'application/json'): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${url}`, {
      method,
      headers: body !== undefined ? { 'Content-Type': contentType } : undefined,
      body: body === undefined ? undefined : contentType === 'application/json' ? JSON.stringify(body) : (body as string),
    });
  } catch {
    throw new Error('O app não respondeu. Confira se ele está ligado neste computador.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? `Erro ${res.status}`);
  return data as T;
}

export const api = {
  dashboard: () => call<Dashboard>('GET', '/dashboard'),
  radar: () => call<RadarPayload>('GET', '/radar'),
  credit: () => call<CreditOverview>('GET', '/credit'),
  runCredit: () => call<CreditOverview>('POST', '/credit/run'),
  refreshRadar: () => call<RadarPayload>('POST', '/radar/refresh'),
  sync: () => call<{ ok: boolean }>('POST', '/sync'),
  settings: () =>
    call<{ targets: Record<string, number>; budgets: Record<string, number>; referenceRate: number; ipcaProjection: number; ratesAuto: boolean; ratesSource: { cdi: string; ipca: string } }>('GET', '/settings'),
  saveForeignPosition: (p: {
    ticker?: string;
    kind?: string;
    name?: string;
    quantity?: number;
    value?: number;
    invested?: number | null;
    rate?: number | null;
    dueDate?: string;
    avgPrice?: number | null;
    purchaseFx?: number | null;
    institution?: string;
  }) =>
    call('POST', '/foreign-positions', p),
  saveSettings: (s: object) => call('PUT', '/settings', s),
  setSubscriptionCancelled: (key: string, cancelled: boolean) => call('PUT', '/subscriptions/cancelled', { key, cancelled }),
  saveGoals: (list: object[]) => call('PUT', '/goals', list),
  saveFixedExpenses: (list: object[]) => call('PUT', '/fixed-expenses', list),
  contribution: (amount: number) => call<Record<string, number>>('POST', '/contribution', { amount }),
  addTransaction: (t: object) => call('POST', '/transactions', t),
  setCategory: (id: string, category: string) => call<{ ok: boolean; changed: number }>('PATCH', `/transactions/${encodeURIComponent(id)}`, { category }),
  addAccount: (a: object) => call('POST', '/accounts', a),
  addInvestment: (i: object) => call('POST', '/investments', i),
  addLiability: (l: object) => call('POST', '/liabilities', l),
  remove: (kind: 'transactions' | 'accounts' | 'investments' | 'liabilities', id: string) => call<{ ok: boolean; undo: string | null }>('DELETE', `/${kind}/${encodeURIComponent(id)}`),
  undo: (token: string) => call('POST', '/undo', { token }),
  /** Marca um aviso ou sugestão como feito ou adiado; null volta a mostrar. */
  dismiss: (key: string, status: 'feito' | 'adiado' | null) => call('PUT', '/dismissed', { key, status }),
  backups: () => call<BackupFile[]>('GET', '/backups'),
  backupNow: () => call<{ name: string }>('POST', '/backups'),
  restoreBackup: (name: string) => call<{ safety: string }>('POST', '/backups/restore', { name }),
  tax: (year: number) => call<TaxReport>('GET', `/tax/${year}`),
  pluggy: () => call<{ configured: boolean; items: { id: string; name: string | null; status: string | null }[] }>('GET', '/pluggy'),
  connectToken: () => call<{ accessToken: string }>('POST', '/pluggy/connect-token'),
  addItem: (itemId: string) => call('POST', '/pluggy/items', { itemId }),
  removeItem: (id: string) => call('DELETE', `/pluggy/items/${encodeURIComponent(id)}`),
  importStatement: (account: string, content: string) => call<{ imported: number }>('POST', `/import?account=${encodeURIComponent(account)}`, content, 'text/plain'),
};

export const brl = (v: number, digits = 0) =>
  v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: digits, maximumFractionDigits: digits });
export const usd = (v: number, digits = 2) =>
  `US$ ${v.toLocaleString('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
export const pct =(v: number) => `${v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;
export const monthLabel = (m: string) => {
  const [y, mo] = m.split('-').map(Number);
  return new Date(y, mo - 1, 1).toLocaleDateString('pt-BR', { month: 'short', year: '2-digit' }).replace('. de ', '/').replace(' de ', '/');
};
export const dateBr = (d: string) => d.split('-').reverse().join('/');
