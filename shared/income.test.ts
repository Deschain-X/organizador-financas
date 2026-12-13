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
    const m = assetMetrics(caramuruA, [caramuruA], [['2025-12-05', 1], ['2026-12-12', 1.12]], '2026-12-12', r.get(caramuruA.id));
    // Amortização não soma (já sai do aplicado); só os juros de 300.
    expect(m.gain).toBeCloseTo(300);
    expect(m.cdiNote).toBeNull();
    expect(m.pctOfCdi).toBeCloseTo((300 / 3000) * 100 / 12 * 100, 0);
  });
});
