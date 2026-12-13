import { describe, expect, it } from 'vitest';
import { parseAnbimaDebentures, parseInfoMoney, parseTesouro, refreshRadar } from './radar';
import { parseRateText, radarMetrics, type RadarItem } from '../shared/radar';
import { openDb } from './db';

const DEB = [
  'ANBIMA - Taxas Indicativas de Debêntures',
  'Código@Nome@Repac./Venc.@Índice/Correção@Taxa de Compra@Taxa de Venda@Taxa Indicativa@Desvio Padrão@Intervalo Indicativo Mínimo@Intervalo Indicativo Máximo@PU@% PU Par / % VNE@Duration@% Reune@Referência NTN-B',
  'AALM12@AURA ALMAS MINERACAO (*)@02/10/2030@DI + 1,6%@1,0191@0,7577@0,8781@0,05@0,7@1,1@1041,356131@101,3793@485,08@5@',
  'ACOV15@ACO VERDE DO BRASIL@10/06/2032@DI + 1,1%@2@1,65@1,8004@0,1@1,5@2,1@1000@100@900@@',
  'XPTO11@EMPRESA IPCA S.A. (*)@15/05/2035@IPCA + 6,5%@7,1@6,9@7,0123@0,1@6,8@7,2@1200@98@1500@@15/05/2035',
  'PCTD11@EMPRESA PCT@15/05/2029@107% do DI@108@107@107,5@0,1@107@108@1000@100@600@@',
  'RUIM11@EMPRESA RUIM@15/05/2029@DI + 3%@N/D@N/D@N/D@@@@@@@@',
].join('\n');

const IM = `<html><body><article>
<p>CDBs prefixados pagam até 14,70% a.a. para mais de 12 meses. LCIs contam com taxas prefixadas de até 10,600% em 12 meses.</p>
<p><strong>CDB BANCO XP</strong><br>Taxa: IPCA+ 7,400%<br>Vencimento: dezembro/2031</p>
<p><strong>LCA RABOBANK</strong><br>Taxa: 86,15% do CDI<br>Vencimento: dezembro/2029</p>
<p><strong>CDB OMNI</strong><br>Taxa: 106,5% do CDI<br>Vencimento: dezembro/2029</p>
</article></body></html>`;

describe('radar: leitura das fontes', () => {
  it('lê o Tesouro Direto', () => {
    const items = parseTesouro({
      TesouroLegado: [
        { treasuryBondName: 'Tesouro Selic 2031', investmentProfitabilityIndexerName: 'SELIC + 0,1121%', investmentBondMinimumValue: 204.05, maturityDate: '2031-03-01T00:00:00', lastMarketPricingDate: '2026-12-11T18:00:00' },
        { treasuryBondName: 'Tesouro Prefixado 2032', investmentProfitabilityIndexerName: '14,31%', maturityDate: '2032-01-01T00:00:00' },
        { treasuryBondName: 'Tesouro IPCA+ 2040', investmentProfitabilityIndexerName: 'IPCA + 7,16%', maturityDate: '2040-08-15T00:00:00' },
        { treasuryBondName: 'Tesouro IPCA+ 2029', investmentProfitabilityIndexerName: '', maturityDate: '2029-05-15T00:00:00' },
      ],
    });
    expect(items.map((i) => [i.kind, i.basis, i.rate, i.maturity])).toEqual([
      ['Tesouro Selic', 'cdi_plus', 0.1121, '2031-03-01'],
      ['Tesouro Prefixado', 'pre', 14.31, '2032-01-01'],
      ['Tesouro IPCA+', 'ipca', 7.16, '2040-08-15'],
    ]);
    expect(items[0].asOf).toBe('2026-12-11');
  });

  it('lê as debêntures da ANBIMA (incentivadas isentas, sem as que não têm taxa)', () => {
    const items = parseAnbimaDebentures(DEB, '2026-12-11');
    expect(items.map((i) => [i.code, i.kind, i.basis, i.rate, i.taxFree])).toEqual([
      ['AALM12', 'Debênture incentivada', 'cdi_plus', 0.8781, true],
      ['ACOV15', 'Debênture', 'cdi_plus', 1.8004, false],
      ['XPTO11', 'Debênture incentivada', 'ipca', 7.0123, true],
      ['PCTD11', 'Debênture', 'cdi_pct', 107.5, false],
    ]);
    expect(items[0].issuer).toBe('Aura Almas Mineracao');
    expect(items[0].maturity).toBe('2030-10-02');
  });

  it('lê as ofertas e o resumo do Renda Fixa Hoje', () => {
    const { items, highlights } = parseInfoMoney(IM, '2026-12-11');
    expect(items.map((i) => [i.kind, i.issuer, i.basis, i.rate, i.maturity, i.taxFree])).toEqual([
      ['CDB', 'Banco XP', 'ipca', 7.4, '2031-12-15', false],
      ['LCA', 'Rabobank', 'cdi_pct', 86.15, '2029-12-15', true],
      ['CDB', 'Omni', 'cdi_pct', 106.5, '2029-12-15', false],
    ]);
    expect(highlights.length).toBe(2);
  });

  it('entende as formas de escrever a taxa', () => {
    expect(parseRateText('105% do CDI')).toEqual({ basis: 'cdi_pct', rate: 105 });
    expect(parseRateText('CDI + 1,2%')).toEqual({ basis: 'cdi_plus', rate: 1.2 });
    expect(parseRateText('IPCA+ 7,400%')).toEqual({ basis: 'ipca', rate: 7.4 });
    expect(parseRateText('14,350% a.a.')).toEqual({ basis: 'pre', rate: 14.35 });
    expect(parseRateText('IPC-A + 7,400%')).toEqual({ basis: 'ipca', rate: 7.4 });
  });
});

