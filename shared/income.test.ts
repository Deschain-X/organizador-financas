import { describe, expect, it } from 'vitest';
import { receivedByInvestment } from './income';
import { assetMetrics } from './report';
import type { Investment, Transaction } from './types';

const inv = (p: Partial<Investment>): Investment => ({
  id: p.name!, source: 'pluggy', institution: 'XP', name: '', code: null, assetClass: 'Renda fixa',
  quantity: null, price: null, balance: 0, updatedAt: '2026-12-12', ...p,
});
const tx = (date: string, description: string, amount: number): Transaction =>
  ({ id: description + date, accountId: 'xp', date, description, amount, category: 'Salário e renda', source: 'pluggy' }) as Transaction;

describe('pagamentos recebidos por aplicação', () => {
  const caramuruA = inv({ name: 'CRA CARAMURU A', ref: 'CRA022006BU', balance: 3000, amountOriginal: 3000, purchaseDate: '2026-01-10' });
  const caramuruB = inv({ name: 'CRA CARAMURU B', ref: 'CRA022006BU', balance: 1000, amountOriginal: 1000, purchaseDate: '2026-01-10' });
  const bgr = inv({ name: 'BGR Galpões Feeder FII Responsabilidade Limitada', assetClass: 'Fundos', balance: 50000 });
  const ntnb = inv({ name: 'Tesouro IPCA+ 2033 (NTN-B)', id: 'manual:ntnb-2033', assetClass: 'Tesouro Direto', dueDate: '2033-05-15', balance: 41000 });
  const fuji = inv({ name: 'ARX Fuji FIC FIM CP', assetClass: 'Fundos', balance: 170000 });
  const txs = [
    tx('2025-12-05', 'Compra cartão', -10),
    tx('2026-07-15', 'Pgto Juros CRA022006BU CRA CARAMURU JUL/2029', 400),
    tx('2026-07-15', 'Pgto Amortização CRA022006BU CRA CARAMURU JUL/2029', 800),
    tx('2026-12-07', 'RENDIMENTO FUNDO FECHADO BALCÃO BGR GALPOES', 345.37),
    tx('2026-11-16', 'Pgto Juros 760199 | NTN-B - MAI/2033', 1200),
    tx('2026-09-30', 'RESGATE ARX FUJI', 100000),
    tx('2026-06-01', 'Rendimento automático', 0.3),
  ];
  const r = receivedByInvestment([caramuruA, caramuruB, bgr, ntnb, fuji], txs);

  it('liga pelo código e divide entre posições do mesmo título', () => {
    expect(r.get('CRA CARAMURU A')!.interest).toBeCloseTo(300);
    expect(r.get('CRA CARAMURU A')!.amortization).toBeCloseTo(600);
    expect(r.get('CRA CARAMURU B')!.interest).toBeCloseTo(100);
  });
  it('liga rendimento de fundo pelo nome e cupom do Tesouro pelo vencimento', () => {
    expect(r.get(bgr.id)!.interest).toBeCloseTo(345.37);
    expect(r.get(ntnb.id)!.interest).toBe(1200);
  });
  it('resgate não conta como rendimento', () => {
    expect(r.get(fuji.id)!.interest + r.get(fuji.id)!.amortization).toBe(0);
  });
  it('ganho soma o recebido e, com extrato completo, compara com o CDI', () => {
    const model = buildModel({ investments: [caramuruA, caramuruB], recentTransactions: txs, rates: { cdi: 14, ipca: 4.5 } }, 'mercado', '2026-12-12');
    const m = assetMetrics(model.byId.get(caramuruA.id)!, model, [['2025-12-05', 1], ['2026-12-12', 1.12]]);
    // Amortização não soma (já sai do aplicado); só os juros de 300.
    expect(m.gain).toBeCloseTo(300);
    expect(m.cdiNote).toBeNull();
    expect(m.pctOfCdi).toBeCloseTo((300 / 3000) * 100 / 12 * 100, 0);
  });
});

import { benchmark } from './benchmark';
import { buildModel } from './model';
describe('desempenho com aluguéis e juros', () => {
  it('FII comprado depois do início do extrato entra, com os rendimentos somados', () => {
    const fii = inv({ name: 'BGR Galpões Feeder FII', assetClass: 'FIIs', balance: 50500, amountOriginal: 49000, purchaseDate: '2026-03-06' });
    const old = inv({ name: 'CRA ANTIGO', ref: 'CRA0000001', balance: 10000, amountOriginal: 9000, purchaseDate: '2024-01-01' });
    const txs = [tx('2025-12-05', 'x', -1), tx('2026-12-07', 'RENDIMENTO FUNDO FECHADO BALCÃO BGR GALPOES', 3942)];
    const cdi: [string, number][] = [['2020-01-01', 1], ['2026-12-12', 1.6]];
    const ipca: [string, number][] = [['2019-12-31', 1], ['2026-12-31', 1.4]];
    const b = benchmark(buildModel({ investments: [fii, old], recentTransactions: txs, rates: { cdi: 14, ipca: 4.5 } }, 'mercado', '2026-12-12'), cdi, ipca);
    expect(b.assets.map((a) => a.id)).toEqual([fii.id]);
    expect(b.assets[0].value).toBeCloseTo(50500 + 3942);
    expect(b.excluded[0].reason).toMatch(/comprada antes do extrato|histórico do CDI/);
  });
});

