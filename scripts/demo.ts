// Abre o app com dados fictícios (banco separado em data/demo.db) para conhecer as telas.
import fs from 'node:fs';
import { categorize } from '../shared/categorize';
import { addMonths, netWorth } from '../shared/analysis';
import { openDb } from '../server/db';

process.env.DB_FILE = 'data/demo.db';
process.env.PLUGGY_ITEM_IDS = '';
for (const f of ['', '-wal', '-shm']) fs.rmSync(`data/demo.db${f}`, { force: true });
const db = openDb('data/demo.db');
const now = new Date().toISOString();
const month = now.slice(0, 7);

db.upsertAccount({ id: 'bb', source: 'manual', institution: 'Banco do Brasil', name: 'Conta corrente', kind: 'conta', balance: 640, updatedAt: now });
db.upsertAccount({ id: 'nu', source: 'manual', institution: 'Nubank', name: 'Conta', kind: 'conta', balance: 8200, updatedAt: now });
db.upsertAccount({ id: 'casa', source: 'manual', institution: 'Imóvel', name: 'Apartamento (valor de mercado)', kind: 'bem', balance: 450000, updatedAt: now });
db.upsertAccount({ id: 'nucard', source: 'manual', institution: 'Nubank', name: 'Cartão', kind: 'cartao', balance: 3100, updatedAt: now, creditLimit: 15000 });
db.upsertAccount({ id: 'xpcard', source: 'manual', institution: 'XP', name: 'Cartão XP Visa Infinite', kind: 'cartao', balance: 1840, updatedAt: now, creditLimit: 30000 });

const inv = (id: string, name: string, code: string | null, assetClass: any, quantity: number | null, price: number | null, balance: number, extra: object = {}) =>
  db.upsertInvestment({ id, source: 'manual', institution: 'XP', name, code, assetClass, quantity, price, balance, updatedAt: now, ...extra });
inv('i1', 'Tesouro Selic 2029', null, 'Tesouro Direto', null, null, 42000, { rateType: 'SELIC', rate: 100, fixedRate: 0.1, amountOriginal: 36000, purchaseDate: '2025-03-10', dueDate: '2029-03-01' });
inv('i2', 'CDB Banco Master 2027', null, 'Renda fixa', null, null, 65000, { rateType: 'CDI', rate: 120, amountOriginal: 55000, purchaseDate: '2025-06-02', dueDate: '2027-06-02' });
inv('i3', 'LCI 2026', null, 'Renda fixa', null, null, 30000, { rateType: 'CDI', rate: 94, amountOriginal: 27000, purchaseDate: '2025-01-15', dueDate: '2026-12-20' });
inv('i8', 'CDB Inter IPCA 2030', null, 'Renda fixa', null, null, 24000, { rateType: 'IPCA', fixedRate: 7.2, amountOriginal: 20000, purchaseDate: '2024-09-01', dueDate: '2030-09-01' });
inv('i9', 'CDB C6 BANK - JAN/2028', null, 'Renda fixa', null, null, 52000, { rateType: 'CDI', rate: 105, amountOriginal: 45000, purchaseDate: '2025-06-10', dueDate: '2028-01-10', gross: 53100 });
inv('i10', 'CDB DIGIMAIS - FEV/2027', null, 'Renda fixa', null, null, 48900, { rateType: 'CDI', rate: 125, amountOriginal: 27559, purchaseDate: '2022-03-18', dueDate: '2027-02-18', gross: 51200 });
inv('i15', 'CDB C6 BANK - MAR/2029', null, 'Renda fixa', null, null, 208000, { rateType: 'CDI', rate: 108, amountOriginal: 180000, purchaseDate: '2025-09-15', dueDate: '2029-03-15', gross: 214500 });
inv('i12', 'LCA BANCO PINE - AGO/2027', null, 'Renda fixa', null, null, 236000, { rateType: 'CDI', rate: 96, amountOriginal: 210000, purchaseDate: '2025-12-01', dueDate: '2027-08-10' });
inv('i13', 'CRA ECO SECURITIZADORA 2030', null, 'Renda fixa', null, null, 48000, { rateType: 'IPCA', fixedRate: 8.1, amountOriginal: 50000, purchaseDate: '2025-04-10', dueDate: '2030-04-15' });
inv('i14', 'ARX Fuji FIC FIM CP', null, 'Fundos', null, null, 174000, { amountOriginal: 150000, purchaseDate: '2025-10-01', twelveMonthRate: 14.9 });
inv('i4', 'ITUB4', 'ITUB4', 'Ações', 600, 36.2, 21720);
inv('i5', 'WEGE3', 'WEGE3', 'Ações', 300, 52.1, 15630);
inv('i6', 'HGLG11', 'HGLG11', 'FIIs', 120, 158, 18960);
inv('i7', 'IVVB11', 'IVVB11', 'Exterior', 40, 340, 13600);
db.upsertLiability({ id: 'cx', source: 'manual', institution: 'Caixa', name: 'Financiamento imobiliário', outstanding: 286000, installment: 2890, remainingInstallments: 312, annualRate: 10.5 });

