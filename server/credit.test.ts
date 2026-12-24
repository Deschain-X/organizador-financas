import { describe, expect, it } from 'vitest';
import { openDb } from './db';
import { creditOverview, recordCreditRun } from './credit';
import { buildCreditMarket } from '../shared/credit-market';
import { scoreRadarItems } from '../shared/credit-score';
import type { RadarItem } from '../shared/radar';

const deb = (issuer: string, code: string, rate: number): RadarItem => ({
  id: `deb:${code}`, group: 'Crédito privado', kind: 'Debênture', name: code, issuer, code, basis: 'cdi_plus', rate, rateText: `CDI + ${rate}%`,
  maturity: '2030-01-01', taxFree: false, duration: 500, source: 'ANBIMA (mercado secundário)', asOf: '2026-12-15',
});

function seed(rateNova: number) {
  const items = [...Array.from({ length: 10 }, (_, k) => deb(`Sólida ${k} S.A.`, `SOL${k}11`, 0.5)), deb('Nova S.A.', 'NOVA11', rateNova)];
  const market = buildCreditMarket(items, 14, '2026-12-16');
  scoreRadarItems(items, market);
  return { items, market };
}

describe('máquina do score', () => {
  it('a cada rodada grava só o que mudou, monta a fila e mostra a mudança', () => {
    const db = openDb(':memory:');
    let s = seed(2);
    db.setSetting('radar', { updatedAt: null, sources: [], items: s.items, highlights: [] });
    db.setSetting('creditMarket', s.market);
    const r1 = recordCreditRun(db, '2026-12-15', 'radar');
    expect(r1.queued).toBe(11);
    const n1 = (db.raw.prepare('SELECT COUNT(*) AS n FROM credit_history').get() as { n: number }).n;
    recordCreditRun(db, '2026-12-15', 'radar');
    expect((db.raw.prepare('SELECT COUNT(*) AS n FROM credit_history').get() as { n: number }).n).toBe(n1);

    s = seed(8);
    db.setSetting('radar', { updatedAt: null, sources: [], items: s.items, highlights: [] });
    db.setSetting('creditMarket', s.market);
    recordCreditRun(db, '2026-12-16', 'radar');
    const o = creditOverview(db, '2026-12-16');
    const nova = o.changes.find((c) => c.name === 'Nova S.A.')!;
    expect(nova.to!).toBeLessThan(nova.from!);
    expect(o.queue[0].firstSeen).toBe('2026-12-15');
  });
});
