import { PluggyClient } from 'pluggy-sdk';
import type {
  Account as PAccount,
  CreditCardBills,
  Investment as PInvestment,
  InvestmentTransaction,
  Loan,
  Transaction as PTransaction,
} from 'pluggy-sdk';
import { assetClassFromPluggy, categorize, normalize } from '../shared/categorize';
import type { Account, CardBill, Investment, Liability, Transaction } from '../shared/types';
import type { DB } from './db';

/** Só o que usamos do cliente do Pluggy (facilita testar com um falso). */
export interface PluggyLike {
  fetchItem(id: string): Promise<{ connector: { name: string } }>;
  fetchAccounts(itemId: string): Promise<{ results: PAccount[] }>;
  fetchAllTransactions(accountId: string, options?: { dateFrom?: string }): Promise<PTransaction[]>;
  fetchInvestments(itemId: string): Promise<{ results: PInvestment[] }>;
  fetchLoans(itemId: string): Promise<{ results: Loan[] }>;
  fetchCreditCardBills?(accountId: string): Promise<{ results: CreditCardBills[] }>;
  fetchInvestmentTransactions?(investmentId: string): Promise<{ results: InvestmentTransaction[] }>;
  createConnectToken?(itemId?: string): Promise<{ accessToken: string }>;
}

export function pluggyFromEnv(): PluggyLike | null {
  const { PLUGGY_CLIENT_ID, PLUGGY_CLIENT_SECRET } = process.env;
  if (!PLUGGY_CLIENT_ID || !PLUGGY_CLIENT_SECRET) return null;
  return new PluggyClient({ clientId: PLUGGY_CLIENT_ID, clientSecret: PLUGGY_CLIENT_SECRET }) as unknown as PluggyLike;
}

