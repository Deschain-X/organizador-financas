import 'dotenv/config';
import { trustSystemCertificates } from './radar';
import { createApp, recordSnapshot, type SyncStatus } from './app';
import { openDb } from './db';
import { allItemIds, pluggyFromEnv, syncPluggy } from './pluggy';
import { refreshVehicles } from './fipe';
import { refreshRadar } from './radar';
import { recordCreditRun } from './credit';
import { dailyBackup } from './backup';
import { marketOpen, refreshCdi, refreshFocus, refreshIpca, refreshMonthlyCloses, refreshQuotes } from './quotes';

// Bancos com certificado da ICP-Brasil (Caixa, Bradesco, Inter, Sicoob…) só abrem confiando nas raízes do Windows.
trustSystemCertificates();

const db = openDb();
// Guarda a hora da última atualização no banco, para não aparecer "nunca" depois de reiniciar.
const saved = db.getSetting<Partial<SyncStatus>>('syncStatus', {});
const status: SyncStatus = new Proxy({ pluggy: saved.pluggy ?? null, quotes: saved.quotes ?? null, error: null } as SyncStatus, {
  set(target, key, value) {
    (target as unknown as Record<string | symbol, unknown>)[key] = value;
    db.setSetting('syncStatus', { pluggy: target.pluggy, quotes: target.quotes });
    return true;
  },
});
const pluggy = pluggyFromEnv();

async function syncBanks() {
  const itemIds = allItemIds(db);
  if (!pluggy) return { skipped: 'Pluggy não configurado (.env)' };
  if (itemIds.length === 0) return { skipped: 'Nenhum banco conectado ainda' };
  try {
    const counts = await syncPluggy(db, pluggy, itemIds);
    status.pluggy = new Date().toISOString();
    status.error = null;
    console.log('[sync] bancos atualizados', counts);
    // Carteira nova ou mudada: roda o score de novo e registra o que mudou.
    try { recordCreditRun(db, new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }), 'carteira'); } catch (e) { console.warn('[score]', (e as Error).message); }
    return counts;
  } catch (e) {
    status.error = `Bancos: ${(e as Error).message}`;
    console.error('[sync] falhou', e);
    throw e;
  }
}

async function syncQuotes() {
  const r = await refreshQuotes(db);
  if (r.total === 0 || r.updated > 0) status.quotes = new Date().toISOString();
  if (r.errors.length) console.warn('[cotações]', r.errors.join('; '));
  if (r.total > 0 && r.updated === 0) status.error = `Cotações: ${r.errors[0] ?? 'sem resposta'}`;
  else if (status.error?.startsWith('Cotações')) status.error = null;
  return r;
}

/** Cópia de segurança do dia, antes de mexer nos dados. */
const backupNow = () =>
  dailyBackup(db, new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }))
    .then((name) => { if (name) console.log('[backup]', name); })
    .catch((e) => console.warn('[backup]', (e as Error).message));

async function runAll() {
  await backupNow();
  const banks = await syncBanks().catch((e) => ({ error: (e as Error).message }));
  const quotes = await syncQuotes();
  await refreshMonthlyCloses(db).catch(() => {});
  await refreshCdi(db).catch((e) => console.warn('[cdi]', (e as Error).message));
  await refreshIpca(db).catch((e) => console.warn('[ipca]', (e as Error).message));
  await refreshFocus(db).catch((e) => console.warn('[focus]', (e as Error).message));
  await refreshVehicles(db).catch((e) => console.warn('[fipe]', (e as Error).message));
  await refreshRadar(db).catch((e) => console.warn('[radar]', (e as Error).message));
  recordSnapshot(db);
  return { banks, quotes };
}

const minutes = (name: string, fallback: number) => Math.max(1, Number(process.env[name] ?? fallback)) * 60_000;

// Bancos: a cada 6 horas (o MeuPluggy atualiza os dados uma vez por dia).
setInterval(() => void syncBanks().then(() => recordSnapshot(db)).catch(() => {}), minutes('SYNC_INTERVAL_MIN', 360));

// Cotações: a cada 15 min durante o pregão. Com a brapi grátis (1.000 req/mês), o intervalo se ajusta à carteira.
function quotesInterval() {
  const base = minutes('QUOTES_INTERVAL_MIN', 15);
  if (!process.env.BRAPI_TOKEN) return base;
  const tickers = Math.max(1, db.investments().filter((i) => i.code).length);
  const perMonth = 900 / tickers; // rodadas possíveis no mês
  const tradingMinutes = 22 * 8 * 60;
  return Math.max(base, Math.ceil(tradingMinutes / perMonth) * 60_000);
}
function scheduleQuotes() {
  setTimeout(async () => {
    if (marketOpen()) {
      await syncQuotes().catch(() => {});
      recordSnapshot(db);
    }
    scheduleQuotes();
  }, quotesInterval());
}
scheduleQuotes();

// Radar de produtos: confere a cada 3 horas e busca de novo quando muda o dia (ou se alguma fonte falhou).
setInterval(() => void refreshRadar(db).catch((e) => console.warn('[radar]', (e as Error).message)), 3 * 60 * 60_000);

// Foto diária do patrimônio, mesmo sem mudanças.
setInterval(() => { recordSnapshot(db); void backupNow(); }, 60 * 60_000);

const password = process.env.APP_PASSWORD || undefined;
const app = createApp({ db, status, runSync: runAll, pluggy, password });
const port = Number(process.env.PORT ?? 3000);
// Sem senha, o app só abre neste computador. Com APP_PASSWORD no .env, abre também no celular e em outros aparelhos da rede.
app.listen(port, password ? '0.0.0.0' : '127.0.0.1', () => {
  console.log(`Organizador rodando em http://localhost:${port}${password ? ' (aberto na rede, com senha)' : ' (só neste computador)'}`);
  void runAll().catch(() => {});
});
