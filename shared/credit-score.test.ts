import { describe, expect, it } from 'vitest';
import { combine, creditOf, marketPd, normalizeRating, pdToScore, scoreIssuer, scoreRadarItem } from './credit-score';
import { CREDIT_ISSUERS } from './credit-issuers';
import { buildModel } from './model';
import type { Investment } from './types';
import type { RadarItem } from './radar';

const inv = (p: Partial<Investment>): Investment => ({
  id: p.name!, source: 'pluggy', institution: 'MeuPluggy', name: '', code: null, assetClass: 'Renda fixa',
  quantity: null, price: null, balance: 1000, updatedAt: '2026-12-16', ...p,
});
const today = '2026-12-16';

describe('régua do score', () => {
  it('lê ratings das três agências nas duas escalas', () => {
    expect(normalizeRating('brAA-')).toBe('AA-');
    expect(normalizeRating('AA(bra)')).toBe('AA');
    expect(normalizeRating('A+.br')).toBe('A+');
    expect(normalizeRating('Ba1')).toBe('BB+');
    expect(normalizeRating('B1')).toBe('B+');
  });
  it('calibração: brAAA/BB ≈ 85, B ≈ 57, CCC ≈ 20, calote = 0', () => {
    expect(pdToScore(0.0056)).toBe(85);
    expect(pdToScore(0.0293)).toBe(57);
    expect(pdToScore(0.2612)).toBe(20);
    expect(pdToScore(1)).toBe(0);
    expect(pdToScore(0.00001)).toBe(95);
  });
  it('é monotônica: mais chance de calote, score menor', () => {
    let last = 101;
    for (const pd of [0.0001, 0.001, 0.005, 0.01, 0.03, 0.1, 0.3, 0.6, 1]) {
      const s = pdToScore(pd);
      expect(s).toBeLessThanOrEqual(last);
      last = s;
    }
  });
  it('duas notas vale a pior; três, a mediana', () => {
    expect(combine([0.01, 0.02])).toBe(0.02);
    expect(combine([0.01, 0.05, 0.02])).toBe(0.02);
  });
  it('spread abaixo do prêmio de liquidez não vira chance de calote negativa', () => {
    expect(marketPd(0)).toBeGreaterThan(0);
    expect(marketPd(7.5)).toBeCloseTo(0.1, 5);
  });
});

describe('emissores', () => {
  it('todo emissor tem fonte ou motivo, data e confiança', () => {
    for (const i of CREDIT_ISSUERS) {
      expect(i.asOf).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(i.ratings.length + (i.shadow ? 1 : 0) + (i.kind === 'soberano' ? 1 : 0)).toBeGreaterThan(0);
    }
  });
  it('CRI/CRA usam o devedor pelo código, não a securitizadora', () => {
    const c = creditOf(inv({ name: 'CRA - ECO SECURITIZADORA DE DIREITOS CREDITORIOS DO AGRONEGOCIO SA', ref: 'CRA024009Q5', dueDate: '2039-10-17' }), today);
    expect(c && c.value !== null && c.issuerId).toBe('mbrf');
    const v = creditOf(inv({ name: 'CRI - VIRGO COMPANHIA DE SECURITIZACAO', ref: '24D2688432' }), today);
    expect(v && v.value !== null && v.issuerId).toBe('patrimar');
  });
  it('devedor não identificado fica sem score e diz o motivo', () => {
    const c = creditOf(inv({ name: 'CRI - TRUE ADMINISTRADORA FIDUCIARIA DE GARANTIAS LTDA', ref: '21K0914380' }), today);
    expect(c?.value).toBeNull();
    const d = creditOf(inv({ name: 'CRI - VIRGO COMPANHIA DE SECURITIZACAO', ref: 'XYZ' }), today);
    expect(d?.value).toBeNull();
  });
  it('ações, FII, multimercado e ouro não recebem score', () => {
    expect(creditOf(inv({ name: 'BGR Galpões Logísticos I Feeder FII', assetClass: 'Fundos' }), today)).toBeNull();
    expect(creditOf(inv({ name: 'Kapitalo K10 Advisory FIF em Cotas de FIM', assetClass: 'Fundos' }), today)).toBeNull();
    expect(creditOf(inv({ name: 'SPDR Gold Shares' }), today)).toBeNull();
    // "Participações" não é "ações"
    const m = creditOf(inv({ name: 'DEBENTURES - MOVIDA PARTICIPACOES S.A.', ref: 'MOVI37' }), today);
    expect(m?.value).not.toBeNull();
  });
  it('Tesouro é 100 e emissores com fato grave ficam no fundo da régua', () => {
    expect(creditOf(inv({ name: 'NTN-B MAI/2033 (Tesouro IPCA+)' }), today)?.value).toBe(100);
    expect(scoreIssuer({ name: 'CDB - BANCO DIGIMAIS S.A.' })!.value).toBeLessThanOrEqual(25);
    expect(scoreIssuer({ name: 'Recovery GPA/CBD II FIM CP RL' })!.value).toBeLessThanOrEqual(20);
  });
  it('chance até o vencimento cresce com o prazo', () => {
    const a = creditOf(inv({ name: 'CDB - BANCO PINE S/A', dueDate: '2027-06-08' }), today);
    const b = creditOf(inv({ name: 'CDB - BANCO PINE S/A', dueDate: '2029-08-13' }), today);
    if (!a || !b || a.value === null || b.value === null) throw new Error('sem score');
    expect(b.pdToMaturity!).toBeGreaterThan(a.pdToMaturity!);
  });
});

describe('base única', () => {
  it('buildModel leva o score a cada posição e soma o FGC por banco', () => {
    const all = [
      inv({ id: 'a', name: 'CDB - BANCO C6 S.A.', balance: 200_000 }),
      inv({ id: 'b', name: 'CDB - BANCO C6 S.A.', balance: 100_000 }),
      inv({ id: 'c', name: 'CDB - PICPAY BANK', balance: 10_000 }),
    ];
    const m = buildModel({ investments: all, recentTransactions: [], rates: { cdi: 14, ipca: 4.5 } }, 'mercado', today);
    expect(m.byId.get('a')!.credit?.value).toBeGreaterThan(0);
    expect(m.byId.get('a')!.fgc).toEqual({ issuerTotal: 300_000, overLimit: true });
    expect(m.byId.get('c')!.fgc?.overLimit).toBe(false);
  });
  it('o radar usa a mesma função (por CNPJ ou nome)', () => {
    const item = { group: 'Bancários', issuer: 'Banco Agibank', issuerCnpj: '10664513000150' } as RadarItem;
    expect(scoreRadarItem(item)?.value).toBe(scoreIssuer({ name: 'Agibank' })!.value);
    expect(scoreRadarItem({ group: 'Tesouro', issuer: 'Tesouro' } as RadarItem)?.value).toBe(100);
    expect(scoreRadarItem({ group: 'Bancários', issuer: 'Banco Desconhecido XYZ' } as RadarItem)).toBeNull();
  });
});
