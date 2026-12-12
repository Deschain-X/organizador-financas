import type { Dashboard, Suggestion } from '../../shared/types';
import { Money } from './Money';
import { Building2, ChartPie, CircleAlert, Clock, PiggyBank, ShieldCheck, ShoppingCart, TriangleAlert } from 'lucide-react';
import { Ic } from './Ic';

const PRIORITY = { 1: 'Urgente', 2: 'Importante', 3: 'Quando puder' } as const;
const KIND = {
  gasto: { label: 'Gastos', icon: ShoppingCart, tone: 'coral' },
  carteira: { label: 'Carteira', icon: ChartPie, tone: 'gold' },
  reserva: { label: 'Reserva', icon: ShieldCheck, tone: 'teal' },
  divida: { label: 'Dívidas', icon: Building2, tone: 'violet' },
} as const;
const PRIORITY_ICON = { 1: TriangleAlert, 2: CircleAlert, 3: Clock } as const;

export function SuggestionList({ items }: { items: Suggestion[] }) {
  return (
    <div>
      {items.map((s, i) => {
        const P = PRIORITY_ICON[s.priority];
        const k = KIND[s.kind];
        return (
        <div className="sugg" key={i}>
          <span className={`badge p${s.priority}`}><P size={12} strokeWidth={2.2} />{PRIORITY[s.priority]}</span>
          <div>
            <div className="t">{s.title}</div>
            <div className="d">{s.detail}</div>
          </div>
          <span className="muted hide-sm kind"><Ic icon={k.icon} tone={k.tone} size="sm" />{k.label}</span>
        </div>
        );
      })}
    </div>
  );
}

export function Suggestions({ data }: { data: Dashboard }) {
  const savings = data.suggestions.filter((s) => s.kind === 'gasto' && s.amount).reduce((t, s) => t + (s.amount ?? 0), 0);
  if (data.suggestions.length === 0) {
    return <div className="notice">Nenhuma sugestão no momento. Elas aparecem conforme o app acumula alguns meses de gastos e a sua carteira.</div>;
  }
  return (
    <div className="stack">
      {savings > 0 && (
        <div className="card tile">
          <div className="label"><Ic icon={PiggyBank} tone="green" />Economia possível seguindo as sugestões de gastos</div>
          <div className="value pos"><Money value={savings} /> por mês</div>
        </div>
      )}
      <div className="card">
        <SuggestionList items={data.suggestions} />
      </div>
      <p className="muted">
        As sugestões são calculadas a partir dos seus próprios dados e de regras gerais de finanças pessoais. Não são recomendação de
        investimento individual.
      </p>
    </div>
  );
}