describe('radar: régua comum', () => {
  const base: RadarItem = { id: 'x', group: 'Bancários', kind: 'CDB', name: 'CDB', issuer: 'X', basis: 'cdi_pct', rate: 100, rateText: '', maturity: '2029-12-13', taxFree: false, source: 's', asOf: '' };
  it('CDB a 100% do CDI rende o CDI bruto e 85% dele líquido acima de 2 anos', () => {
    const m = radarMetrics(base, 14, 5, '2026-12-13');
    expect(m.gross).toBeCloseTo(14);
    expect(m.net).toBeCloseTo(11.9);
    expect(m.pctCdi).toBeCloseTo(100);
    expect(m.term).toBe('medio');
  });
  it('isento: líquido = bruto e equivalente bruto maior', () => {
    const m = radarMetrics({ ...base, kind: 'LCA', taxFree: true, rate: 85 }, 14, 5, '2026-12-13');
    expect(m.net).toBeCloseTo(11.9);
    expect(m.pctCdi).toBeCloseTo(100);
  });
  it('IPCA+ compõe com a inflação esperada; Tesouro desconta custódia', () => {
    const m = radarMetrics({ ...base, group: 'Tesouro', kind: 'Tesouro IPCA+', basis: 'ipca', rate: 7 }, 14, 5, '2026-12-13');
    expect(m.gross).toBeCloseTo(12.35);
    expect(m.net).toBeCloseTo((12.35 - 0.2) * 0.85);
  });
});

describe('radar: atualização', () => {
  it('junta as fontes e guarda; fonte que falha fica marcada', async () => {
    const db = openDb(':memory:');
    const fetcher = async (url: string) => {
      if (url.includes('tesourodireto')) return new Response(JSON.stringify({ TesouroLegado: [{ treasuryBondName: 'Tesouro Prefixado 2029', investmentProfitabilityIndexerName: '13,80%', maturityDate: '2029-01-01T00:00:00' }] }));
      if (url.includes('db261211')) return new Response(new TextEncoder().encode(DEB));
      return new Response('', { status: 404 });
    };
    const r = await refreshRadar(db, fetcher, '2026-12-13', true);
    expect(r.items.filter((i) => i.group === 'Tesouro')).toHaveLength(1);
    expect(r.items.filter((i) => i.group === 'Crédito privado')).toHaveLength(4);
    expect(r.sources.map((s) => s.ok)).toEqual([true, true, false]);
    expect(r.sources[1].asOf).toBe('2026-12-11');
  });
});