let n = 0;
const tx = (date: string, description: string, amount: number, accountId = 'nucard') =>
  db.upsertTransaction({ id: `d${n++}`, accountId, date, description, amount, category: categorize(description, amount), source: 'manual' });
for (let i = 5; i >= 0; i--) {
  const m = addMonths(month, -i);
  const day = (d: number) => `${m}-${String(Math.min(d, i === 0 ? Number(now.slice(8, 10)) : 28)).padStart(2, '0')}`;
  tx(day(5), 'Salario', 14500, 'nu');
  tx(day(6), 'Prestacao financiamento habitacional', -2890, 'nu');
  tx(day(10), 'CEEE Equatorial energia', -210 - i * 7, 'bb');
  tx(day(8), 'Vivo Fibra internet', -119.9);
  tx(day(7), 'Netflix.com', -55.9);
  tx(day(7), 'Spotify', -21.9);
  tx(day(9), 'Smart Fit', -129.9);
  tx(day(3), 'Supermercado Zaffari', -1350 - (i % 3) * 120);
  tx(day(17), 'Supermercado Zaffari', -620);
  tx(day(12), 'Ifood', i === 1 ? -1450 : -620);
  tx(day(20), 'Uber *Trip', -260);
  tx(day(14), 'Posto Ipiranga', -350);
  tx(day(15), 'Panvel farmacia', -140);
  tx(day(22), 'Amazon Marketplace', -300 - (i % 2) * 250);
  tx(day(25), 'Cinema Sympla', -90);
  tx(day(26), 'Aplicacao XP Investimentos', -3000, 'nu');
  tx(day(9), 'Outback Steakhouse', -280 - i * 15, 'xpcard');
  tx(day(14), 'Latam Airlines', i % 3 === 0 ? -1450 : -0, 'xpcard');
  tx(day(17), 'Decathlon', -190 + i * 10, 'xpcard');
  tx(day(21), 'Shell Box combustivel', -310, 'xpcard');
  if (i === 2) tx(day(18), 'Juros rotativo', -86);
}
tx(`${month}-02`, 'Anuidade cartao', -45);
db.setSetting('targets', { 'Renda fixa': 35, 'Tesouro Direto': 15, Ações: 25, FIIs: 15, Exterior: 10 });
db.setSetting('budgets', { 'Restaurantes e delivery': 600, Mercado: 2200, Compras: 400 });
const today = netWorth(db.accounts(), db.investments(), db.liabilities());
for (let d = 120; d >= 1; d -= 3) {
  const date = new Date(Date.now() - d * 86400000).toISOString().slice(0, 10);
  const nw = today.netWorth - d * 260 + Math.sin(d / 9) * 2500;
  db.saveSnapshot({ date, assets: today.assets - d * 260, liabilities: today.liabilities, netWorth: nw });
}
// CDI diário fictício (~13,7% a.a.) para a comparação das fichas.
const cdi: Record<string, number> = {};
for (let d = 2000; d >= 1; d--) {
  const dt = new Date(Date.now() - d * 86400000);
  if (dt.getDay() % 6) cdi[dt.toISOString().slice(0, 10)] = 0.0511;
}
db.setSetting('cdiDaily', cdi);
db.setSetting('cdiDate', new Date().toISOString().slice(0, 10));
// IPCA mensal fictício (~4,7% a.a.), com o último mês ainda sem número oficial.
const ipca: Record<string, number> = {};
for (let k = 30; k >= 1; k--) ipca[addMonths(month, -k)] = 0.3 + ((k * 7) % 5) * 0.04;
db.setSetting('ipcaMonthly', ipca);
db.setSetting('ipcaDate', new Date().toISOString().slice(0, 10));
// Metas de exemplo.
const nwToday = netWorth(db.accounts(), db.investments(), db.liabilities());
db.setSetting('goals', [
  { id: 'g1', name: 'Patrimônio de R$ 1,5 milhão', kind: 'patrimonio', target: 1_500_000, deadline: addMonths(month, 60), startValue: nwToday.netWorth - 160_000, startDate: `${addMonths(month, -9)}-01` },
  { id: 'g2', name: 'Reserva de 12 meses', kind: 'reserva', target: 200_000, deadline: null, investmentIds: ['i14'], startValue: 92_000, startDate: `${addMonths(month, -9)}-01` },
  { id: 'g3', name: 'Quitar o financiamento', kind: 'divida', target: 0, deadline: addMonths(month, 180), liabilityId: 'cx', startValue: 320_000, startDate: `${addMonths(month, -14)}-01` },
]);
// Radar de produtos de exemplo (taxas fictícias), no mesmo formato das fontes reais.
{
  const { parseTesouro, parseAnbimaDebentures, parseInfoMoney } = await import('../server/radar');
  const asOf = new Date().toISOString().slice(0, 10);
  const tesouro = parseTesouro({ TesouroLegado: [
    { treasuryBondName: 'Tesouro Selic 2031', investmentProfitabilityIndexerName: 'SELIC + 0,1121%', investmentBondMinimumValue: 204.05, maturityDate: '2031-03-01T00:00:00', lastMarketPricingDate: asOf },
    { treasuryBondName: 'Tesouro Prefixado 2029', investmentProfitabilityIndexerName: '13,80%', investmentBondMinimumValue: 38.45, maturityDate: '2029-01-01T00:00:00', lastMarketPricingDate: asOf },
    { treasuryBondName: 'Tesouro Prefixado 2032', investmentProfitabilityIndexerName: '14,31%', investmentBondMinimumValue: 35.77, maturityDate: '2032-01-01T00:00:00', lastMarketPricingDate: asOf },
    { treasuryBondName: 'Tesouro IPCA+ 2032', investmentProfitabilityIndexerName: 'IPCA + 7,53%', investmentBondMinimumValue: 37.1, maturityDate: '2032-08-15T00:00:00', lastMarketPricingDate: asOf },
    { treasuryBondName: 'Tesouro IPCA+ 2040', investmentProfitabilityIndexerName: 'IPCA + 7,16%', investmentBondMinimumValue: 36.4, maturityDate: '2040-08-15T00:00:00', lastMarketPricingDate: asOf },
    { treasuryBondName: 'Tesouro Renda+ Aposentadoria Extra 2049', investmentProfitabilityIndexerName: 'IPCA + 7,10%', investmentBondMinimumValue: 33.2, maturityDate: '2068-12-15T00:00:00', lastMarketPricingDate: asOf },
  ] });
  const deb = parseAnbimaDebentures([
    'AALM12@AURA ALMAS MINERACAO (*)@02/10/2030@DI + 1,6%@1,02@0,75@0,8781@@@@1041@101@485@@',
    'ACOV15@ACO VERDE DO BRASIL@10/06/2032@DI + 1,1%@2@1,65@1,8004@@@@1000@100@900@@',
    'ENGI39@ENERGISA S.A. (*)@15/05/2034@IPCA + 6,5%@7,1@6,9@7,0123@@@@1200@98@1500@@',
    'RAIZ24@RAIZEN ENERGIA (*)@15/03/2031@IPCA + 5,9%@8,4@8,1@8,2100@@@@980@95@1100@@',
    'VALE38@VALE S.A.@15/09/2029@107% do DI@108@107@105,5@@@@1000@100@600@@',
    'RUIM11@EMPRESA EM RECUPERACAO@15/05/2029@DI + 3%@40@38@39,20@@@@300@30@600@@',
  ].join('\n'), asOf);
  const xp = parseInfoMoney('<p>CDBs prefixados pagam até 14,70% a.a. para prazos acima de 12 meses.</p><p>LCAs pós-fixadas chegam até 86,15% do CDI.</p><p>CDB BANCO XP<br>Taxa: IPCA+ 7,400%<br>Vencimento: dezembro/2031</p><p>LCA RABOBANK<br>Taxa: 86,15% do CDI<br>Vencimento: dezembro/2029</p><p>CDB OMNI<br>Taxa: 106,5% do CDI<br>Vencimento: dezembro/2029</p><p>LCI BTG PACTUAL<br>Taxa: 10,60% a.a.<br>Vencimento: dezembro/2027</p>', asOf);
  db.setSetting('radar', {
    updatedAt: new Date().toISOString(),
    sources: [
      { name: 'Tesouro Direto', url: '', ok: true, asOf, count: tesouro.length },
      { name: 'ANBIMA debêntures', url: '', ok: true, asOf, count: deb.length },
      { name: 'XP · Renda Fixa Hoje (InfoMoney)', url: '', ok: true, asOf, count: xp.items.length },
    ],
    items: [...tesouro, ...deb, ...xp.items],
    highlights: xp.highlights,
  });
}
db.raw.close();
await import('../server/index');
