// Roda a máquina do score na hora, sobre a base local: recalcula o sinal de mercado com o radar guardado,
// pontua radar e carteira, grava o histórico e a fila. Uso: npx tsx scripts/credit-run.ts
import { openDb } from '../server/db';
import { buildCreditMarket } from '../shared/credit-market';
import { scoreRadarItems } from '../shared/credit-score';
import { creditOverview, recordCreditRun } from '../server/credit';
import { EMPTY_RADAR, type Radar } from '../shared/radar';

const db = openDb();
const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
const radar = db.getSetting<Radar>('radar', EMPTY_RADAR);
const market = buildCreditMarket(radar.items, db.referenceRate(), today);
scoreRadarItems(radar.items, market);
db.setSetting('radar', radar);
db.setSetting('creditMarket', market);
console.log(recordCreditRun(db, today, 'manual'));
const o = creditOverview(db, today);
console.log('na carteira sem pesquisa:', o.queue.filter((q) => q.inPortfolio).map((q) => `${q.name} (${q.estimate ?? '?'})`).join('; '));
console.log('fila (top 15):', o.queue.slice(0, 15).map((q) => `${q.name} ${q.offers}`).join('; '));
