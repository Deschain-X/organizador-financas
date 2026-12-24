// "E se...": o efeito de um choque na carteira de hoje, a mercado. Contas simples e explícitas, sem prever nada.
import type { Model, Position } from './model';
import { debtorOf } from './concentration';
import { FGC_LIMIT } from './credit-score';

const DAY = 86_400_000;

export interface ShockInput {
  /** Variação dos juros em pontos percentuais. */
  rates: number;
  /** Variação do dólar em %. */
  dollar: number;
  /** Devedor que deixaria de pagar (id de debtorOf). */
  debtor: string | null;
}
export interface ShockResult {
  before: number;
  after: number;
  rates: number;
  dollar: number;
  /** Perda com o calote, já com o que o FGC devolve (até R$ 250 mil por banco). */
  credit: number;
  fgcPays: number;
  items: { id: string; name: string; effect: number }[];
}

/** Prazo que pesa na marcação a mercado: anos até o vencimento, menos quando o papel paga juros pelo caminho. */
export function rateYears(p: Position, today: string): number {
  const i = p.inv;
  if (!i.dueDate || i.currency === 'USD' || p.matured) return 0;
  if (p.indexer !== 'Prefixado' && p.indexer !== 'Inflação (IPCA+)') return 0;
  const years = Math.max(0, (Date.parse(i.dueDate) - Date.parse(today)) / (365 * DAY));
  // Quem paga cupom devolve parte do dinheiro antes: a média dos prazos fica menor que o vencimento.
  if (p.received.payments.length && years > 0) return (1 - 1.07 ** -years) / 0.07;
  return years;
}

export function shock(model: Model, s: ShockInput): ShockResult {
  const items: ShockResult['items'] = [];
  let rates = 0;
  let dollar = 0;
  let exposed = 0;
  let covered = 0;
  let before = 0;
  for (const p of model.positions) {
    before += p.market;
    let effect = 0;
    if (s.debtor && debtorOf(p).id === s.debtor) {
      // Calote: perde tudo; o FGC devolve o que é garantido, no total por banco.
      effect = -p.market;
      exposed += p.market;
      if (p.fgc) covered += p.gross;
    } else {
      const y = rateYears(p, model.today);
      if (y > 0 && s.rates) {
        const base = 1 + (p.expectedRate ?? 12) / 100;
        const d = p.market * ((base / (base + s.rates / 100)) ** y - 1);
        rates += d;
        effect += d;
      }
      if (p.inv.currency === 'USD' && s.dollar) {
        const d = (p.market * s.dollar) / 100;
        dollar += d;
        effect += d;
      }
    }
    if (Math.abs(effect) >= 1) items.push({ id: p.id, name: p.inv.code ?? p.inv.name, effect });
  }
  const fgcPays = Math.min(covered, FGC_LIMIT, exposed);
  const credit = -(exposed - fgcPays);
  return { before, after: before + rates + dollar + credit, rates, dollar, credit: credit || 0, fgcPays, items: items.sort((a, b) => a.effect - b.effect) };
}
