import { fundProfile } from './funds';
import { addMonths, isSpending, monthOf } from './analysis';
import { normalize } from './categorize';
import { paperTaxRate, taxTreatment } from './tax';
export { incomeTaxRate, isTaxExempt } from './tax';
import type { Account, CardBill, CardSummary, Investment, Liability, NetWorthMonth, Transaction } from './types';

const fmt = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
const DAY = 86_400_000;
const addMonthsIso = (date: string, n: number) => {
  const [y, m, d] = date.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1 + n, 1));
  const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`;
};
const days = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / DAY;

/** Último dia do mês (YYYY-MM-DD). */
export function monthEnd(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

/** Taxa do título em texto: "110% do CDI", "IPCA + 6,5% a.a.", "12,3% a.a. (pré)", "18,2% em 12 meses". */
export function rateLabel(i: Pick<Investment, 'rateType' | 'rate' | 'fixedRate' | 'twelveMonthRate'>): string | null {
  const type = i.rateType?.toUpperCase() ?? null;
  const rate = i.rate ?? null;
  const fixed = i.fixedRate ?? null;
  if (type === 'CDI' || type === 'SELIC') {
    const name = type === 'CDI' ? 'CDI' : 'Selic';
    if (fixed && (rate === null || rate === 100)) return `${name} + ${fmt(fixed)}% a.a.`;
    return `${fmt(rate ?? 100)}% do ${name}`;
  }
  if (type) {
    if (fixed) return `${type} + ${fmt(fixed)}% a.a.`;
    if (rate && rate !== 100) return `${fmt(rate)}% do ${type}`;
    return type;
  }
  if (fixed) return `${fmt(fixed)}% a.a. (pré)`;
  if (rate) return `${fmt(rate)}% a.a.`;
  if (i.twelveMonthRate !== null && i.twelveMonthRate !== undefined) return `${fmt(i.twelveMonthRate)}% em 12 meses`;
  return null;
}

export interface RateAssumptions {
  /** CDI projetado, % ao ano. */
  cdi: number;
  /** IPCA projetado, % ao ano. */
  ipca: number;
}

/** Taxa anual efetiva (%) contratada, com CDI e IPCA projetados. null se o título não tem taxa conhecida. */
export function projectedAnnualRate(i: Pick<Investment, 'rateType' | 'rate' | 'fixedRate'>, r: RateAssumptions): number | null {
  const type = i.rateType?.toUpperCase() ?? null;
  const fixed = i.fixedRate ?? null;
  if (type === 'CDI' || type === 'SELIC') {
    if (fixed && (i.rate === null || i.rate === undefined || i.rate === 100)) return ((1 + r.cdi / 100) * (1 + fixed / 100) - 1) * 100;
    // % do CDI: aplica o percentual sobre a taxa diária (252 dias úteis), como os bancos calculam.
    const daily = (1 + r.cdi / 100) ** (1 / 252) - 1;
    return ((1 + (daily * (i.rate ?? 100)) / 100) ** 252 - 1) * 100;
  }
  if (type) {
    // IPCA, IGP-M etc.: usa a projeção do IPCA mais a taxa fixa.
    return fixed !== null ? ((1 + r.ipca / 100) * (1 + fixed / 100) - 1) * 100 : null;
  }
  return fixed;
}

/**
 * Quanto o título vale no vencimento se mantido até o fim, pela taxa contratada.
 * Parte do valor aplicado na data da compra (ou do valor de hoje, se não houver).
 * Juros e amortizações já pagos não entram: a projeção supõe tudo reinvestido no próprio título.
 */
export function maturityProjection(i: Investment, today: string, r: RateAssumptions) {
  if (!i.dueDate || i.dueDate <= today) return null;
  const rate = projectedAnnualRate(i, r);
  if (rate === null) return null;
  let fromPurchase = Boolean(i.amountOriginal && i.amountOriginal > 0 && i.purchaseDate && i.purchaseDate <= today);
  // Se o valor de hoje está bem abaixo do que o título valeria na curva, parte do principal já foi amortizada:
  // projeta a partir do valor de hoje, para não contar de novo o que já voltou para a conta.
  const amortized = fromPurchase && i.balance < 0.85 * i.amountOriginal! * (1 + rate / 100) ** (days(i.purchaseDate!, today) / 365);
  if (amortized) fromPurchase = false;
  const base = fromPurchase ? i.amountOriginal! : i.balance;
  const start = fromPurchase ? i.purchaseDate! : today;
  if (!(base > 0)) return null;
  const gross = base * (1 + rate / 100) ** (days(start, i.dueDate) / 365);
  // Bond no exterior: valor em reais ao dólar de hoje e sem IR calculado (lá são 15% sobre o ganho, Lei 14.754).
  const foreign = i.currency === 'USD';
  const exempt = !foreign && taxTreatment(i) === 'isento';
  const taxRate = foreign ? 0 : paperTaxRate(i, days(i.purchaseDate ?? today, i.dueDate));
  // IR incide sobre o ganho em relação ao que foi aplicado (proporcional, se já houve amortização).
  const invested = fromPurchase ? base : amortized ? i.balance / (1 + rate / 100) ** (days(i.purchaseDate!, today) / 365) : i.amountOriginal ?? base;
  const net = gross - Math.max(0, gross - invested) * (taxRate / 100);
  return { annualRate: rate, gross, net, taxRate, exempt, foreign, fromPurchase, amortized, gainVsToday: net - i.balance };
}

/**
 * Valor "na curva" (bruto, pela taxa contratada desde a compra), como a XP mostra em "saldo na taxa de compra".
 * Só renda fixa e Tesouro. Quando a conexão traz o bruto acima do líquido (CDBs), ele já é o valor na curva.
 * Sem taxa ou data de compra, ou com amortização já paga, cai no bruto/valor de hoje.
 * IPCA e CDI usam a projeção atual, então o valor é aproximado.
 */
export function curveValue(i: Investment, today: string, r: RateAssumptions): number {
  // Fundos, ações e exterior não têm taxa contratada: na curva valem o mesmo que a mercado.
  if (i.assetClass !== 'Renda fixa' && i.assetClass !== 'Tesouro Direto') return i.balance;
  const market = Math.max(i.balance, i.gross ?? 0);
  // Lançado à mão: o valor informado já é o da corretora.
  if (i.source === 'manual') return market;
  if (i.gross && i.gross - i.balance > 1) return i.gross;
  const rate = projectedAnnualRate(i, r);
  if (rate === null || !i.amountOriginal || !(i.amountOriginal > 0) || !i.purchaseDate || i.purchaseDate > today) return market;
  let curve = i.amountOriginal * (1 + rate / 100) ** (days(i.purchaseDate, today) / 365);
  // Mercado entre 50% e 70% do aplicado: marcação ruim ou preço sem liquidez, a curva desde a compra é a referência.
  // Abaixo da metade é perda de crédito de verdade (ex.: emissor em reestruturação): fica o valor de mercado.
  if (market < 0.5 * i.amountOriginal) return market;
  if (market < 0.7 * i.amountOriginal) return curve;
  // Bem acima do valor de hoje: o título paga juros periódicos (CRI, CRA e debêntures costumam pagar a cada 6 meses,
  // no mês do vencimento). A curva recomeça no último pagamento, então conta só os juros desde ele.
  if (curve > market * 1.15 && i.dueDate) {
    let last = i.dueDate;
    while (last > today) last = addMonthsIso(last, -6);
    if (last < i.purchaseDate) last = i.purchaseDate;
    curve = i.amountOriginal * (1 + rate / 100) ** (days(last, today) / 365);
    // Estimativa por baixo (nem todo título paga juros a cada 6 meses): nunca abaixo do valor de mercado.
    return Math.max(curve, market);
  }
  // Ainda muito longe do mercado: houve amortização do principal; fica com o valor de hoje.
  return curve > market * 1.15 || curve < market * 0.85 ? market : curve;
}

/** Ativo em dólar: ganho do ativo em US$, variação do dólar desde a compra e o total em reais. */
export function foreignGain(i: Investment) {
  if (i.currency !== 'USD') return null;
  const qty = i.quantity ?? 0;
  const price = i.price ?? 1;
  const usdPct = i.avgPrice && i.avgPrice > 0 ? (price / i.avgPrice - 1) * 100 : null;
  const usdGain = i.avgPrice ? qty * (price - i.avgPrice) : null;
  const fxPct = i.purchaseFx && i.fxRate ? (i.fxRate / i.purchaseFx - 1) * 100 : null;
  const brlPct = usdPct !== null && fxPct !== null ? ((1 + usdPct / 100) * (1 + fxPct / 100) - 1) * 100 : !i.code ? fxPct : null;
  return { usdValue: qty * price, usdGain, usdPct, fxPct, brlPct };
}

/** Ganho desde a compra: em reais, em % e anualizado (quando há data). */
export function investmentGain(i: Investment, today: string) {
  const orig = i.amountOriginal;
  if (!orig || orig <= 0) return null;
  const gain = i.balance - orig;
  const total = (i.balance / orig - 1) * 100;
  const d = i.purchaseDate ? days(i.purchaseDate, today) : 0;
  // Menos de 6 meses: a oscilação do preço pesa mais que o rendimento, e anualizar distorce.
  const annual = d >= 180 && i.balance > 0 ? ((i.balance / orig) ** (365 / d) - 1) * 100 : null;
  return { gain, totalPct: total, annualPct: annual };
}

/**
 * Valor estimado de uma aplicação numa data passada.
 * - Comprada depois da data: 0 (o dinheiro ainda estava na conta).
 * - Com valor aplicado e data de compra: cresce em ritmo constante do aplicado até o valor de hoje (ou do resgate).
 * - Fundos sem valor aplicado: desconta a rentabilidade dos últimos 12 meses.
 * - Ações/FIIs com fechamento mensal conhecido: quantidade × fechamento.
 */
export function investmentValueAt(i: Investment, date: string, today: string, closes?: Record<string, number>): number {
  if (i.purchaseDate && i.purchaseDate > date) return 0;
  const withdrawn = i.status === 'withdrawn';
  if (withdrawn) {
    if (!i.withdrawnDate || date >= i.withdrawnDate) return 0;
  }
  const endDate = withdrawn ? i.withdrawnDate! : today;
  const endValue = withdrawn ? i.withdrawnAmount ?? 0 : i.balance;
  if (date >= endDate) return endValue;

  const close = i.code && i.quantity ? closes?.[monthOf(date)] : undefined;
  if (close) return i.quantity! * close;

  const orig = i.amountOriginal;
  if (orig && orig > 0 && endValue > 0 && i.purchaseDate) {
    const total = days(i.purchaseDate, endDate);
    if (total <= 0) return endValue;
    return orig * (endValue / orig) ** (days(i.purchaseDate, date) / total);
  }
  const r = i.twelveMonthRate;
  if (r !== null && r !== undefined && r > -100) return endValue / (1 + r / 100) ** (days(date, endDate) / 365);
  return endValue;
}

export interface HistoryInput {
  today: string;
  accounts: Account[];
  investments: Investment[];
  withdrawn: Investment[];
  liabilities: Liability[];
  transactions: Transaction[];
  /** Fechamento mensal por ticker: { PETR4: { '2026-01': 30.1, ... } } */
  closes?: Record<string, Record<string, number>>;
  months?: number;
}

/**
 * Patrimônio no fim de cada mês, reconstruído de trás para frente a partir de hoje:
 * saldo das contas menos os lançamentos posteriores, fatura do cartão idem, aplicações pela estimativa acima.
 * Bens e financiamentos ficam com o valor atual (não há histórico deles).
 */
export function netWorthByMonth(input: HistoryInput): NetWorthMonth[] {
  const at = netWorthAtFactory(input);
  const n = input.months ?? 12;
  const current = monthOf(input.today);
  const rows: NetWorthMonth[] = [];
  for (let k = n - 1; k >= 0; k--) {
    const month = addMonths(current, -k);
    rows.push({ month, ...at(k === 0 ? input.today : monthEnd(month), month, k === 0) });
  }
  return rows;
}

/**
 * Patrimônio em cada dia do mês corrente, do dia 1 até hoje, pela mesma reconstrução do mês a mês.
 * Serve para ver o patrimônio subindo (ou caindo) ao longo do mês.
 */
export function netWorthByDay(input: HistoryInput): (Omit<NetWorthMonth, 'month'> & { date: string })[] {
  const at = netWorthAtFactory(input);
  const month = monthOf(input.today);
  const last = Number(input.today.slice(8, 10));
  const rows = [];
  for (let d = 1; d <= last; d++) {
    const date = `${month}-${String(d).padStart(2, '0')}`;
    rows.push({ date, ...at(date, month, date === input.today) });
  }
  return rows;
}

function netWorthAtFactory(input: HistoryInput) {
  const { today, accounts, liabilities, transactions } = input;
  const allInv = [...input.investments, ...input.withdrawn];
  const flows = fundFlows(transactions, allInv);
  const property = accounts.filter((a) => a.kind === 'bem').reduce((s, a) => s + a.balance, 0);
  const loans = liabilities.reduce((s, l) => s + l.outstanding, 0);

  return (end: string, month: string, isToday: boolean): Omit<NetWorthMonth, 'month'> => {
    // Lançamentos depois da data, somados por conta.
    const after = new Map<string, number>();
    for (const t of transactions) if (t.date > end) after.set(t.accountId, (after.get(t.accountId) ?? 0) + t.amount);

    let cash = 0;
    let cardDebt = 0;
    for (const a of accounts) {
      const later = after.get(a.id) ?? 0;
      if (a.kind === 'conta' || a.kind === 'poupanca') cash += a.balance - later;
      // Compras no cartão são negativas: a fatura de antes = fatura de hoje + compras/pagamentos depois.
      else if (a.kind === 'cartao') cardDebt += Math.max(0, a.balance + later);
    }
    const fxMonth = input.closes?.['USDBRL=X']?.[month];
    const sameMonth = month === monthOf(today);
    const invested =
      allInv.reduce((s, i) => {
        if (i.currency === 'USD') {
          // Exterior: preço do mês em dólar (se houver) × dólar do mês; antes de hoje, sem compras/vendas registradas.
          if (isToday || sameMonth) return s + (i.status === 'withdrawn' ? 0 : i.balance);
          const px = (i.code ? input.closes?.[i.code]?.[month] : i.price) ?? i.price ?? 1;
          const fx = fxMonth ?? i.fxRate ?? 0;
          return s + (i.quantity ?? 0) * px * fx;
        }
        return s + investmentValueAt(i, end, today, i.code ? input.closes?.[i.code] : undefined);
      }, 0) +
      flows.filter((t) => t.date > end).reduce((s, t) => s + t.amount, 0);
    const assets = cash + invested + property;
    const totalLiab = cardDebt + loans;
    return { cash, invested, property, cardDebt, loans, assets, liabilities: totalLiab, netWorth: assets - totalLiab };
  };
}

/**
 * Movimentações de fundos que a estimativa por aplicação não cobre, para desfazer no passado:
 * - resgate de uma aplicação que o banco não lista mais (ex.: fundo zerado): antes dele o dinheiro estava aplicado;
 * - resgates e aplicações parciais em fundos sem valor de compra (o saldo de antes = saldo de hoje + resgates − aplicações).
 * Sem isso o patrimônio pareceria saltar no dia em que o dinheiro cai na conta.
 */
export function fundFlows(transactions: Transaction[], investments: Investment[]): Transaction[] {
  const named = investments.map((i) => ({ name: normalize(i.name), estimated: Boolean(i.amountOriginal && i.purchaseDate), active: i.status !== 'withdrawn' }));
  const hasForeign = investments.some((i) => (i.currency === 'USD' || i.code?.includes('=')) && i.status !== 'withdrawn');
  return transactions.filter((t) => {
    const d = normalize(t.description);
    // Envio de câmbio para a conta internacional: antes dele, o dinheiro ainda não estava lá.
    if (hasForeign && /cambio|remessa internacional|conta internacional|global account/.test(d)) return true;
    if (t.category !== 'Investimentos') return false;
    const m = /^(resgate|aplicacao)\s+(.*)$/.exec(d);
    if (!m || /cashback/.test(d)) return false;
    const words = m[2].split(/[^a-z0-9]+/).filter((w) => w.length >= 3).slice(0, 2);
    if (words.length === 0) return false;
    const match = named.find((n) => words.every((w) => n.name.includes(w)));
    if (!match) return m[1] === 'resgate' && t.amount > 0;
    return match.active && !match.estimated;
  });
}

/** Resumo de cada cartão: fatura, limite, vencimento, gastos do mês e faturas anteriores. */
export function cardSummaries(accounts: Account[], bills: CardBill[], transactions: Transaction[], today: string): CardSummary[] {
  const month = monthOf(today);
  const last = addMonths(month, -1);
  return accounts
    .filter((a) => a.kind === 'cartao')
    .map((a) => {
      const spent = (m: string) =>
        transactions.filter((t) => t.accountId === a.id && monthOf(t.date) === m && isSpending(t)).reduce((s, t) => s - t.amount, 0);
      return {
        id: a.id,
        name: a.name,
        institution: a.institution,
        openBill: a.balance,
        creditLimit: a.creditLimit ?? null,
        availableLimit: a.availableLimit ?? (a.creditLimit ? Math.max(0, a.creditLimit - a.balance) : null),
        dueDate: a.dueDate ?? null,
        minimumPayment: a.minimumPayment ?? null,
        spentThisMonth: spent(month),
        spentLastMonth: spent(last),
        bills: bills
          .filter((b) => b.accountId === a.id)
          .sort((x, y) => x.dueDate.localeCompare(y.dueDate))
          .slice(-12)
          .map((b) => ({ dueDate: b.dueDate, total: b.total })),
      };
    });
}

export interface AssetProjection {
  id: string;
  name: string;
  institution: string;
  assetClass: Investment['assetClass'];
  balance: number;
  /** Taxa anual usada na projeção (%). */
  rate: number;
  /** De onde veio a taxa: contratada, rentabilidade de 12 meses ou CDI (quando não há nenhuma). */
  basis: 'contratada' | 'estimada' | '12 meses' | 'CDI';
  /** Ficha do fundo, quando conhecido. */
  description?: string;
  basisNote?: string;
  /** Quanto deve render no próximo mês. */
  monthlyYield: number;
  /** Valor no fim de cada ano: values[0] = hoje. Depois do vencimento, o dinheiro segue rendendo o CDI projetado. */
  values: number[];
  /** Vencimento e valor líquido estimado naquele dia, para papéis com prazo. */
  dueDate: string | null;
}

/** Fator de crescimento em `years` anos: a taxa do papel até o vencimento e, dali em diante, o CDI (reinvestimento). */
export function growthWithReinvestment(rate: number, yearsToDue: number | null, years: number, cdi: number): number {
  const own = yearsToDue === null ? years : Math.min(years, Math.max(0, yearsToDue));
  return (1 + rate / 100) ** own * (1 + cdi / 100) ** (years - own);
}

/**
 * Projeção de cada aplicação pela própria taxa, ano a ano, sem novos aportes e antes do IR.
 * Taxa: a contratada (CDI e IPCA projetados); se não houver, a rentabilidade de 12 meses
 * (limitada entre -5% e 25% para um ano atípico não distorcer décadas); se não houver nenhuma, o CDI.
 * Papel com vencimento rende a própria taxa só até lá; depois, supõe o dinheiro reinvestido a 100% do CDI projetado.
 */
export function assetProjection(investments: Investment[], r: RateAssumptions, years: number, today = new Date().toISOString().slice(0, 10)): AssetProjection[] {
  return investments
    .filter((i) => i.status !== 'withdrawn' && i.balance > 0)
    .map((i) => {
      const contracted = projectedAnnualRate(i, r);
      const twelve = i.twelveMonthRate;
      const profile = fundProfile(i);
      const [rate, basis]: [number, AssetProjection['basis']] =
        contracted !== null ? [contracted, 'contratada'] : profile ? [profile.expectedRate, 'estimada'] : twelve !== null && twelve !== undefined ? [Math.min(25, Math.max(-5, twelve)), '12 meses'] : [r.cdi, 'CDI'];
      const toDue = i.dueDate ? Math.max(0, days(today, i.dueDate) / 365) : null;
      const values = Array.from({ length: years + 1 }, (_, y) => i.balance * growthWithReinvestment(rate, toDue, y, r.cdi));
      return {
        id: i.id, name: i.name, institution: i.institution, assetClass: i.assetClass, balance: i.balance, rate, basis,
        description: profile?.description, basisNote: profile ? `${profile.basis} · risco ${profile.risk} · ${profile.liquidity}` : undefined,
        monthlyYield: toDue === 0 ? 0 : i.balance * ((1 + rate / 100) ** (1 / 12) - 1), values, dueDate: i.dueDate ?? null,
      };
    })
    .sort((a, b) => b.balance - a.balance);
}

export interface PortfolioEarnings {
  /** Quanto a carteira rendeu em 12 meses sem cair em conta (valorização e juros acumulados), em R$. */
  accrued: number;
  byClass: { assetClass: string; gain: number }[];
  /** Parte estimada pela taxa (fundos e exterior sem histórico). */
  estimated: number;
}

/**
 * Rendimento acumulado da carteira nos últimos 12 meses: valor de hoje (ou do resgate) menos o valor há 12 meses
 * (ou o valor aplicado, se comprou depois). Sem histórico, estima pela taxa do fundo, contratada ou de 12 meses.
 */
export function portfolioEarnings(
  investments: Investment[], withdrawn: Investment[], today: string, r: RateAssumptions, closes: Record<string, Record<string, number>> = {},
): PortfolioEarnings {
  const start = new Date(Date.parse(`${today}T12:00:00Z`) - 365 * 86_400_000).toISOString().slice(0, 10);
  const by = new Map<string, number>();
  let accrued = 0;
  let estimated = 0;
  for (const i of [...investments, ...withdrawn]) {
    const isOut = i.status === 'withdrawn';
    if (isOut && (!i.withdrawnDate || i.withdrawnDate < start)) continue;
    const end = isOut ? i.withdrawnAmount ?? 0 : i.balance;
    if (end <= 0) continue;
    const boughtInPeriod = !!i.purchaseDate && i.purchaseDate > start;
    let gain: number | null = null;
    if (boughtInPeriod && i.amountOriginal) gain = end - i.amountOriginal;
    else if (i.purchaseDate || i.twelveMonthRate != null || (i.code && closes[i.code])) {
      const before = investmentValueAt(i, start, today, i.code ? closes[i.code] : undefined);
      if (before > 0 && before !== end) gain = end - before;
    }
    if (gain === null && !isOut) {
      const rate = projectedAnnualRate(i, r) ?? fundProfile(i)?.expectedRate ?? i.twelveMonthRate ?? null;
      if (rate !== null) {
        const years = i.purchaseDate && i.purchaseDate > start ? (Date.parse(today) - Date.parse(i.purchaseDate)) / (365 * 86_400_000) : 1;
        gain = end - end / (1 + rate / 100) ** years;
        estimated += gain;
      }
    }
    if (gain === null) continue;
    accrued += gain;
    by.set(i.assetClass, (by.get(i.assetClass) ?? 0) + gain);
  }
  return { accrued, estimated, byClass: [...by.entries()].map(([assetClass, gain]) => ({ assetClass, gain })).sort((a, b) => b.gain - a.gain) };
}
