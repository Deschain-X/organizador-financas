// Tipos compartilhados entre servidor e interface.

export type Source = 'pluggy' | 'manual' | 'import';

/** 'bem' = imóvel, carro ou outro bem (entra no patrimônio, não no caixa). */
export type AccountKind = 'conta' | 'poupanca' | 'cartao' | 'bem';

export interface Account {
  id: string;
  source: Source;
  institution: string;
  name: string;
  kind: AccountKind;
  /** Para cartão: valor da fatura em aberto (positivo = dívida). */
  balance: number;
  updatedAt: string;
  /** Só cartão: limite total e disponível, vencimento e pagamento mínimo da fatura atual. */
  creditLimit?: number | null;
  availableLimit?: number | null;
  dueDate?: string | null;
  minimumPayment?: number | null;
}

export interface CardBill {
  id: string;
  accountId: string;
  /** YYYY-MM-DD */
  dueDate: string;
  total: number;
  minimum: number | null;
}

export interface CardSummary {
  id: string;
  name: string;
  institution: string;
  /** Fatura em aberto (positivo = dívida). */
  openBill: number;
  creditLimit: number | null;
  availableLimit: number | null;
  dueDate: string | null;
  minimumPayment: number | null;
  spentThisMonth: number;
  spentLastMonth: number;
  bills: { dueDate: string; total: number }[];
}

export interface Transaction {
  id: string;
  accountId: string;
  /** YYYY-MM-DD */
  date: string;
  description: string;
  /** Negativo = saída de dinheiro (gasto), positivo = entrada. */
  amount: number;
  category: Category;
  source: Source;
}

export const CATEGORIES = [
  'Moradia',
  'Contas da casa',
  'Faxina',
  'Mercado',
  'Restaurantes e delivery',
  'Carro',
  'Transporte',
  'Saúde',
  'Educação',
  'Lazer',
  'Esporte',
  'Assinaturas',
  'Compras',
  'Viagem',
  'Tarifas e juros',
  'Impostos',
  'Consultório',
  'Outros gastos',
  'Salário e renda',
  'Atendimentos',
  'Transferências',
  'Investimentos',
  'Pagamento de fatura',
  'Ignorado',
] as const;
export type Category = (typeof CATEGORIES)[number];

/** Categorias que não são consumo (não entram no total de gastos). */
export const NON_SPENDING: ReadonlySet<Category> = new Set<Category>([
  'Salário e renda',
  'Atendimentos',
  'Transferências',
  'Investimentos',
  'Pagamento de fatura',
  'Ignorado',
]);

/** Categorias de ganho (entram na renda). */
export const INCOME: ReadonlySet<Category> = new Set<Category>(['Salário e renda', 'Atendimentos']);

export const ASSET_CLASSES = [
  'Renda fixa',
  'Tesouro Direto',
  'Ações',
  'FIIs',
  'Fundos',
  'Previdência',
  'Exterior',
  'Outros',
] as const;
export type AssetClass = (typeof ASSET_CLASSES)[number];

export interface Investment {
  id: string;
  source: Source;
  institution: string;
  name: string;
  /** Ticker da B3 quando houver (ex.: PETR4, HGLG11). */
  code: string | null;
  assetClass: AssetClass;
  quantity: number | null;
  price: number | null;
  balance: number;
  updatedAt: string;
  /** Valor aplicado na compra. */
  amountOriginal?: number | null;
  /** YYYY-MM-DD */
  purchaseDate?: string | null;
  dueDate?: string | null;
  /** Indexador (CDI, IPCA, ...) e taxas como o banco informa. */
  rateType?: string | null;
  /** % do indexador (ex.: 110 = 110% do CDI). */
  rate?: number | null;
  /** Taxa fixa ao ano em % (pré ou spread sobre o indexador). */
  fixedRate?: number | null;
  /** Rentabilidade dos últimos 12 meses em % (fundos). */
  twelveMonthRate?: number | null;
  /** 'withdrawn' = resgatado por completo (só entra na evolução do patrimônio). */
  status?: 'active' | 'withdrawn';
  withdrawnDate?: string | null;
  withdrawnAmount?: number | null;
  /** 'USD' = ativo no exterior: price e avgPrice em dólar, balance em reais (quantidade × preço × dólar). */
  currency?: 'BRL' | 'USD';
  /** Preço médio de compra, na moeda do ativo. */
  avgPrice?: number | null;
  /** Cotação do dólar usada no balance. */
  fxRate?: number | null;
  /** Dólar na data da compra (para separar a variação cambial). */
  purchaseFx?: number | null;
  /** Instituição onde a aplicação está guardada (a conexão do banco/corretora), quando difere do emissor. */
  custody?: string | null;
  /** Código do título como o banco informa (CETIP/ISIN/CNPJ); liga os pagamentos de juros e amortização ao ativo. */
  ref?: string | null;
  /** Fundos com vários aportes/resgates: custo médio das cotas de hoje e data média das compras (só para a ficha). */
  costBasis?: number | null;
  costDate?: string | null;
  /** Valor bruto, antes do IR estimado (como o banco mostra). */
  gross?: number | null;
}

export interface Liability {
  id: string;
  source: Source;
  institution: string;
  name: string;
  outstanding: number;
  installment: number | null;
  remainingInstallments: number | null;
  /** Taxa anual em % (ex.: 9.5). */
  annualRate: number | null;
}

export interface Snapshot {
  date: string;
  assets: number;
  liabilities: number;
  netWorth: number;
}

export interface NetWorthMonth {
  month: string;
  /** registrado = saldo real gravado no fim do mês; estimado = reconstruído a partir de hoje. */
  source?: 'registrado' | 'estimado';
  cash: number;
  invested: number;
  property: number;
  cardDebt: number;
  loans: number;
  assets: number;
  liabilities: number;
  netWorth: number;
}

