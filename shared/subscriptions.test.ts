import { describe, expect, it } from 'vitest';
import { detectSubscriptions, merchantKey } from './subscriptions';
import type { Transaction } from './types';

const tx = (id: string, date: string, description: string, amount: number, category: Transaction['category'] = 'Assinaturas'): Transaction =>
  ({ id, accountId: 'nu', date, description, amount, category, source: 'pluggy' });
const monthly = (name: string, value: number, from: number, to: number, day = 12, cat: Transaction['category'] = 'Assinaturas') =>
  Array.from({ length: to - from + 1 }, (_, i) => {
    const m = from + i;
    const y = m > 12 ? 2026 : 2025;
    const mm = String(((m - 1) % 12) + 1).padStart(2, '0');
    return tx(`${name}${m}`, `${y}-${mm}-${String(day).padStart(2, '0')}`, name, -value, cat);
  });

describe('assinaturas', () => {
  const today = '2026-12-12';
  const all: Transaction[] = [
    ...monthly('Google One', 96.99, 12, 23),
    ...monthly('Spotify', 40.9, 13, 24, 5),
    ...monthly('Coursera', 155, 13, 19), // parou em jul
    ...monthly('Sua Academia', 159.9, 13, 23, 8, 'Esporte'),
    ...monthly('Bistek Supermercado', 300, 13, 23, 10, 'Mercado'),
    tx('h', '2026-11-24', 'Google Headspace', -109.99),
    tx('w', '2026-08-27', 'Dl*Google Waking', -229.9),
    tx('p', '2026-12-06', 'Paramount+', -44.9),
    tx('ad', '2026-12-11', 'Adaptaorg (parcela 7/12)', -99, 'Educação'),
    tx('px', '2026-12-01', 'Pix para Mariluci', -900, 'Faxina'),
    tx('c1', '2026-10-25', 'Anthropic* Claude Sub', -113.85), tx('c2', '2026-10-27', 'Anthropic* Claude Sub', -1034.03), tx('c3', '2026-11-27', 'Anthropic* Claude Sub', -1138.5),
    tx('g2', '2026-11-12', 'Google Google*One 01m', -96.99),
    tx('gr1', '2026-11-10', 'Pagamento efetuado|GREMIO NAUTICO UNIAO', -499, 'Esporte'),
    tx('gr2', '2026-12-03', 'Pagamento efetuado|GREMIO NAUTICO UNIAO', -550.8, 'Esporte'),
    tx('gr4', '2026-12-10', 'Pagamento efetuado|GREMIO', -550.8, 'Esporte'),
    tx('a1', '2026-10-05', 'Pix para 040 ASSESSORIA ESPORTIVA LTDA', -180, 'Esporte'), tx('a2', '2026-11-05', 'Pix para 040 ASSESSORIA ESPORTIVA LTDA', -180, 'Esporte'), tx('a3', '2026-12-05', 'Pix para 040 ASSESSORIA ESPORTIVA LTDA', -180, 'Esporte'),
    tx('cp', '2026-12-01', 'CLARO PARKING LTDA', -17),
    tx('gr3', '2026-12-10', 'GREMIO NAUTICO UNIAO', -278, 'Restaurantes e delivery'),
    tx('i1', '2026-05-24', 'IOF de "Datacamp Inc."', -14.71, 'Tarifas e juros'),
    tx('bn', '2026-05-11', 'EBN *BATTLE NET', -174.9, 'Outros gastos'),
    tx('st', '2026-03-07', 'Steamgames.Com', -77.71, 'Lazer'),
  ];
  const subs = detectSubscriptions(all, today);
  const by = (k: string) => subs.find((s) => s.name.toLowerCase().includes(k));

  it('acha mensais ativas e ignora as que pararam, mercado, parcelas e Pix', () => {
    expect(by('google one')?.period).toBe('mensal');
    expect(by('spotify')?.period).toBe('mensal');
    expect(by('academia')?.period).toBe('mensal');
    expect(by('paramount')?.period).toBe('mensal');
    expect(by('coursera')).toBeUndefined();
    expect(by('bistek')).toBeUndefined();
    expect(by('adapta')).toBeUndefined();
    expect(by('mariluci')).toBeUndefined();
    expect(by('claude')).toMatchObject({ period: 'mensal', amount: 1138.5 });
    expect(subs.filter((x) => x.key === 'google one')).toHaveLength(1);
    expect(subs.find((x) => x.key === 'google one')!.charges).toBe(13);
    expect(by('gremio')).toMatchObject({ period: 'mensal', amount: 550.8, charges: 3 });
    expect(by('parking')).toBeUndefined();
    expect(subs.find((x) => x.key === '040 assessoria')).toMatchObject({ period: 'mensal', amount: 180 });
    expect(subs.some((x) => /iof|battle|steam/i.test(x.name))).toBe(false);
  });
  it('acha anuais e estima a renovação', () => {
    expect(by('headspace')).toMatchObject({ period: 'anual', nextCharge: '2027-11-24' });
    expect(by('waking')?.period).toBe('anual');
    expect(by('waking')?.monthly).toBeCloseTo(229.9 / 12);
  });
  it('cancelada sai das ativas até voltar a cobrar', () => {
    const key = merchantKey('Spotify');
    const s = detectSubscriptions(all, today, { [key]: '2026-12-10' });
    expect(s.find((x) => x.key === key)?.cancelled).toBe(true);
    const again = detectSubscriptions([...all, tx('s2', '2027-01-05', 'Spotify', -40.9)], '2027-01-06', { [key]: '2026-12-10' });
    expect(again.find((x) => x.key === key)?.cancelled).toBe(false);
  });
});
