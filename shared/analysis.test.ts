import { describe, expect, it } from 'vitest';
import { allocation, findRecurring, netWorth, netWorthByBank, bankLabel, splitContribution, suggestions, categoryReport, addMonths, spendByCategory, monthTotals } from './analysis';
import { assetClassFromPluggy, assetClassFromTicker, categorize } from './categorize';
import type { Account, Investment, Liability, Transaction } from './types';

let n = 0;
const tx = (date: string, description: string, amount: number): Transaction => ({
  id: String(n++),
  accountId: 'a',
  date,
  description,
  amount,
  category: categorize(description, amount),
  source: 'manual',
});
const inv = (name: string, assetClass: Investment['assetClass'], balance: number, code: string | null = null): Investment => ({
  id: name,
  source: 'manual',
  institution: 'XP',
  name,
  code,
  assetClass,
  quantity: null,
  price: null,
  balance,
  updatedAt: '',
});
const acc = (kind: Account['kind'], balance: number): Account => ({
  id: kind,
  source: 'manual',
  institution: 'Nubank',
  name: kind,
  kind,
  balance,
  updatedAt: '',
});

describe('categorize', () => {
  it('reconhece gastos comuns', () => {
    expect(categorize('IFOOD *RESTAURANTE', -50)).toBe('Restaurantes e delivery');
    expect(categorize('Supermercado Zaffari', -300)).toBe('Mercado');
    expect(categorize('Mercado Livre', -120)).toBe('Compras');
    expect(categorize('CEEE Equatorial energia', -180)).toBe('Contas da casa');
    expect(categorize('Netflix.com', -55.9)).toBe('Assinaturas');
    expect(categorize('Uber *Trip', -23)).toBe('Transporte');
    expect(categorize('Anuidade cartão', -40)).toBe('Tarifas e juros');
    expect(categorize('Prestação financiamento habitacional', -2500)).toBe('Moradia');
    expect(categorize('Pagamento de fatura', -1500)).toBe('Pagamento de fatura');
    // Compras de renda fixa na XP não são gasto
    for (const d of ['COMPRA DEB CELPE CEPEB8', 'COMPRA DEB COELBA CEEBD1', 'COMPRA DEB MOVIDA MOVI37', 'COMPRA NTN-B MAI/2033', 'COMPRA CRI MRV SET/2032', 'Cessão de cotas BGR Galpões Logísticos I Feeder FI', 'COMPRA DEB VERT SECURITIZADORA'])
      expect(categorize(d, -30000)).toBe('Investimentos');
    expect(categorize('Débito automático', -100)).not.toBe('Investimentos');
  });
  it('seguro do carro é Carro; juros de títulos são renda, amortização e resgate não', () => {
    expect(categorize('bradesco', -1200)).toBe('Carro');
    expect(categorize('ONIX DISTRIBUIDORA', -250)).toBe('Carro');
    expect(categorize('Wagner', -150)).toBe('Carro');
    expect(categorize('GROWTH SUPPLEMENTS', -180)).toBe('Mercado');
    expect(categorize('ABASTECEDORA X', -300, 'Utilities')).toBe('Carro');
    expect(categorize('TAKTO*CREMERS', -1119)).toBe('Consultório');
    expect(categorize('CLEANWHEY', -1277)).toBe('Mercado');
    expect(categorize('Pix para MERCADO PAGO', -4450)).toBe('Compras');
    expect(categorize('CINESCAPE', -40)).toBe('Lazer');
    expect(categorize('BLIZZARD ENTERTAINMENT BATTLE.NET', -100)).toBe('Lazer');
    expect(categorize('BATTLE.NET', -100)).toBe('Lazer');
    expect(categorize('UBER *TRIP', -30)).toBe('Transporte');
    expect(categorize('A. MELLO ESPORTES LTDA', -120)).toBe('Esporte');
    expect(categorize('Porto Seguro Auto', -300)).toBe('Carro');
    expect(categorize('JIM.COM RAFAELA PINTO DE PORTO ALEGRE BR (parcela 2/3)', -1500)).toBe('Esporte');
    expect(categorize('Aula de tênis', -200)).toBe('Esporte');
    expect(categorize('Smart Fit mensalidade', -120)).toBe('Esporte');
    expect(categorize('Decathlon', -300)).toBe('Esporte');
    expect(categorize('TICKET SPORTS*MARATONA POA', -180)).toBe('Esporte');
    expect(categorize('Garmin Brasil', -2500)).toBe('Esporte');
    expect(categorize('Pix para GREMIO NAUTICO UNIAO', -13155)).toBe('Esporte');
    expect(categorize('GREMIO NAUTICO UNIAO', -42, 'Hospital clinics', true)).toBe('Restaurantes e delivery');
    for (const d of ['Ticketsports', 'A. MELLO ESPORTES LTDA', 'TOP SPORTS CLUB', 'PROFIT PORTO ALEGRE LT'])
      expect(categorize(d, -150, 'Wellness and fitness')).toBe('Esporte');
    expect(categorize('Loja XYZ', -80, 'Gym and fitness centers')).toBe('Esporte');
    expect(categorize('Pgto Juros 21K0914380 | CRI BEACH PARK - NOV/2028', 150)).toBe('Salário e renda');
    expect(categorize('RENDIMENTO FUNDO FECHADO BALCÃO AZ-AXS', 230)).toBe('Salário e renda');
    expect(categorize('Pgto Amortização 24I1419236 | CRI MRV FLEX', 300)).toBe('Investimentos');
    expect(categorize('RESGATE ARX Fuji FIC de FIF RF CP RL', 240000)).toBe('Investimentos');
    expect(categorize('Juros do rotativo', -80)).toBe('Tarifas e juros');
  });
  it('estorno abate a categoria do gasto original', () => {
    expect(categorize('Estorno Netflix', 55.9)).toBe('Assinaturas');
    expect(categorize('Estorno anuidade', 350, null, true)).toBe('Tarifas e juros');
    expect(categorize('Credito de anuidade', 350)).toBe('Tarifas e juros');
    expect(categorize('Loja XYZ', 80, null, true)).toBe('Outros gastos');
    expect(categorize('Pagamento recebido', 1000, null, true)).toBe('Pagamento de fatura');
    expect(categorize('Rendimento poupança', 10, null, true)).toBe('Outros gastos');
    // anuidade de 350 estornada: gasto líquido zero
    const txs = [tx('2026-11-03', 'Anuidade cartão', -350), { ...tx('2026-11-03', 'Estorno anuidade', 350), category: categorize('Estorno anuidade', 350, null, true) }];
    expect(spendByCategory(txs, '2026-11').get('Tarifas e juros')).toBe(0);
    expect(monthTotals(txs, '2026-11')).toEqual({ income: 0, expenses: 0 });
    expect(suggestions({ today: '2026-11-20', accounts: [], investments: [], liabilities: [], transactions: txs, targets: {}, budgets: {}, referenceRate: 14, reserve: { total: 0, marked: false } }).some((s) => /tarifas/.test(s.title))).toBe(false);
  });
  it('trata entradas como renda e usa a categoria do Pluggy quando não há palavra-chave', () => {
    expect(categorize('Pix recebido Fulano', 55.9)).toBe('Transferências');
    expect(categorize('Loja XYZ', -80, 'Clothing')).toBe('Compras');
    expect(categorize('Loja XYZ', -80)).toBe('Outros gastos');
  });
  it('classifica ativos', () => {
    expect(assetClassFromPluggy('FIXED_INCOME', 'TREASURY')).toBe('Tesouro Direto');
    expect(assetClassFromPluggy('FIXED_INCOME', 'CDB')).toBe('Renda fixa');
    expect(assetClassFromPluggy('EQUITY', 'REAL_ESTATE_FUND')).toBe('FIIs');
    expect(assetClassFromPluggy('MUTUAL_FUND', 'MULTIMARKET_FUND')).toBe('Fundos');
    expect(assetClassFromPluggy('SECURITY', 'RETIREMENT')).toBe('Previdência');
    expect(assetClassFromTicker('PETR4')).toBe('Ações');
    expect(assetClassFromTicker('HGLG11')).toBe('FIIs');
    expect(assetClassFromTicker('IVVB11')).toBe('Exterior');
    expect(assetClassFromTicker('AAPL34')).toBe('Exterior');
  });
});

