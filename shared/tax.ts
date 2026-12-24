// Imposto de renda da renda fixa para pessoa física: um lugar só para a isenção, os 5% da Lei 15.588/2026 e a tabela regressiva.
// Lei 15.588/2026: LCI, LCA, LIG, CRI e CRA emitidas a partir de 01/01/2027 pagam 5% de IR sobre o rendimento.
// O que foi emitido até 31/12/2026 continua isento até o vencimento. Debêntures incentivadas não mudaram.
import type { Investment } from './types';

export const NEW_LAW_FROM = '2027-01-01';
export const NEW_LAW_RATE = 5;

/** IR regressivo da renda fixa pelo prazo total da aplicação, em %. */
export function incomeTaxRate(daysHeld: number): number {
  if (daysHeld <= 180) return 22.5;
  if (daysHeld <= 360) return 20;
  if (daysHeld <= 720) return 17.5;
  return 15;
}

const LAW_PAPER = /^(cri|cra|lci|lca|lig)\b/i;

/** Ano de emissão que vem no próprio código (CRA022001E2 = 2022; 21K0914380 = 2021). null quando o código não diz. */
export function issueYear(i: { ref?: string | null; code?: string | null; name: string }): number | null {
  const text = `${i.ref ?? ''} ${i.code ?? ''} ${i.name}`.toUpperCase();
  const cra = text.match(/\bCRA0(\d{2})[0-9A-Z]{4,}/);
  if (cra) return 2000 + Number(cra[1]);
  const cri = text.match(/\b(\d{2})[A-L]\d{6,8}\b/);
  return cri ? 2000 + Number(cri[1]) : null;
}

type Paper = Pick<Investment, 'name'> & Partial<Pick<Investment, 'purchaseDate' | 'ref' | 'code'>>;

/**
 * Tratamento do papel no IR: 'isento', 'lei5' (5% sobre o rendimento) ou 'regressiva'.
 * Sem o ano de emissão no código, vale a data da compra: LCI e LCA nascem no dia em que são compradas; um CRI ou CRA antigo
 * comprado no mercado em 2027 sem código cairia nos 5% por engano, e o texto da tela avisa para conferir.
 */
export function taxTreatment(i: Paper): 'isento' | 'lei5' | 'regressiva' {
  const name = i.name.trim();
  if (/incentivad/i.test(name)) return 'isento';
  if (!LAW_PAPER.test(name)) return 'regressiva';
  const year = issueYear({ ref: i.ref, code: i.code, name });
  if (year !== null) return year >= 2027 ? 'lei5' : 'isento';
  return i.purchaseDate && i.purchaseDate >= NEW_LAW_FROM ? 'lei5' : 'isento';
}

/** Sem nenhum IR para pessoa física. */
export const isTaxExempt = (i: Paper): boolean => taxTreatment(i) === 'isento';

/** Alíquota de IR, em %, para um papel mantido por `daysHeld` dias. */
export function paperTaxRate(i: Paper, daysHeld: number): number {
  const t = taxTreatment(i);
  return t === 'isento' ? 0 : t === 'lei5' ? NEW_LAW_RATE : incomeTaxRate(daysHeld);
}
