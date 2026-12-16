// Lista o score de cada aplicação da carteira (conferência manual).
import Database from 'better-sqlite3';
import { creditOf } from '../shared/credit-score';
const db = new Database('data/financas.db', { readonly: true });
const rows = db.prepare("select name, asset_class as assetClass, code, due_date as dueDate, ref, balance from investments where status is null or status != 'withdrawn' order by name").all() as any[];
for (const r of rows) {
  const c = creditOf(r, '2026-12-16');
  const v = c === null ? '—' : c.value === null ? `?? ${c.reason.slice(0, 60)}` : `${c.value} ${c.label} pd1a=${(c.pd * 100).toFixed(2)}% ate_venc=${c.pdToMaturity === null ? '-' : (c.pdToMaturity * 100).toFixed(1) + '%'} [${c.issuerId}/${c.confidence}]`;
  console.log(`${String(r.name).slice(0, 48).padEnd(48)} ${String(Math.round(r.balance)).padStart(7)}  ${v}`);
}