export function itemIdsFromEnv(): string[] {
  return (process.env.PLUGGY_ITEM_IDS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Conexões salvas pelo botão "Conectar banco" do app, somadas às do .env. */
export function allItemIds(db: DB): string[] {
  return [...new Set([...itemIdsFromEnv(), ...db.getSetting<string[]>('pluggyItems', [])])];
}

const isoDate = (d: Date | string) => new Date(d).toISOString().slice(0, 10);
const monthDiff = (from: string, to: string) => {
  const [y1, m1] = from.slice(0, 7).split('-').map(Number);
  const [y2, m2] = to.slice(0, 7).split('-').map(Number);
  return (y2 - y1) * 12 + (m2 - m1);
};
const isoOrNull =(d: Date | string | null | undefined) => (d ? isoDate(d) : null);

export function mapAccount(a: PAccount, institution: string, now: string): Account {
  const kind = a.type === 'CREDIT' ? 'cartao' : a.subtype === 'SAVINGS_ACCOUNT' ? 'poupanca' : 'conta';
  const cd = a.creditData;
  // Alguns bancos só informam o limite na lista detalhada do Open Finance.
  const total = cd?.disaggregatedCreditLimits?.find((l) => l.creditLineLimitType === 'LIMITE_CREDITO_TOTAL') ?? cd?.disaggregatedCreditLimits?.[0];
  return {
    id: `pluggy:${a.id}`,
    source: 'pluggy',
    institution,
    name: a.marketingName ?? a.name,
    kind,
    // No cartão o saldo do Pluggy é a fatura em aberto (valor positivo = dívida).
    balance: kind === 'cartao' ? Math.abs(a.balance) : a.balance,
    updatedAt: now,
    creditLimit: cd?.creditLimit ?? total?.limitAmount ?? null,
    availableLimit: cd?.availableCreditLimit ?? total?.availableAmount ?? null,
    dueDate: isoOrNull(cd?.balanceDueDate),
    minimumPayment: cd?.minimumPayment ?? null,
  };
}

export function mapBill(b: CreditCardBills, accountId: string): CardBill {
  return { id: `pluggy:${b.id}`, accountId: `pluggy:${accountId}`, dueDate: isoDate(b.dueDate), total: b.totalAmount, minimum: b.minimumPaymentAmount };
}

const onlyDigits = (s?: string | null) => (s ?? '').replace(/\D/g, '');
const OWN_INSTITUTIONS = /\bxp\b|nu ?pagamentos|nubank|banco do brasil|caixa economica|\bcef\b|corretora|investimentos/i;

/**
 * Pix e transferências: entre contas suas não é gasto; para empresa ou outra pessoa é gasto (compra por Pix,
 * pagamento de serviço). Devolve null quando não é transferência.
 */
export function classifyTransfer(t: PTransaction, ownerDoc: string | null, amount: number, ownerName: string | null = null): { category: Transaction['category']; description: string } | null {
  const isTransfer = /\bpix\b|transfer|\bted\b|\bdoc\b/i.test(`${t.description} ${t.operationType ?? ''}`) || t.operationType === 'PIX';
  if (!isTransfer) return null;
  const pd = t.paymentData;
  const other = amount < 0 ? pd?.receiver : pd?.payer;
  const me = amount < 0 ? pd?.payer : pd?.receiver;
  const otherDoc = onlyDigits(other?.documentNumber?.value);
  const myDoc = onlyDigits(me?.documentNumber?.value) || onlyDigits(ownerDoc);
  // Sem dados do Pix, o nome vem na descrição: "Transferência Recebida|NOME", "Transferência enviada pelo Pix|NOME".
  const fromDesc = t.description.match(/transfer[eê]ncia (?:enviada|recebida)(?: pelo pix)?\s*\|\s*(.+)$/i)?.[1]?.trim();
  const name = other?.name?.trim() || fromDesc;
  const words = (s: string) => normalize(s).split(/\s+/).filter(Boolean);
  const nameIsOwner = !!(name && ownerName && (() => {
    const [a, b] = [words(name), words(ownerName)];
    return a[0] === b[0] && (a.length < 2 || b.length < 2 || a[1] === b[1] || a.at(-1) === b.at(-1));
  })());
  const sameOwner = (otherDoc && myDoc && otherDoc === myDoc) || (!otherDoc && nameIsOwner) || /mesma titularidade|same person|entre contas/i.test(`${t.description} ${t.category ?? ''}`);
  if (sameOwner) {
    return { category: 'Transferências', description: name ? `${amount < 0 ? 'Pix para' : 'Pix de'} ${name}` : t.description };
  }
  if (amount > 0) {
    // Pix recebido de pessoa física = pagamento de atendimento do consultório (ganho). De empresa ou sem dados, transferência.
    const fromPerson = name && other?.documentNumber?.type !== 'CNPJ' && !OWN_INSTITUTIONS.test(name);
    return { category: fromPerson ? 'Atendimentos' : 'Transferências', description: name ? `Pix de ${name}` : t.description };
  }
  // Saída para terceiros
  const label = name ? `Pix para ${name}` : t.description;
  if ((other?.documentNumber?.type === 'CNPJ' && name && OWN_INSTITUTIONS.test(name)) || (!name && OWN_INSTITUTIONS.test(t.description))) {
    return { category: 'Transferências', description: label }; // aporte em corretora/banco
  }
  const byName = name ? categorize(name, amount) : 'Outros gastos';
  const category = byName === 'Transferências' || byName === 'Salário e renda' ? 'Outros gastos' : byName;
  return { category, description: label };
}

export function mapTransaction(t: PTransaction, isCard = false, ownerDoc: string | null = null, ownerName: string | null = null): Transaction {
  // Alguns cartões (XP) mandam o estorno da anuidade como débito; estorno é sempre crédito.
  const isRefund = isCard && /^est\b|estorno/i.test(t.description.trim());
  // Compra em moeda estrangeira: amount vem em dólar; o valor em reais está em amountInAccountCurrency.
  const foreign = !!t.currencyCode && t.currencyCode !== 'BRL' && !!t.amountInAccountCurrency;
  const value = foreign ? t.amountInAccountCurrency! : t.amount;
  const amount = t.type === 'DEBIT' && !isRefund ? -Math.abs(value) : Math.abs(value);
  const cc = t.creditCardMetadata;
  // Compra parcelada: cada parcela conta no mês em que entra na fatura, não no dia da compra.
  const installments = cc?.totalInstallments && cc.totalInstallments > 1 ? cc : null;
  const base = t.merchant?.name || t.description;
  // Parcela futura ainda pendente: o banco não manda o número da parcela, só a fatura em que ela vai entrar.
  // Se essa fatura é 2+ meses depois da compra, é parcela: conta no mês da fatura.
  const billPost = (cc as { billPostDate?: string } | null)?.billPostDate;
  const monthsAhead = billPost ? monthDiff(isoDate(cc?.purchaseDate ?? t.date), billPost) : 0;
  const futureInstallment = !installments && t.status === 'PENDING' && billPost && monthsAhead >= 2;
  const description = installments
    ? `${base} (parcela ${installments.installmentNumber ?? '?'}/${installments.totalInstallments})`
    : futureInstallment
      ? `${base} (parcela prevista)`
      : base;
  return {
    id: `pluggy:${t.id}`,
    accountId: `pluggy:${t.accountId}`,
    date: futureInstallment ? isoDate(billPost!) : isoDate(installments ? t.date : cc?.purchaseDate ?? t.date),
    ...(() => {
      const transfer = isCard ? null : classifyTransfer(t, ownerDoc, amount, ownerName);
      // Compras de renda fixa/pagamento de fatura têm prioridade sobre a regra de Pix.
      const byText = categorize(`${description} ${t.description}`, amount, t.category, isCard);
      if (transfer && !['Investimentos', 'Pagamento de fatura'].includes(byText)) return transfer;
      return { description, category: byText };
    })(),
    amount,
    source: 'pluggy',
  };
}

export function mapInvestment(i: PInvestment, fallbackInstitution: string, now: string): Investment {
  return {
    id: `pluggy:${i.id}`,
    source: 'pluggy',
    institution: i.institution?.name ?? fallbackInstitution,
    // Onde a aplicação está guardada (a conexão), não o emissor do título.
    custody: fallbackInstitution,
    // Bruto antes do IR estimado (é o "saldo" que a XP mostra nos CDBs); balance é o líquido.
    gross: i.amount ?? null,
    ref: i.code ?? null,
    name: i.name,
    // Só ativos de bolsa têm ticker cotável; debêntures, CRIs etc. trazem códigos que não estão na B3 à vista.
    code: i.code && /^[A-Z]{4}\d{1,2}$/.test(i.code) && (i.type === 'EQUITY' || i.type === 'ETF') ? i.code : null,
    assetClass: assetClassFromPluggy(i.type, i.subtype, i.name),
    quantity: i.quantity,
    price: i.value,
    balance: i.balance,
    updatedAt: now,
    amountOriginal: i.amountOriginal ?? null,
    purchaseDate: isoOrNull(i.purchaseDate),
    dueDate: isoOrNull(i.dueDate),
    rateType: i.rateType ?? null,
    rate: i.rate ?? null,
    fixedRate: i.fixedAnnualRate ?? null,
    twelveMonthRate: i.lastTwelveMonthsRate ?? i.annualRate ?? null,
    status: i.status === 'TOTAL_WITHDRAWAL' ? 'withdrawn' : 'active',
    withdrawnDate: null,
    withdrawnAmount: null,
  };
}

/** Data e valor do resgate total, pelas movimentações do investimento (a última venda). */
export function withdrawalFrom(txs: InvestmentTransaction[]): { date: string; amount: number } | null {
  const sells = txs.filter((t) => t.type === 'SELL' || (!t.type && t.movementType === 'DEBIT')).sort((a, b) => +new Date(b.date) - +new Date(a.date));
  if (!sells.length) return null;
  const last = isoDate(sells[0].date);
  const amount = sells.filter((t) => isoDate(t.date) === last).reduce((s, t) => s + Math.abs(t.netAmount ?? t.amount ?? 0), 0);
  return { date: last, amount };
}

/**
 * Valor aplicado e data da compra, pelas movimentações (para fundos que não informam).
 * Uma compra só: valor e data dela. Várias compras ou resgates: custo = cotas de hoje × preço médio das compras,
 * e a data é a média das compras pesada pelo valor (para o "ao ano" fazer sentido).
 */
export function purchaseFrom(txs: InvestmentTransaction[], currentQty?: number | null): { date: string; amount: number; multi?: boolean } | null {
  const buys = txs.filter((t) => t.type === 'BUY' || (!t.type && t.movementType === 'CREDIT'));
  if (!buys.length) return null;
  const sells = txs.filter((t) => t.type === 'SELL' || (!t.type && t.movementType === 'DEBIT'));
  const amt = (t: InvestmentTransaction) => Math.abs(t.netAmount ?? t.amount ?? 0);
  if (buys.length === 1 && !sells.length) return amt(buys[0]) > 0 ? { date: isoDate(buys[0].date), amount: amt(buys[0]) } : null;
  const buyQty = buys.reduce((s, t) => s + Math.abs(t.quantity ?? 0), 0);
  const buyAmt = buys.reduce((s, t) => s + amt(t), 0);
  // Sem quantidades não dá para separar o custo do que foi resgatado.
  if (sells.length && (!buyQty || !currentQty)) return null;
  const amount = sells.length ? currentQty! * (buyAmt / buyQty) : buyAmt;
  const avgTime = buys.reduce((s, t) => s + new Date(t.date).getTime() * amt(t), 0) / buyAmt;
  return amount > 0 ? { date: new Date(avgTime).toISOString().slice(0, 10), amount, multi: true } : null;
}

/** Converte a taxa do contrato para % ao ano (o Open Finance pode mandar fração e/ou taxa mensal). */
export function loanAnnualRate(loan: Loan): number | null {
  const r = loan.interestRates?.find((x) => x.preFixedRate !== null) ?? loan.interestRates?.[0];
  const raw = r?.preFixedRate ?? r?.postFixedRate ?? null;
  if (raw === null || raw === undefined) return loan.CET !== null ? toPct(loan.CET) : null;
  const pct = toPct(raw);
  const monthly = r?.taxPeriodicity === 'MONTHLY';
  return monthly ? ((1 + pct / 100) ** 12 - 1) * 100 : pct;
}
const toPct = (v: number) => (Math.abs(v) < 1 ? v * 100 : v);

export function mapLoan(l: Loan, institution: string): Liability {
  return {
    id: `pluggy:${l.id}`,
    source: 'pluggy',
    institution,
    name: l.productName || 'Empréstimo',
    outstanding: l.payments?.contractOutstandingBalance ?? l.contractAmount ?? 0,
    installment: null,
    remainingInstallments: l.installments?.dueInstallments ?? l.installments?.contractRemainingNumber ?? null,
    annualRate: loanAnnualRate(l),
  };
}

export async function syncPluggy(db: DB, client: PluggyLike, itemIds: string[], monthsBack = 12) {
  const now = new Date().toISOString();
  const from = new Date();
  from.setMonth(from.getMonth() - monthsBack);
  const dateFrom = isoDate(from);
  const counts = { accounts: 0, transactions: 0, investments: 0, loans: 0 };

  for (const itemId of itemIds) {
    const item = await client.fetchItem(itemId);
    const connectorName = item.connector.name;

    const accounts = (await client.fetchAccounts(itemId)).results;
    // Pelo MeuPluggy o conector se chama "MeuPluggy"; o nome do banco vem do produto.
    const institution = /meu ?pluggy/i.test(connectorName) ? accounts[0]?.marketingName?.split(' ')[0] ?? connectorName : connectorName;
    for (const a of accounts) {
      db.upsertAccount(mapAccount(a, institution, now));
      counts.accounts++;
      const txs = await client.fetchAllTransactions(a.id, { dateFrom });
      for (const t of txs) {
        db.upsertTransaction(mapTransaction(t, a.type === 'CREDIT', a.taxNumber ?? null, a.owner ?? null));
        counts.transactions++;
      }
      if (a.type === 'CREDIT' && client.fetchCreditCardBills) {
        try {
          for (const b of (await client.fetchCreditCardBills(a.id)).results) db.upsertCardBill(mapBill(b, a.id));
        } catch (e) {
          console.warn(`[pluggy] faturas indisponíveis para ${a.marketingName ?? a.name}:`, (e as Error).message);
        }
      }
    }

    // Investimentos e empréstimos são opcionais: nem todo banco libera esses produtos.
    try {
      const known = new Map(db.withdrawnInvestments().map((w) => [w.id, w]));
      for (const i of (await client.fetchInvestments(itemId)).results) {
        const inv = mapInvestment(i, institution, now);
        if (inv.status === 'withdrawn') {
          // Resgatado: guarda quando e quanto saiu, para a evolução do patrimônio. Busca só uma vez.
          if (!known.get(inv.id)?.withdrawnDate && client.fetchInvestmentTransactions) {
            const w = withdrawalFrom((await client.fetchInvestmentTransactions(i.id).catch(() => ({ results: [] }))).results);
            if (w) Object.assign(inv, { withdrawnDate: w.date, withdrawnAmount: w.amount });
          }
          db.upsertInvestment(inv);
          continue;
        }
        // Fundo sem valor aplicado/data de compra: busca as movimentações uma vez por mês e completa.
        if ((!inv.amountOriginal || !inv.purchaseDate) && client.fetchInvestmentTransactions) {
          const cache = db.getSetting<Record<string, { checked: string; date?: string; amount?: number; multi?: boolean }>>('investmentPurchases2', {});
          let c = cache[inv.id];
          if (!c || c.checked < now.slice(0, 7)) {
            const p = purchaseFrom((await client.fetchInvestmentTransactions(i.id).catch(() => ({ results: [] }))).results, inv.quantity);
            c = { checked: now.slice(0, 7), ...(p ?? {}) };
            cache[inv.id] = c;
            db.setSetting('investmentPurchases2', cache);
          }
          // Compra única: vira o aplicado/data de compra do ativo. Vários aportes e resgates: o custo médio fica só
          // para a ficha (costBasis no painel); a evolução do patrimônio segue desfazendo os resgates, como antes.
          if (!c.multi) {
            if (c.amount && !inv.amountOriginal) inv.amountOriginal = c.amount;
            if (c.date && !inv.purchaseDate) inv.purchaseDate = c.date;
          }
        }
        db.upsertInvestment(inv);
        counts.investments++;
      }
    } catch (e) {
      console.warn(`[pluggy] investimentos indisponíveis para ${institution}:`, (e as Error).message);
    }
    try {
      for (const l of (await client.fetchLoans(itemId)).results) {
        db.upsertLiability(mapLoan(l, institution));
        counts.loans++;
      }
    } catch (e) {
      console.warn(`[pluggy] empréstimos indisponíveis para ${institution}:`, (e as Error).message);
    }
  }
  db.pairReversals();
  return counts;
}
