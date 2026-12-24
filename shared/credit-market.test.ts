import { describe, expect, it } from 'vitest';
import { buildCreditMarket, marketFor, marketObsPd } from './credit-market';
import { creditOf, scoreIssuer, scoreRadarItem } from './credit-score';
import type { RadarItem } from './radar';

const deb = (issuer: string, code: string, rate: number, over: Partial<RadarItem> = {}): RadarItem => ({
  id: `deb:${code}`, group: 'Crédito privado', kind: 'Debênture', name: `${code} · ${issuer}`, issuer, code, basis: 'cdi_plus', rate,
  rateText: `CDI + ${rate}%`, maturity: '2030-01-01', taxFree: false, duration: 500, source: 'ANBIMA (mercado secundário)', asOf: '2026-12-15', ...over,
});
const cdb = (issuer: string, cnpj: string, pct: number): RadarItem => ({
  id: `of:${issuer}:${pct}`, group: 'Bancários', kind: 'CDB', name: `CDB ${issuer}`, issuer, issuerCnpj: cnpj, basis: 'cdi_pct', rate: pct,
  rateText: `${pct}% do CDI`, maturity: '2028-06-01', taxFree: false, source: 'Open Finance (dados abertos)', asOf: '2026-12-16',
});
// Dez emissores sólidos pagando perto de CDI + 0,5% e um pagando CDI + 6%.
const items = [
  ...Array.from({ length: 10 }, (_, k) => deb(`Sólida ${k} S.A.`, `SOL${k}11`, 0.5 + k * 0.05)),
  deb('Arriscada Nova S.A.', 'ARRI11', 6),
  ...Array.from({ length: 10 }, (_, k) => cdb(`Banco Grande ${k}`, `1111111${k}000100`, 100 + k)),
  cdb('Banco Pequeno Novo', '99999999000199', 130),
];
const m = buildCreditMarket(items, 14, '2026-12-16');

describe('sinal de mercado automático', () => {
  it('mede quanto cada emissor paga acima dos pares e vira chance de calote', () => {
    expect(marketFor(m, { code: 'ARRI11' })!.excess).toBeGreaterThan(5);
    expect(marketFor(m, { code: 'SOL011' })!.excess).toBeLessThan(0.1);
    expect(marketObsPd(0)).toBe(0.003);
    expect(marketObsPd(6.6)).toBeCloseTo(0.1, 5);
  });
  it('emissor novo sem pesquisa recebe nota estimada pela taxa, com teto 75', () => {
    const novo = scoreRadarItem(items.find((i) => i.code === 'ARRI11')!, m)!;
    const solido = scoreRadarItem(items[0], m)!;
    expect(novo.label).toMatch(/estimado pela taxa/);
    expect(novo.value).toBeLessThan(50);
    expect(solido.value).toBe(75);
    // CDB de banco novo: o banco sai arriscado, mas o produto tem FGC e fica no topo da régua (risco 5).
    const banco = scoreRadarItem(items[items.length - 1], m)!;
    expect(banco.value).toBe(95);
    expect(Number(banco.label!.match(/banco: risco (\d+)/)![1])).toBeGreaterThan(100 - solido.value);
  });
  it('sem o sinal do dia, emissor desconhecido continua sem nota', () => {
    expect(scoreRadarItem(items[10])).toBeNull();
  });
  it('papel novo na carteira negociado na ANBIMA sai estimado; sem taxa, entra na fila com o motivo', () => {
    const c = creditOf({ name: 'DEBENTURES - ARRISCADA NOVA S.A.', assetClass: 'Renda fixa', code: 'ARRI11', dueDate: '2030-01-01' }, '2026-12-16', m)!;
    expect(c.value).not.toBeNull();
    expect(c).toMatchObject({ method: 'mercado', confidence: 'baixa' });
    const sem = creditOf({ name: 'CDB BANCO DESCONHECIDO', assetClass: 'Renda fixa', code: null, dueDate: '2028-01-01' }, '2026-12-16', m)!;
    expect(sem).toMatchObject({ value: null });
  });
  it('emissor pesquisado usa a taxa ANBIMA do dia quando ela existe', () => {
    const market = buildCreditMarket([...items, deb('Localiza Rent a Car S.A.', 'RENT99', 4)], 14, '2026-12-16');
    const before = scoreIssuer({ name: 'Localiza' })!;
    const after = scoreIssuer({ name: 'Localiza' }, market)!;
    expect(after.method).toBe('pesquisa');
    expect(after.value).toBeLessThan(before.value);
  });
  it('régua única do produto: FGC protege até R$ 250 mil; acima disso vale o risco do banco; empresa não tem FGC', async () => {
    const { productRisk } = await import('./credit-score');
    expect(productRisk(20, 0.26, { issuerTotal: 66_000 }).risk).toBe(5); // Digimais dentro do FGC
    const c6 = productRisk(70, 0.014, { issuerTotal: 362_000 });
    expect(c6.risk).toBeGreaterThan(5);
    expect(c6.risk).toBeLessThan(c6.issuerRisk);
    expect(productRisk(75, 0.011, null).risk).toBe(25); // debênture: risco do emissor
    expect(productRisk(100, 0, null, true).risk).toBe(0);
  });
  it('casa banco pela raiz do CNPJ (variações de nome e de filial)', () => {
    expect(scoreIssuer({ name: 'Btgp', cnpj: '59281253000123' })?.issuerId).toBe('btg');
    expect(scoreIssuer({ name: 'ABC', cnpj: '28195667000999' })?.issuerId).toBe('abc');
    expect(scoreIssuer({ name: 'Nu Pagamentos', cnpj: '18236120000158' })?.value).toBeGreaterThanOrEqual(85);
  });
});
