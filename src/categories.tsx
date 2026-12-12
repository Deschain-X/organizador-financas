// Ícone e cor de cada categoria, usados na tela de Gastos e nas movimentações.
import { ArrowLeftRight, Briefcase, Building2, Bus, Car, CircleDollarSign, Dumbbell, EyeOff, Film, GraduationCap, HeartPulse, House, Landmark, Plane, Receipt, Repeat, ShoppingBag, ShoppingBasket, SprayCan, Stethoscope, Tag, TrendingUp, Utensils, Wallet, Zap, type LucideIcon } from 'lucide-react';
import type { Category } from '../shared/types';

export const CATEGORY_META: Record<Category, { icon: LucideIcon; color: string }> = {
  Moradia: { icon: House, color: '#2453d6' },
  'Contas da casa': { icon: Zap, color: '#0e7490' },
  Faxina: { icon: SprayCan, color: '#2453d6' },
  Mercado: { icon: ShoppingBasket, color: '#15803d' },
  'Restaurantes e delivery': { icon: Utensils, color: '#ea580c' },
  Carro: { icon: Car, color: '#2453d6' },
  Transporte: { icon: Bus, color: '#4f46e5' },
  Saúde: { icon: HeartPulse, color: '#e11d48' },
  Educação: { icon: GraduationCap, color: '#7c3aed' },
  Lazer: { icon: Film, color: '#db2777' },
  Esporte: { icon: Dumbbell, color: '#059669' },
  Assinaturas: { icon: Repeat, color: '#9333ea' },
  Compras: { icon: ShoppingBag, color: '#cf9c18' },
  Viagem: { icon: Plane, color: '#0284c7' },
  'Tarifas e juros': { icon: Receipt, color: '#b91c1c' },
  Impostos: { icon: Landmark, color: '#57534e' },
  Consultório: { icon: Briefcase, color: '#1e3a8a' },
  'Outros gastos': { icon: Tag, color: '#64748b' },
  'Salário e renda': { icon: CircleDollarSign, color: '#15803d' },
  Atendimentos: { icon: Stethoscope, color: '#a27712' },
  Transferências: { icon: ArrowLeftRight, color: '#64748b' },
  Investimentos: { icon: TrendingUp, color: '#a27712' },
  'Pagamento de fatura': { icon: Wallet, color: '#64748b' },
  Ignorado: { icon: EyeOff, color: '#94a3b8' },
};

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
