import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { Dashboard } from '../../shared/types';
import { brl, dateBr, pct } from '../api';
import { CreditCard, Receipt, ShoppingBag } from "lucide-react";
import { Ic } from './Ic';

const axis = { stroke: 'var(--text-secondary)', fontSize: 12, tickLine: false, axisLine: false } as const;
const billLabel = (d: string) => {
  const [y, m] = d.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('pt-BR', { month: 'short', year: '2-digit' }).replace('. de ', '/').replace(' de ', '/');
};

export function Cards({ data }: { data: Dashboard }) {
  if (data.cards.length === 0) {
    return <div className="notice">Nenhum cartão ainda. Eles chegam pela conexão com os bancos, ou podem ser cadastrados em Contas e ajustes.</div>;
  }
  const totalOpen = data.cards.reduce((s, c) => s + c.openBill, 0);
  const totalMonth = data.cards.reduce((s, c) => s + c.spentThisMonth, 0);

  return (
    <div className="stack">
      <div className="grid">
        <div className="card tile hero">
          <div className="label"><Ic icon={Receipt} tone="coral" />Faturas em aberto</div>
          <div className="value">{brl(totalOpen)}</div>
          <div className="sub">{data.cards.length} cartões</div>
        </div>
        <div className="card tile">
          <div className="label"><Ic icon={ShoppingBag} tone="gold" />Gasto nos cartões este mês</div>
          <div className="value">{brl(totalMonth)}</div>
          <div className="sub">Mês passado {brl(data.cards.reduce((s, c) => s + c.spentLastMonth, 0))}</div>
        </div>
      </div>

      {data.cards.map((c) => {
        const used = c.creditLimit ? Math.min(100, ((c.creditLimit - (c.availableLimit ?? c.creditLimit - c.openBill)) / c.creditLimit) * 100) : null;
        return (
          <div className="card" key={c.id}>
            <h2>
              <Ic icon={CreditCard} tone="violet" size="sm" />
              {c.name} <span className="muted">· {c.institution}</span>
            </h2>
            <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12 }}>
              <div className="tile">
                <div className="label">Fatura atual</div>
                <div className="value" style={{ fontSize: 22 }}>{brl(c.openBill, 2)}</div>
                <div className="sub">
                  {c.dueDate ? `vence ${dateBr(c.dueDate)}` : 'vencimento não informado'}
                  {c.minimumPayment ? ` · mínimo ${brl(c.minimumPayment, 2)}` : ''}
                </div>
              </div>
              <div className="tile">
                <div className="label">Limite</div>
                <div className="value" style={{ fontSize: 22 }}>{c.creditLimit ? brl(c.creditLimit) : '—'}</div>
                <div className="sub">
                  {c.availableLimit !== null ? `disponível ${brl(c.availableLimit)}` : 'o banco não informou o limite'}
                  {used !== null && ` · ${pct(used)} usado`}
                </div>
              </div>
              <div className="tile">
                <div className="label">Gasto este mês</div>
                <div className="value" style={{ fontSize: 22 }}>{brl(c.spentThisMonth)}</div>
                <div className="sub">mês passado {brl(c.spentLastMonth)}</div>
              </div>
            </div>

            {c.bills.length > 0 && (
              <>
                <h3>Faturas anteriores</h3>
                <div style={{ height: 180 }}>
                  <ResponsiveContainer>
                    <BarChart data={c.bills} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                      <CartesianGrid vertical={false} stroke="var(--grid)" />
                      <XAxis dataKey="dueDate" tickFormatter={billLabel} {...axis} />
                      <YAxis tickFormatter={(v: number) => (v >= 1000 ? `${Math.round(v / 1000)} mil` : String(Math.round(v)))} {...axis} width={56} />
                      <Tooltip
                        cursor={{ fill: 'var(--grid)', opacity: 0.5 }}
                        content={({ active, payload }) =>
                          active && payload?.[0] ? (
                            <div className="chart-tip">
                              <div className="k">Vencimento {dateBr(String(payload[0].payload.dueDate))}</div>
                              <div>Fatura: {brl(Number(payload[0].value), 2)}</div>
                            </div>
                          ) : null
                        }
                      />
                      <Bar dataKey="total" fill="var(--series-1)" radius={[4, 4, 0, 0]} maxBarSize={28} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <p className="muted">
                  Média das últimas {c.bills.length} faturas: {brl(c.bills.reduce((s, b) => s + b.total, 0) / c.bills.length)}.
                </p>
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}
