// Ícone e cor de cada categoria, usados na tela de Gastos e nas movimentações.
import { ArrowLeftRight, BadgePercent, Banknote, BookOpen, BriefcaseMedical, Building2, CarFront, EyeOff, Gift, House, Landmark, Luggage, MonitorPlay, Pill, Pizza, PlugZap, Popcorn, Scale, Shapes, ShoppingCart, Sparkles, Stethoscope, TramFront, TrendingUp, Volleyball, Wallet, type LucideIcon } from 'lucide-react';
import type { Category } from '../shared/types';

export const CATEGORY_META: Record<Category, { icon: LucideIcon; color: string }> = {
  Moradia: { icon: House, color: '#4553d6' },
  'Contas da casa': { icon: PlugZap, color: '#0f7c8c' },
  Faxina: { icon: Sparkles, color: '#5b8def' },
  Mercado: { icon: ShoppingCart, color: '#3f8f5a' },
  'Restaurantes e delivery': { icon: Pizza, color: '#d0702c' },
  Carro: { icon: CarFront, color: '#3a339f' },
  Transporte: { icon: TramFront, color: '#6a5fd0' },
  Saúde: { icon: Pill, color: '#c94a5e' },
  Educação: { icon: BookOpen, color: '#7b52b8' },
  Lazer: { icon: Popcorn, color: '#c0558f' },
  Esporte: { icon: Volleyball, color: '#2f9a86' },
  Assinaturas: { icon: MonitorPlay, color: '#9a5ac2' },
  Compras: { icon: Gift, color: '#c99a1c' },
  Viagem: { icon: Luggage, color: '#2a8fc4' },
  'Tarifas e juros': { icon: BadgePercent, color: '#b0413e' },
  Impostos: { icon: Scale, color: '#6b6157' },
  Consultório: { icon: BriefcaseMedical, color: '#8a6d1e' },
  'Outros gastos': { icon: Shapes, color: '#7a8499' },
  'Salário e renda': { icon: Banknote, color: '#15803d' },
  Atendimentos: { icon: Stethoscope, color: '#a27712' },
  Transferências: { icon: ArrowLeftRight, color: '#64748b' },
  Investimentos: { icon: TrendingUp, color: '#8f3fc4' },
  'Pagamento de fatura': { icon: Wallet, color: '#64748b' },
  Ignorado: { icon: EyeOff, color: '#94a3b8' },
};

/** Grupos de gasto, para ver o mês em blocos (essencial, estilo de vida...). */
export const CATEGORY_GROUPS: { label: string; categories: Category[] }[] = [
  { label: 'Essenciais', categories: ['Moradia', 'Contas da casa', 'Faxina', 'Mercado', 'Saúde', 'Educação'] },
  { label: 'Carro e transporte', categories: ['Carro', 'Transporte'] },
  { label: 'Estilo de vida', categories: ['Restaurantes e delivery', 'Lazer', 'Esporte', 'Assinaturas', 'Compras', 'Viagem'] },
  { label: 'Trabalho e impostos', categories: ['Consultório', 'Impostos', 'Tarifas e juros'] },
];
export const groupOf = (c: Category) => CATEGORY_GROUPS.find((g) => g.categories.includes(c))?.label ?? 'Outros';

export const ACCOUNT_ICON = { conta: Landmark, poupanca: Landmark, cartao: Building2, bem: House } as const;

/** Selo da categoria: quadrado arredondado em degradê na cor dela, com borda, brilho e o ícone em branco. */
export function CatIcon({ category, size = 32 }: { category: Category; size?: number }) {
  const m = CATEGORY_META[category] ?? CATEGORY_META['Outros gastos'];
  const I = m.icon;
  return (
    <span className="cat-ic" style={{ width: size, height: size, '--c': m.color } as React.CSSProperties} aria-hidden>
      <I size={Math.round(size * 0.54)} strokeWidth={2} />
    </span>
  );
}