describe('base única: trocar o modo troca tudo junto', () => {
  it('valor, ganho, totais e taxa esperada acompanham a escolha', () => {
    const cdb = inv({ name: 'CDB C6 BANK', rateType: 'CDI', rate: 110, balance: 9500, gross: 9800, amountOriginal: 9000, purchaseDate: '2025-06-01', dueDate: '2029-06-01' });
    const data = { investments: [cdb], recentTransactions: [], rates: { cdi: 14, ipca: 4.5 } };
    const mkt = buildModel(data, 'mercado', '2026-12-12');
    const crv = buildModel(data, 'curva', '2026-12-12');
    const a = mkt.byId.get(cdb.id)!;
    const b = crv.byId.get(cdb.id)!;
    expect(a.value).toBe(9500);
    expect(b.value).toBe(b.curve);
    expect(a.gain).toBeCloseTo(9800 - 9000);
    expect(b.gain).toBeCloseTo(b.curve - 9000);
    expect(mkt.invested.value).toBe(mkt.invested.market);
    expect(crv.invested.value).toBe(crv.invested.curve);
    expect(crv.curveDelta).toBeCloseTo(mkt.curveDelta);
    expect(b.curve).toBeGreaterThan(9500);
    // Comprado abaixo da curva: a mercado, quem leva até o vencimento ganha mais que a taxa contratada.
    expect(a.expectedRate!).toBeGreaterThan(b.expectedRate!);
  });
});

describe('custo pago e curva depois dos cupons', () => {
  it('usa o débito da compra como custo e recomeça a curva no último pagamento', () => {
    const lar = inv({ name: 'CRA LAR MAR/2031', ref: 'CRA026001JL', rateType: 'CDI', rate: 106.5, balance: 18421.45, gross: 18421.45, amountOriginal: 19139.97, purchaseDate: '2026-05-27', dueDate: '2031-03-17' });
    const txs = [
      tx('2025-12-05', 'x', -1),
      tx('2026-05-27', 'COMPRA CRA026001JL CRA LAR', -19226.88),
      tx('2026-10-15', 'Pgto Juros CRA026001JL CRA LAR', 217.7),
      tx('2026-11-16', 'Pgto Juros CRA026001JL CRA LAR', 216.98),
    ];
    const m = buildModel({ investments: [lar], recentTransactions: txs, rates: { cdi: 14, ipca: 4.5 } }, 'curva', '2026-12-13');
    const p = m.byId.get(lar.id)!;
    expect(p.cost).toBeCloseTo(19226.88);
    const rate = ((1 + ((1.14 ** (1 / 252) - 1) * 106.5) / 100) ** 252 - 1) * 100;
    expect(p.curve).toBeCloseTo(19139.97 * (1 + rate / 100) ** (27 / 365), 1);
    expect(p.gain).toBeCloseTo(p.curve + 434.68 - 19226.88, 1);
  });
});

describe('desempenho de agora em diante', () => {
  it('sem data de compra, mede desde o primeiro registro do app (depois de 30 dias)', () => {
    const jpm = inv({ name: 'JPM Global High Yield', assetClass: 'Exterior', currency: 'USD', balance: 123_000 });
    const base = { investments: [jpm], recentTransactions: [tx('2025-12-05', 'x', -1)], rates: { cdi: 14, ipca: 4.5 } };
    const early = buildModel({ ...base, firstSeen: { [jpm.id]: { date: '2026-12-01', balance: 121_000, gross: null } } }, 'mercado', '2026-12-13');
    expect(early.byId.get(jpm.id)!.track).toBeNull();
    expect(early.byId.get(jpm.id)!.trackMissing).toMatch(/acompanha desde 01\/12\/2026/);
    const later = buildModel({ ...base, firstSeen: { [jpm.id]: { date: '2026-11-01', balance: 121_000, gross: null } } }, 'mercado', '2026-12-13');
    expect(later.byId.get(jpm.id)!.track).toEqual({ applied: 121_000, since: '2026-11-01', value: 123_000, basis: 'acompanhado' });
  });
});
