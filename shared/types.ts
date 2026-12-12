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
  'Mercado',
  'Restaurantes e delivery',
  'Transporte',
  'Saúde',
  'Educação',
  'Lazer',
  'Assinaturas',
  'Compras',
  'Viagem',
  'Tarifas e juros',
  'Impostos',
  'Outros gastos',
  'Salário e renda',
  'Transferências',
  'Investimentos',
  'Pagamento de fatura',
] as const;
export type Category = (typeof CATEGORIES)[number];

/** Categorias que não são consumo (não entram no total de gastos). */
export const NON_SPENDING: ReadonlySet<Category> = new Set<Category>([
  'Salário e renda',
  'Transferências',
  'Investimentos',
  'Pagamento de fatura',
]);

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

export type Targets = Partial<Record<AssetClass, number>>;
export type Budgets = Partial<Record<Category, number>>;

export type SuggestionKind = 'gasto' | 'carteira' | 'reserva' | 'divida';
export interface Suggestion {
  kind: SuggestionKind;
  priority: 1 | 2 | 3;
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

export interface Dashboard {
  month: string;
  netWorth: { assets: number; liabilities: number; netWorth: number; cash: number; invested: number; property: number };
  history: Snapshot[];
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
  lastSync: { pluggy: string | null; quotes: string | null; error: string | null };
}