describe('netWorth', () => {
  it('soma ativos e desconta fatura do cartão e financiamento', () => {
    const loan: Liability = { id: 'l', source: 'manual', institution: 'Caixa', name: 'Financiamento', outstanding: 200000, installment: 2500, remainingInstallments: 300, annualRate: 9 };
    const r = netWorth([acc('conta', 5000), acc('cartao', 1200)], [inv('CDB', 'Renda fixa', 50000)], [loan]);
    expect(r).toEqual({ assets: 55000, liabilities: 201200, netWorth: -146200, cash: 5000, invested: 50000, property: 0 });
    const withHouse = netWorth([acc('conta', 5000), acc('bem', 400000)], [], [loan]);
    expect(withHouse).toMatchObject({ assets: 405000, cash: 5000, property: 400000, netWorth: 205000 });
  });
});

describe('netWorthByBank', () => {
  it('agrupa por onde o dinheiro está, usando a custódia e não o emissor', () => {
    const loan: Liability = { id: 'l', source: 'manual', institution: 'Caixa Econômica Federal', name: 'Financiamento', outstanding: 200000, installment: 2500, remainingInstallments: 300, annualRate: 9 };
    const cdb = { ...inv('CDB Banco Inter', 'Renda fixa', 50000), institution: 'Banco Inter', custody: 'XP', gross: 52000 };
    const nuCaixinha = { ...inv('Caixinha', 'Renda fixa', 3000), institution: 'Nu Pagamentos S.A.' };
    const rows = netWorthByBank([acc('conta', 5000), acc('cartao', 1200)], [cdb, nuCaixinha, inv('PETR4', 'Ações', 10000)], [loan]);
    expect(rows.map((r) => [r.bank, r.net])).toEqual([['XP', 60000], ['Nubank', 6800], ['Caixa', -200000]]);
    expect(bankLabel('XP Global')).toBe('XP Global');
    expect(bankLabel('MeuPluggy')).toBe('XP');
    expect(rows[0].grossInvested).toBe(62000);
    expect(bankLabel('Banco do Brasil S.A.')).toBe('Banco do Brasil');
  });
});

