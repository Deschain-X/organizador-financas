// Máquina do score de crédito: roda a cada importação (radar de produtos e sincronização da carteira).
// 1. Pontua cada emissor do radar e cada papel da carteira com a mesma função (shared/credit-score.ts).
// 2. Guarda no histórico (tabela credit_history) só quando a nota muda, para mostrar "subiu/caiu desde...".
// 3. Monta a fila de análise: emissores que ainda não têm pesquisa de rating (nota só estimada pela taxa, ou sem nota),
//    primeiro os que estão na carteira, depois os mais ofertados. É a lista que a skill risco-credito-privado consome.
import type { DB } from './db';
import { creditOf, scoreIssuer } from '../shared/credit-score';
import { cnpjRoot, EMPTY_CREDIT_MARKET, marketFor, normName, type CreditMarket } from '../shared/credit-market';
import { EMPTY_RADAR, type Radar } from '../shared/radar';

export interface CreditQueueItem {
  key: string;
  name: string;
  cnpj: string | null;
  /** Quantos produtos dele o radar trouxe hoje. */
  offers: number;
  inPortfolio: boolean;
  /** Nota estimada pela taxa, quando há sinal de mercado. */
  estimate: number | null;
  firstSeen: string;
}

export interface CreditChange {
  date: string;
  key: string;
  name: string;
  from: number | null;
  to: number | null;
  method: string;
  inPortfolio: boolean;
}

export interface CreditOverview {
  lastRun: { date: string; trigger: string; scored: number; researched: number; estimated: number; queued: number } | null;
  changes: CreditChange[];
  queue: CreditQueueItem[];
}

function ensureTable(db: DB) {
  db.raw.exec(`CREATE TABLE IF NOT EXISTS credit_history (
    date TEXT NOT NULL, key TEXT NOT NULL, name TEXT NOT NULL, value INTEGER, pd REAL, method TEXT NOT NULL,
    in_portfolio INTEGER NOT NULL DEFAULT 0, trigger TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS credit_history_key ON credit_history (key, date);`);
}

interface Row { key: string; name: string; value: number | null; pd: number | null; method: string; inPortfolio: boolean; cnpj: string | null; offers: number }

