import { describe, expect, it } from 'vitest';
import { indexerOf, subclassOf } from './subclass';
import type { Investment } from './types';

const inv = (p: Partial<Investment>): Investment => ({
  id: p.name!, source: 'pluggy', institution: 'XP', name: '', code: null, assetClass: 'Renda fixa',
  quantity: null, price: null, balance: 0, updatedAt: '2026-12-13', ...p,
});

describe('tipo e indexador de cada aplicação', () => {
  it('renda fixa por tipo', () => {
    expect(subclassOf(inv({ name: 'CDB C6 BANK - MAR/2029' }))).toBe('Bancários com FGC');
    expect(subclassOf(inv({ name: 'LCA BANCO PINE' }))).toBe('Bancários com FGC');
    expect(subclassOf(inv({ name: 'CRI TRUE MRV SET/2032' }))).toBe('CRI');
    expect(subclassOf(inv({ name: 'CRA ECO MARFRIG OUT/2039' }))).toBe('CRA');
    expect(subclassOf(inv({ name: 'DEB VAMOS' }))).toBe('Debêntures');
    expect(subclassOf(inv({ name: 'VBRR11' }))).toBe('Debêntures');
    expect(subclassOf(inv({ name: 'Ideale Morato', institution: 'Inco' }))).toBe('Crowdfunding imobiliário');
  });
  it('fundos por estratégia e exterior pelo que é', () => {
    expect(subclassOf(inv({ name: 'ARX Fuji FIC FIM CP', assetClass: 'Fundos' }))).toBe('Crédito privado');
    expect(subclassOf(inv({ name: 'Kapitalo K10 FIC FIM', assetClass: 'Fundos' }))).toBe('Multimercado');
    expect(subclassOf(inv({ name: 'BGR Galpões Feeder FII', assetClass: 'Fundos' }))).toBe('Imobiliário (FII)');
    expect(subclassOf(inv({ name: 'AZ-AXS FIP', assetClass: 'Fundos' }))).toBe('Participações (FIP)');
    expect(subclassOf(inv({ name: 'Recovery GPA/CBD II', assetClass: 'Fundos' }))).toBe('Direitos creditórios (FIDC)');
    expect(subclassOf(inv({ name: 'Klabin SA', assetClass: 'Exterior', currency: 'USD', dueDate: '2029-04-03' }))).toBe('Bonds');
    expect(subclassOf(inv({ name: 'SPDR Gold', code: 'GLD', assetClass: 'Exterior', currency: 'USD' }))).toBe('ETFs');
    expect(subclassOf(inv({ name: 'Caixa (US$)', assetClass: 'Exterior', currency: 'USD' }))).toBe('Caixa em dólar');
    expect(subclassOf(inv({ name: 'JP Morgan Global High Yield Bond (A)', assetClass: 'Exterior', currency: 'USD' }))).toBe('Fundos no exterior');
  });
  it('indexador', () => {
    expect(indexerOf(inv({ name: 'CDB', rateType: 'CDI', rate: 110 }))).toBe('Pós-fixado (CDI)');
    expect(indexerOf(inv({ name: 'CRA', rateType: 'IPCA', fixedRate: 7 }))).toBe('Inflação (IPCA+)');
    expect(indexerOf(inv({ name: 'CDB PRE', rateType: 'PRE_FIXADO', fixedRate: 14 }))).toBe('Prefixado');
    expect(indexerOf(inv({ name: 'CRA MINERVA', fixedRate: 11.81 }))).toBe('Prefixado');
    expect(indexerOf(inv({ name: 'Tesouro IPCA+ 2033', assetClass: 'Tesouro Direto' }))).toBe('Inflação (IPCA+)');
    expect(indexerOf(inv({ name: 'Fundo', assetClass: 'Fundos' }))).toBeNull();
  });
});

import { sacSchedule } from './loans';
describe('projeção do financiamento (SAC)', () => {
  it('amortização fixa, parcela caindo e saldo zerando no fim', () => {
    const rows = sacSchedule({ id: 'x', source: 'manual', institution: 'Caixa', name: 'F', outstanding: 236587.48, installment: 2496.03, remainingInstallments: 314, annualRate: null }, '2026-12')!;
    expect(rows).toHaveLength(314);
    expect(rows[0].payment).toBeCloseTo(2496.03, 2);
    expect(rows[11].payment).toBeCloseTo(2434.98, 1);
    expect(rows[313].balanceAfter).toBeCloseTo(0, 6);
    expect(rows[313].month).toBe('2053-01');
  });
});
