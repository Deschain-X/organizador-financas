// Carros e motos pela Tabela FIPE (API pública parallelum, sem chave): o valor do bem é atualizado uma vez por mês.
import type { DB } from './db';
import type { Fetcher } from './quotes';

export interface Vehicle {
  accountId: string;
  /** Código FIPE do modelo (ex.: 024197-0) e ano-combustível (ex.: 2023-5 = 2023 flex; a lista vem de /cars/{código}/years). */
  fipeCode: string;
  yearId: string;
  /** Mês de referência da FIPE e preço da última atualização. */
  reference?: string;
  price?: number;
  checked?: string;
}

const API = 'https://fipe.parallelum.com.br/api/v2';

/** "R$ 80.251,00" → 80251 */
export function parseFipePrice(s: string): number | null {
  const v = Number(String(s).replace(/[^\d,]/g, '').replace(',', '.'));
  return Number.isFinite(v) && v > 0 ? v : null;
}

export async function fipePrice(fipeCode: string, yearId: string, fetcher: Fetcher = fetch) {
  const res = await fetcher(`${API}/cars/${encodeURIComponent(fipeCode)}/years/${encodeURIComponent(yearId)}`, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`fipe ${res.status}`);
  const j = (await res.json()) as { price?: string; referenceMonth?: string; model?: string };
  const price = parseFipePrice(j.price ?? '');
  if (!price) throw new Error('fipe sem preço');
  return { price, reference: j.referenceMonth ?? '', model: j.model ?? '' };
}

/** Atualiza o valor de cada veículo cadastrado (uma consulta por veículo por mês). */
export async function refreshVehicles(db: DB, fetcher: Fetcher = fetch, today = new Date().toISOString().slice(0, 10), force = false) {
  const accounts = new Set(db.accounts().map((a) => a.id));
  const all = db.getSetting<Vehicle[]>('vehicles', []);
  // Bem apagado no app: sai da lista.
  const list = all.filter((v) => accounts.has(v.accountId));
  let changed = list.length !== all.length;
  for (const v of list) {
    if (!force && v.checked?.slice(0, 7) === today.slice(0, 7)) continue;
    const acc = db.accounts().find((a) => a.id === v.accountId);
    if (!acc) continue;
    const p = await fipePrice(v.fipeCode, v.yearId, fetcher);
    db.upsertAccount({ ...acc, balance: p.price, updatedAt: new Date().toISOString() });
    Object.assign(v, { price: p.price, reference: p.reference, checked: today });
    changed = true;
  }
  if (changed) db.setSetting('vehicles', list);
  return list;
}
