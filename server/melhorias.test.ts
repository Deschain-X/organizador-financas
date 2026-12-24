// Servidor: taxas automáticas, desfazer, avisos marcados, cópias de segurança e pasta do IR.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from './app';
import { dailyBackup, listBackups } from './backup';
import { openDb } from './db';

const TODAY = '2026-12-24';
const dirs: string[] = [];
const setup = (file = ':memory:') => {
  const db = openDb(file);
  return { db, app: createApp({ db, status: { pluggy: null, quotes: null, error: null }, runSync: async () => 'ok', today: () => TODAY }) };
};
const onDisk = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'financas-'));
  dirs.push(dir);
  return setup(path.join(dir, 'teste.db'));
};
afterEach(() => { for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }); });
const purchase = { date: '2026-12-01', description: 'Mercado teste', amount: -50 };

describe('taxas', () => {
  it('usa CDI e Focus sozinho e respeita o valor digitado', async () => {
    const { db, app } = setup();
    db.setSetting('ipcaFocus', { value: 5.32, date: TODAY, year: 2027 });
    const auto = db.rates();
    expect(auto.source.auto).toBe(true);
    await request(app).put('/api/settings').send({ referenceRate: 11, ipcaProjection: 4 }).expect(200);
    expect(db.rates()).toMatchObject({ cdi: 11, ipca: 4, source: { auto: false } });
    await request(app).put('/api/settings').send({ ratesAuto: true }).expect(200);
    expect(db.rates().source.auto).toBe(true);
  });
  it('recusa taxa sem sentido', async () => {
    await request(setup().app).put('/api/settings').send({ referenceRate: 'abc' }).expect(400);
  });
});

describe('desfazer exclusão', () => {
  it('traz de volta o lançamento, uma vez só', async () => {
    const { app } = setup();
    await request(app).post('/api/transactions').send(purchase);
    const list = async () => (await request(app).get('/api/dashboard')).body.recentTransactions.filter((t: { description: string }) => t.description === purchase.description);
    const [t] = await list();
    const del = await request(app).delete(`/api/transactions/${encodeURIComponent(t.id)}`);
    expect(await list()).toHaveLength(0);
    await request(app).post('/api/undo').send({ token: del.body.undo }).expect(200);
    expect((await list())[0]).toMatchObject({ id: t.id, amount: -50 });
    await request(app).post('/api/undo').send({ token: del.body.undo }).expect(404);
  });
});

describe('avisos marcados', () => {
  it('feito vale 60 dias, adiar 7, e dá para voltar', async () => {
    const { app } = setup();
    expect((await request(app).put('/api/dismissed').send({ key: 'a', status: 'feito' })).body.a.until).toBe('2027-02-22');
    expect((await request(app).put('/api/dismissed').send({ key: 'b', status: 'adiado' })).body.b.until).toBe('2026-12-31');
    expect((await request(app).put('/api/dismissed').send({ key: 'a', status: null })).body.a).toBeUndefined();
    await request(app).put('/api/dismissed').send({ key: 'a', status: 'x' }).expect(400);
  });
});

describe('cópias de segurança', () => {
  it('restaura os dados e guarda uma cópia do estado anterior', async () => {
    const { db, app } = onDisk();
    await request(app).post('/api/transactions').send(purchase);
    const { body } = await request(app).post('/api/backups').expect(201);
    await request(app).post('/api/transactions').send({ ...purchase, description: 'Depois da cópia' });
    const names = () => (db.raw.prepare('SELECT description FROM transactions').all() as { description: string }[]).map((t) => t.description);
    expect(names()).toHaveLength(2);
    const back = await request(app).post('/api/backups/restore').send({ name: body.name }).expect(200);
    expect(names()).toEqual(['Mercado teste']);
    await request(app).post('/api/backups/restore').send({ name: back.body.safety }).expect(200);
    expect(names()).toHaveLength(2);
    db.raw.close();
  });
  it('faz uma por dia e guarda 30', async () => {
    const { db } = onDisk();
    expect(await dailyBackup(db, '2026-01-01')).toBeTruthy();
    expect(await dailyBackup(db, '2026-01-01')).toBeNull();
    for (let i = 2; i <= 32; i++) await dailyBackup(db, new Date(Date.UTC(2026, 0, i)).toISOString().slice(0, 10));
    expect(listBackups(db)).toHaveLength(30);
    db.raw.close();
  });
  it('não aceita arquivo de fora da pasta', async () => {
    const { db, app } = onDisk();
    await request(app).post('/api/backups/restore').send({ name: '../teste.db' }).expect(400);
    db.raw.close();
  });
});

describe('pasta do IR', () => {
  it('entrega o relatório e a planilha', async () => {
    const { app } = setup();
    expect((await request(app).get('/api/tax/2026').expect(200)).body).toMatchObject({ year: 2026, closed: false });
    const csv = await request(app).get('/api/tax/2026.csv').expect(200);
    expect(csv.headers['content-disposition']).toContain('imposto-de-renda-2026.csv');
    await request(app).get('/api/tax/2030').expect(400);
  });
});
