import { describe, expect, it } from 'vitest';
import { openFinanceEndpoints, openFinanceTerm, parseAnbimaDebentures, parseInfoMoney, parseOpenFinance, parseTesouro, refreshRadar, setRadarScorer, shortIssuer } from './radar';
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
    expect(r.sources.map((s) => s.ok)).toEqual([true, true, false, false]);
    expect(r.sources[1].asOf).toBe('2026-12-11');
  });
});

const ofRow = (type: string, indexer: string, prices: [number, number][], period: string, extra: Record<string, unknown> = {}) => ({
  issuerInstitutionCnpjNumber: '11285104000106',
  issuerInstitutionName: 'NEON FINANCEIRA - CREDITO, FINANCIAMENTO E INVESTIMENTO S.A',
  investmentType: type,
  index: { indexer, issueRemunerationRate: { prices: prices.map(([value, operationRate], k) => ({ interval: `${k + 1}_FAIXA`, value: String(value), operationRate: String(operationRate) })), minimum: '0.000100', maximum: '4.000000' } },
  investmentConditions: { minimumAmount: '100.00', expirationPeriod: period },
  targetAudience: 'PESSOA_NATURAL',
  ...extra,
});

describe('radar: Open Finance', () => {
  it('lista um endpoint por URL, com o nome de pessoa física', () => {
    const dir = [
      { OrganisationName: 'ITAU UNIBANCO S.A.', Status: 'Active', AuthorisationServers: [
        { CustomerFriendlyName: 'Íon', ApiResources: [{ ApiFamilyType: 'opendata-investments_bank-fixed-incomes', ApiDiscoveryEndpoints: [{ ApiEndpoint: 'https://api.itau/x/bank-fixed-incomes' }] }] },
        { CustomerFriendlyName: 'Itaú', ApiResources: [{ ApiFamilyType: 'opendata-investments_bank-fixed-incomes', ApiDiscoveryEndpoints: [{ ApiEndpoint: 'https://api.itau/x/bank-fixed-incomes' }] }] },
        { CustomerFriendlyName: 'Itaú Empresas', ApiResources: [{ ApiFamilyType: 'opendata-investments_bank-fixed-incomes', ApiDiscoveryEndpoints: [{ ApiEndpoint: 'https://api.itau/pj/bank-fixed-incomes' }] }] },
      ] },
      { OrganisationName: 'Outro', Status: 'Active', AuthorisationServers: [{ CustomerFriendlyName: 'Outro', ApiResources: [{ ApiFamilyType: 'opendata-loans_personal-loans', ApiDiscoveryEndpoints: [{ ApiEndpoint: 'https://outro/loans' }] }] }] },
    ];
    expect(openFinanceEndpoints(dir)).toEqual([{ name: 'Itaú', url: 'https://api.itau/x/bank-fixed-incomes' }]);
  });

  it('traduz as faixas de prazo', () => {
    expect(openFinanceTerm('1_360')).toEqual({ days: 360, label: 'até 1 ano' });
    expect(openFinanceTerm('361_1080')).toEqual({ days: 1080, label: '1 a 3 anos' });
    expect(openFinanceTerm('1081+')).toEqual({ days: 1446, label: 'mais de 3 anos' });
    expect(openFinanceTerm('xx')).toBeNull();
  });

  it('encurta o nome do emissor', () => {
    expect(shortIssuer('Neon Financeira - Credito, Financiamento e Investimento S.A')).toBe('Neon Financeira');
    expect(shortIssuer('China Construction Bank (Brasil) Bco Multiplo S.A.')).toBe('China Construction Bank (Brasil)');
    expect(shortIssuer('Bco do Brasil S.A.')).toBe('Banco do Brasil');
  });

  it('usa a taxa mais praticada, junta linhas iguais e descarta o implausível', () => {
    const items = parseOpenFinance([
      ofRow('CDB', 'CDI', [[1.0, 0.2], [1.05, 0.7], [1.1, 0.1]], '361_1080'),
      ofRow('CDB', 'CDI', [[1.08, 1]], '361_1080', { investmentConditions: { minimumAmount: '50', expirationPeriod: '361_1080' } }),
      ofRow('LCA', 'PRE_FIXADO', [[0.112, 1], [0, 0]], '1081+'),
      ofRow('LCI', 'IPCA', [[0.062, 0.1], [0.069, 0.9]], '1_360'),
      ofRow('CDB', 'CDI', [[0.001, 1]], '1_360'), // 0,1% do CDI: erro de unidade
      ofRow('CDB', 'CDI', [[1.0, 1]], '1_360', { targetAudience: 'PESSOA_JURIDICA' }),
      ofRow('CDB', 'OUTROS', [[1.0, 1]], '1_360'),
    ], 'Neon', '2026-12-16');
    expect(items.map((i) => [i.kind, i.basis, i.rate, i.rateText, i.maturityLabel, i.taxFree])).toEqual([
      ['CDB', 'cdi_pct', 108, '108% do CDI', '1 a 3 anos', false],
      ['LCA', 'pre', 11.2, '11,2% a.a.', 'mais de 3 anos', true],
      ['LCI', 'ipca', 6.9, 'IPCA + 6,9%', 'até 1 ano', true],
    ]);
    expect(items[0]).toMatchObject({ issuer: 'Neon Financeira', issuerCnpj: '11285104000106', distributor: 'Neon', minInvestment: 50, rateRange: '100% a 110% do CDI', maturity: '2029-11-30', group: 'Bancários' });
  });

  it('entra na atualização, sem duplicar marcas com a mesma prateleira, e passa pelo score', async () => {
    const db = openDb(':memory:');
    const ep = (name: string, url: string) => ({ OrganisationName: name, Status: 'Active', AuthorisationServers: [{ CustomerFriendlyName: name, ApiResources: [{ ApiFamilyType: 'opendata-investments_bank-fixed-incomes', ApiDiscoveryEndpoints: [{ ApiEndpoint: url }] }] }] });
    const shelf = { data: [ofRow('CDB', 'CDI', [[1.05, 1]], '361_1080')], meta: { totalPages: 1 } };
    const fetcher = async (url: string) => {
      if (url.includes('directory')) return new Response(JSON.stringify([ep('BTG Banking', 'https://a/bfi'), ep('BTG Investimentos', 'https://b/bfi'), ep('Caído', 'https://c/bfi')]));
      if (url.startsWith('https://a/') || url.startsWith('https://b/')) return new Response(JSON.stringify(shelf));
      return new Response('', { status: 500 });
    };
    setRadarScorer((i) => ({ value: i.kind === 'CDB' ? 80 : 50 }));
    try {
      const r = await refreshRadar(db, fetcher, '2026-12-16', true);
      const of = r.items.filter((i) => i.source === 'Open Finance (dados abertos)');
      expect(of).toHaveLength(1);
      expect(of[0].distributor).toBe('BTG Banking / BTG Investimentos');
      expect(of[0].score).toEqual({ value: 80 });
      const src = r.sources.find((s) => s.url.includes('directory'))!;
      expect(src).toMatchObject({ ok: true, count: 1, error: 'sem resposta: Caído' });
    } finally {
      setRadarScorer(null);
    }
  });
});