describe('allocation', () => {
  const invs = [inv('CDB', 'Renda fixa', 60000), inv('PETR4', 'Ações', 30000, 'PETR4'), inv('HGLG11', 'FIIs', 10000, 'HGLG11')];
  it('calcula percentuais e diferença para a meta', () => {
    const rows = allocation(invs, { 'Renda fixa': 50, 'Ações': 30, FIIs: 20 });
    const rf = rows.find((r) => r.assetClass === 'Renda fixa')!;
    expect(rf.pct).toBeCloseTo(60);
    expect(rf.diff).toBeCloseTo(-10000);
    expect(rows.find((r) => r.assetClass === 'FIIs')!.diff).toBeCloseTo(10000);
  });
  it('distribui aporte só para classes abaixo da meta', () => {
    const rows = allocation(invs, { 'Renda fixa': 50, 'Ações': 30, FIIs: 20 });
    const split = splitContribution(rows, 5000);
    expect(split['Renda fixa']).toBeUndefined();
    expect(Object.values(split).reduce((s, v) => s! + v!, 0)).toBeCloseTo(5000);
    expect(split.FIIs).toBeGreaterThan(split['Ações'] ?? 0);
  });
});

describe('suggestions', () => {
  const today = '2026-12-12';
  const history: Transaction[] = [];
  for (let i = 1; i <= 4; i++) {
    const m = addMonths('2026-12', -i);
    history.push(tx(`${m}-05`, 'Salario empresa', 10000));
    history.push(tx(`${m}-06`, 'Supermercado Zaffari', -1500));
    history.push(tx(`${m}-07`, 'Netflix.com', -55.9));
    history.push(tx(`${m}-08`, 'Spotify', -21.9));
    history.push(tx(`${m}-10`, 'Ifood', i === 1 ? -2400 : -800));
  }
  history.push(tx('2026-11-15', 'Anuidade cartão', -40));
  history.push(tx('2026-12-03', 'Uber', -900));

  const base = {
    today,
    accounts: [acc('conta', 3000)],
    investments: [inv('CDB', 'Renda fixa', 5000), inv('PETR4', 'Ações', 20000, 'PETR4')],
    liabilities: [],
    transactions: history,
    targets: {},
    budgets: { Transporte: 500 },
    referenceRate: 14,
    reserve: { total: 3000, marked: false },
  };
  const s = suggestions(base);
  const titles = s.map((x) => x.title).join(' | ');

  it('aponta orçamento estourado, alta de gasto, tarifas e assinaturas', () => {
    expect(titles).toMatch(/Transporte passou do orçamento/);
    expect(titles).toMatch(/Restaurantes e delivery subiu 200%/);
    expect(titles).toMatch(/tarifas, juros ou anuidade/);
    expect(titles).toMatch(/Revise 2 assinatura/);
  });
  it('aponta reserva de emergência, falta de meta e concentração', () => {
    expect(titles).toMatch(/Reserva de emergência/);
    expect(titles).toMatch(/Alocação-alvo da carteira/);
    expect(titles).toMatch(/PETR4 é 80% da carteira/);
  });
  it('ordena por prioridade', () => {
    expect(s[0].priority).toBe(1);
    expect(s.at(-1)!.priority).toBe(3);
  });
  it('sugere amortizar dívida cara', () => {
    const loan: Liability = { id: 'l', source: 'manual', institution: 'Caixa', name: 'Financiamento Caixa', outstanding: 1, installment: null, remainingInstallments: null, annualRate: 13 };
    expect(suggestions({ ...base, liabilities: [loan] }).some((x) => x.kind === 'divida')).toBe(true);
    expect(suggestions({ ...base, liabilities: [{ ...loan, annualRate: 9 }] }).some((x) => x.kind === 'divida')).toBe(false);
  });
  it('relatório por categoria tem média de 3 meses', () => {
    const rows = categoryReport(history, '2026-11', {});
    expect(rows.find((r) => r.category === 'Mercado')!.average3m).toBeCloseTo(1500);
  });
  it('encontra recorrentes', () => {
    expect(findRecurring(history, '2026-11').map((r) => r.label)).toEqual(expect.arrayContaining(['Netflix.com', 'Spotify']));
  });
});

import { categorize as cat2 } from './categorize';
describe('estacionamento e assinaturas antes das contas da casa', () => {
  it('Claro Parking vai para Carro e Audible para Assinaturas; Claro celular segue em Contas da casa', () => {
    expect(cat2('CLARO PARKING', -30)).toBe('Carro');
    expect(cat2('Audible', -19.9)).toBe('Assinaturas');
    expect(cat2('CLARO SA', -120)).toBe('Contas da casa');
  });
});