export function recordCreditRun(db: DB, today: string, trigger: 'radar' | 'carteira' | 'manual') {
  ensureTable(db);
  const market = db.getSetting<CreditMarket>('creditMarket', EMPTY_CREDIT_MARKET);
  const radar = db.getSetting<Radar>('radar', EMPTY_RADAR);
  const rows = new Map<string, Row>();
  const put = (r: Row) => {
    const prev = rows.get(r.key);
    rows.set(r.key, prev ? { ...prev, offers: prev.offers + r.offers, inPortfolio: prev.inPortfolio || r.inPortfolio } : r);
  };

  // Carteira: cada papel de crédito, com o emissor que a pesquisa (ou o mercado) aponta.
  for (const inv of db.investments().filter((i) => i.status !== 'withdrawn')) {
    const c = creditOf(inv, today, market);
    if (!c) continue;
    if (c.value === null) {
      put({ key: `papel:${normName(inv.ref ?? inv.code ?? inv.name)}`, name: inv.name, value: null, pd: null, method: 'sem dados', inPortfolio: true, cnpj: null, offers: 0 });
    } else {
      put({ key: c.issuerId, name: c.issuerName, value: c.value, pd: c.pd, method: c.method, inPortfolio: true, cnpj: null, offers: 0 });
    }
  }

  // Radar: cada emissor que apareceu na importação de hoje.
  for (const item of radar.items) {
    if (item.group === 'Tesouro') continue;
    const s = scoreIssuer({ name: item.issuer, cnpj: item.issuerCnpj, code: item.code }, market);
    if (s) {
      put({ key: s.issuerId, name: s.issuerName, value: s.value, pd: s.pd, method: 'pesquisa', inPortfolio: false, cnpj: null, offers: 1 });
      continue;
    }
    const root = cnpjRoot(item.issuerCnpj);
    const key = root ? `auto:cnpj:${root}` : `auto:name:${normName(item.issuer)}`;
    const o = marketFor(market, { cnpj: item.issuerCnpj, name: item.issuer });
    put({ key, name: item.issuer, value: item.score?.value ?? null, pd: o?.pd ?? null, method: o ? 'mercado' : 'sem dados', inPortfolio: false, cnpj: root, offers: 1 });
  }

  // Histórico: grava só o que mudou (ou apareceu pela primeira vez).
  const last = new Map<string, { value: number | null; method: string }>();
  for (const r of db.raw.prepare(`SELECT key, value, method FROM credit_history h WHERE rowid = (SELECT MAX(rowid) FROM credit_history WHERE key = h.key)`).all() as { key: string; value: number | null; method: string }[]) {
    last.set(r.key, r);
  }
  const insert = db.raw.prepare('INSERT INTO credit_history (date, key, name, value, pd, method, in_portfolio, trigger) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  db.raw.transaction(() => {
    for (const r of rows.values()) {
      const l = last.get(r.key);
      if (l && l.value === r.value && l.method === r.method) continue;
      insert.run(today, r.key, r.name, r.value, r.pd, r.method, r.inPortfolio ? 1 : 0, trigger);
    }
  })();

  // Fila de análise: quem ainda não tem pesquisa.
  const firstSeen = new Map<string, string>();
  for (const r of db.raw.prepare('SELECT key, MIN(date) AS d FROM credit_history GROUP BY key').all() as { key: string; d: string }[]) firstSeen.set(r.key, r.d);
  const queue: CreditQueueItem[] = [...rows.values()]
    .filter((r) => r.method !== 'pesquisa')
    .map((r) => ({ key: r.key, name: r.name, cnpj: r.cnpj, offers: r.offers, inPortfolio: r.inPortfolio, estimate: r.value, firstSeen: firstSeen.get(r.key) ?? today }))
    .sort((a, b) => Number(b.inPortfolio) - Number(a.inPortfolio) || b.offers - a.offers || a.name.localeCompare(b.name));

  const all = [...rows.values()];
  const lastRun = {
    date: today,
    trigger,
    scored: all.filter((r) => r.value !== null).length,
    researched: all.filter((r) => r.method === 'pesquisa').length,
    estimated: all.filter((r) => r.method === 'mercado').length,
    queued: queue.length,
  };
  db.setSetting('creditQueue', queue);
  db.setSetting('creditLastRun', lastRun);
  return lastRun;
}

/** Para a tela: última rodada, mudanças de nota dos últimos 30 dias (carteira primeiro) e a fila de análise. */
export function creditOverview(db: DB, today: string): CreditOverview {
  ensureTable(db);
  const since = new Date(Date.parse(`${today}T12:00:00Z`) - 30 * 86_400_000).toISOString().slice(0, 10);
  const hist = db.raw.prepare('SELECT rowid AS id, date, key, name, value, method, in_portfolio FROM credit_history ORDER BY key, rowid').all() as {
    id: number; date: string; key: string; name: string; value: number | null; method: string; in_portfolio: number;
  }[];
  const changes: CreditChange[] = [];
  for (let k = 1; k < hist.length; k++) {
    const a = hist[k - 1];
    const b = hist[k];
    if (a.key !== b.key || b.date < since) continue;
    if (a.value === b.value && a.method === b.method) continue;
    if (a.value !== null && b.value !== null && Math.abs(a.value - b.value) < 3 && a.method === b.method) continue;
    changes.push({ date: b.date, key: b.key, name: b.name, from: a.value, to: b.value, method: b.method, inPortfolio: !!b.in_portfolio });
  }
  changes.sort((x, y) => Number(y.inPortfolio) - Number(x.inPortfolio) || y.date.localeCompare(x.date) || Math.abs((y.to ?? 0) - (y.from ?? 0)) - Math.abs((x.to ?? 0) - (x.from ?? 0)));
  return {
    lastRun: db.getSetting<CreditOverview['lastRun']>('creditLastRun', null),
    changes: changes.slice(0, 40),
    queue: db.getSetting<CreditQueueItem[]>('creditQueue', []),
  };
}
