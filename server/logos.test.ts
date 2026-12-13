import { describe, expect, it } from 'vitest';
import { pickIcons } from './logos';
import { brandOf } from '../shared/brands';

describe('logos', () => {
  it('escolhe o melhor ícone citado na página', () => {
    const html = `<head>
      <link rel="icon" href="/favicon-32.png" sizes="32x32">
      <link rel="apple-touch-icon" href="https://cdn.exemplo.com/touch.png">
      <link rel="mask-icon" href="/mask.svg" color="#000">
      <link rel="stylesheet" href="/site.css">
      <link rel="icon" sizes="192x192" href="img/icon-192.png"></head>`;
    expect(pickIcons(html, 'https://www.exemplo.com.br/')).toEqual([
      'https://www.exemplo.com.br/img/icon-192.png',
      'https://cdn.exemplo.com/touch.png',
      'https://www.exemplo.com.br/favicon-32.png',
      'https://www.exemplo.com.br/apple-touch-icon.png',
      'https://www.exemplo.com.br/favicon.ico',
    ]);
  });

  it('reconhece a empresa nas descrições do extrato', () => {
    const id = (s: string) => brandOf(s)?.id;
    expect(id('EBW*Spotify')).toBe('spotify');
    expect(id('Anthropic* Claude Sub')).toBe('claude');
    expect(id('Pagamento efetuado|GREMIO NAUTICO UNIAO')).toBe('gnu');
    expect(id('VIVO (MÓVEL + COMBOS)')).toBe('vivo');
    expect(id('Google One')).toBe('googleone');
    expect(id('Google Audible Audiob')).toBe('audible');
    expect(id('Dl*Google Youtube')).toBe('youtube');
    expect(id('Paramount+')).toBe('paramount');
    expect(id('Contabilizei Tecnologi')).toBe('contabilizei');
    expect(id('Nu Pagamentos S.A. - Instituição de Pagamento')).toBe('nubank');
    expect(id('MeuPluggy')).toBe('xp');
    expect(id('Amazon Prime Video')).toBe('primevideo');
    expect(id('Amazon Marketplace')).toBe('amazon');
    expect(id('DECATHLON PORTO ALEGRE')).toBe('decathlon');
    expect(id('Smart Fit')).toBe('smartfit');
    expect(id('O BOTICARIO LJ 12')).toBe('oboticario');
    expect(id('PAG*Cinemark')).toBe('cinemark');
    expect(brandOf('Decathlon')?.logo).toBe(true);
    expect(brandOf('Vivo Fibra')?.logo).toBe(true);
    expect(id('Dl *Uberrides')).toBe('uber');
    expect(id('99')).toBe('99');
    expect(id('IFD*RESTAURANTE EXEMPLO')).toBe('ifood');
    expect(id('CHESS.COM 800-318-2827')).toBe('chesscom');
    expect(id('1password')).toBe('1password');
    expect(id('Metalurgica Silva')).toBeUndefined();
    expect(id('Padaria da esquina')).toBeUndefined();
    expect(id('Uberlandia Auto Pecas')).toBeUndefined();
  });
});
