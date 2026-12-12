// Ícone e cor de cada categoria, usados na tela de Gastos e nas movimentações.
import { ArrowLeftRight, Briefcase, Building2, Bus, Car, CircleDollarSign, Dumbbell, EyeOff, Film, GraduationCap, HeartPulse, House, Landmark, Plane, Receipt, Repeat, ShoppingBag, ShoppingBasket, SprayCan, Stethoscope, Tag, TrendingUp, Utensils, Wallet, Zap, type LucideIcon } from 'lucide-react';
import type { Category } from '../shared/types';

export const CATEGORY_META: Record<Category, { icon: LucideIcon; color: string }> = {
  Moradia: { icon: House, color: '#2b4fc7' },
  'Contas da casa': { icon: Zap, color: '#0f7c8c' },
  Faxina: { icon: SprayCan, color: '#5b8def' },
  Mercado: { icon: ShoppingBasket, color: '#3f8f5a' },
  'Restaurantes e delivery': { icon: Utensils, color: '#d0702c' },
  Carro: { icon: Car, color: '#1d3a8a' },
  Transporte: { icon: Bus, color: '#6a5fd0' },
  Saúde: { icon: HeartPulse, color: '#c94a5e' },
  Educação: { icon: GraduationCap, color: '#7b52b8' },
  Lazer: { icon: Film, color: '#c0558f' },
  Esporte: { icon: Dumbbell, color: '#2f9a86' },
  Assinaturas: { icon: Repeat, color: '#9a5ac2' },
  Compras: { icon: ShoppingBag, color: '#c99a1c' },
  Viagem: { icon: Plane, color: '#2a8fc4' },
  'Tarifas e juros': { icon: Receipt, color: '#b0413e' },
  Impostos: { icon: Landmark, color: '#6b6157' },
  Consultório: { icon: Briefcase, color: '#8a6d1e' },
  'Outros gastos': { icon: Tag, color: '#7a8499' },
  'Salário e renda': { icon: CircleDollarSign, color: '#15803d' },
  Atendimentos: { icon: Stethoscope, color: '#a27712' },
  Transferências: { icon: ArrowLeftRight, color: '#64748b' },
  Investimentos: { icon: TrendingUp, color: '#a27712' },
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

/** Círculo colorido com o ícone da categoria. */
export function CatIcon({ category, size = 32 }: { category: Category; size?: number }) {
  const m = CATEGORY_META[category] ?? CATEGORY_META['Outros gastos'];
  const I = m.icon;
  return (
    <span className="cat-ic" style={{ width: size, height: size, color: m.color, background: `color-mix(in srgb, ${m.color} 14%, transparent)` }} aria-hidden>
      <I size={Math.round(size * 0.5)} strokeWidth={2} />
    </span>
  );
}