export type Targets =Partial<Record<AssetClass, number>>;
export type Budgets = Partial<Record<Category, number>>;

/** Para onde um aviso ou sugestão leva (aba e subaba da interface). */
export interface NavTarget { tab: 'home' | 'networth' | 'spending' | 'cards' | 'portfolio' | 'projection' | 'radar' | 'settings'; sub?: string }

export type SuggestionKind = 'gasto' | 'carteira' | 'reserva' | 'divida';
export interface Suggestion {
  /** Identidade estável, para marcar como feito ou adiar. Itens do mês levam o mês na chave. */
  key: string;
  kind: SuggestionKind;
  priority: 1 | 2 | 3;
  target: NavTarget;
  title: string;
  detail: string;
  /** Economia mensal estimada ou valor a movimentar, quando fizer sentido. */
  amount?: number;
}

export interface CategorySpend {
  category: Category;
  total: number;
  average3m: number;
  budget: number | null;
}

export interface AllocationRow {
  assetClass: AssetClass;
  value: number;
  pct: number;
  targetPct: number | null;
  /** Valor a aplicar (+) ou resgatar (-) para chegar à meta. */
  diff: number | null;
}

/** Gasto fixo que não vem de banco conectado (ex.: parcela do financiamento): vira um lançamento por mês. */
export interface FixedExpense {
  id: string;
  description: string;
  /** Valor mensal, positivo. */
  amount: number;
  category: Category;
  /** Dia do mês em que cai. */
  day: number;
  /** Primeiro mês (AAAA-MM). */
  since: string;
}

/** Meta acompanhada no app. 'divida' = zerar o saldo devedor; as outras = chegar ao valor-alvo. */
export interface Goal {
  id: string;
  name: string;
  kind: 'patrimonio' | 'investido' | 'reserva' | 'divida';
  /** Valor-alvo em reais (0 para dívida). */
  target: number;
  /** Prazo (AAAA-MM), opcional. */
  deadline?: string | null;
  /** Dívida acompanhada (vazio = todas). */
  liabilityId?: string | null;
  /** Reserva: aplicações que contam, além do dinheiro em conta. */
  investmentIds?: string[];
  /** Valor no dia em que a meta foi criada, para medir o avanço. */
  startValue: number;
  /** YYYY-MM-DD */
  startDate: string;
}

export interface Dashboard {
  month: string;
  netWorth: { assets: number; liabilities: number; netWorth: number; cash: number; invested: number; property: number };
  history: Snapshot[];
  /** Patrimônio no fim de cada um dos últimos 12 meses (estimativa reconstruída). */
  netWorthMonthly: NetWorthMonth[];
  /** Patrimônio em cada dia do mês corrente, até hoje (estimativa reconstruída). */
  netWorthDaily: (Omit<NetWorthMonth, 'month'> & { date: string })[];
  cards: CardSummary[];
  /** Projeções usadas no valor no vencimento (% ao ano). */
  rates: { cdi: number; ipca: number; /** Origem de cada taxa, em texto ("CDI de 23/12/2026, Banco Central"). */ source?: { cdi: string; ipca: string; auto: boolean } };
  spending: {
    income: number;
    expenses: number;
    savingsRate: number | null;
    byCategory: CategorySpend[];
    monthly: { month: string; income: number; expenses: number }[];
  };
  allocation: AllocationRow[];
  suggestions: Suggestion[];
  accounts: Account[];
  investments: Investment[];
  liabilities: Liability[];
  recentTransactions: Transaction[];
  fixedExpenses: FixedExpense[];
  /** Assinaturas marcadas como canceladas: chave do comerciante → data em que marcou. */
  cancelledSubs: Record<string, string>;
  /** Rendimento da carteira em 12 meses que não caiu em conta. */
  portfolioEarnings: { accrued: number; estimated: number; byClass: { assetClass: string; gain: number }[] };
  /** Patrimônio mês a mês com a renda fixa na curva (mesma reconstrução, partindo do valor na curva de hoje). */
  netWorthMonthlyCurve?: Dashboard['netWorthMonthly'];
  portfolioEarningsCurve?: { accrued: number; estimated: number; byClass: { assetClass: string; gain: number }[] };
  /** Preenchido no navegador: a base única da carteira no modo escolhido (shared/model.ts). */
  model?: import('./model').Model;
  /** CDI acumulado por dia útil [data, índice], do Banco Central. */
  cdiIndex: [string, number][];
  /** Primeiro dia em que o app registrou cada aplicação (valor líquido e bruto), para medir dali em diante. */
  firstSeen?: Record<string, { date: string; balance: number; gross: number | null }>;
  /** Sinal de mercado do dia por emissor (radar), para o score de crédito acompanhar cada importação. */
  creditMarket?: import('./credit-market').CreditMarket;
  /** IPCA acumulado no fim de cada mês [data, índice], do Banco Central (IBGE); meses sem número oficial usam a projeção. */
  ipcaIndex: [string, number][];
  /** Último mês com IPCA oficial (AAAA-MM); null = tudo pela projeção. */
  ipcaOfficialThrough: string | null;
  goals: Goal[];
  /** Avisos e sugestões marcados como feito ou adiados: chave → até quando somem. */
  dismissed: Record<string, { status: 'feito' | 'adiado'; until: string }>;
  /** Rentabilidade da carteira mês a mês, com o que já foi resgatado (a mercado). */
  monthlyReturns: import('./returns').MonthReturn[];
  lastSync: { pluggy: string | null; quotes: string | null; error: string | null };
}
