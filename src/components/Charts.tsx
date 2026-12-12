import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { Dashboard } from '../../shared/types';
import { brl, dateBr, monthLabel } from '../api';

const compact = (v: number) =>
  Math.abs(v) >= 1_000_000 ? `${(v / 1_000_000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mi` : Math.abs(v) >= 1000 ? `${Math.round(v / 1000)} mil` : String(Math.round(v));

const axis = { stroke: 'var(--text-secondary)', fontSize: 12, tickLine: false, axisLine: false } as const;

export function NetWorthChart({ history }: { history: Dashboard['history'] }) {
  if (history.length < 2) {
    return <p className="muted">O gráfico aparece a partir do segundo dia de uso: o app guarda uma foto do patrimônio por dia.</p>;
  }
  return (
    <div style={{ height: 240 }}>
      <ResponsiveContainer>
        <LineChart data={history} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--grid)" />
          <XAxis dataKey="date" tickFormatter={(d: string) => dateBr(d).slice(0, 5)} {...axis} minTickGap={24} />
          <YAxis tickFormatter={compact} {...axis} width={64} domain={['auto', 'auto']} />
          <Tooltip
            cursor={{ stroke: 'var(--text-secondary)', strokeDasharray: '3 3' }}
            content={({ active, payload }) =>
              active && payload?.[0] ? (
                <div className="chart-tip">
                  <div className="k">{dateBr(String(payload[0].payload.date))}</div>
                  <div>Patrimônio líquido: {brl(Number(payload[0].value))}</div>
                </div>
              ) : null
            }
          />
          <Line type="monotone" dataKey="netWorth" stroke="var(--series-1)" strokeWidth={2} dot={false} activeDot={{ r: 4 }} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export function NetWorthMonthlyChart({ rows }: { rows: Dashboard['netWorthMonthly'] }) {
  if (rows.length === 0) return <p className="muted">Sem dados ainda.</p>;
  return (
    <>
      <div style={{ height: 240 }}>
        <ResponsiveContainer>
          <LineChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--grid)" />
            <XAxis dataKey="month" tickFormatter={monthLabel} {...axis} minTickGap={12} />
            <YAxis tickFormatter={compact} {...axis} width={64} domain={['auto', 'auto']} />
            <Tooltip
              cursor={{ stroke: 'var(--text-secondary)', strokeDasharray: '3 3' }}
              content={({ active, payload }) => {
                if (!active || !payload?.[0]) return null;
                const r = payload[0].payload as Dashboard['netWorthMonthly'][number];
                return (
                  <div className="chart-tip">
                    <div className="k">{monthLabel(r.month)} (estimativa)</div>
                    <div>Patrimônio líquido: {brl(r.netWorth)}</div>
                    <div>Investido: {brl(r.invested)}</div>
                    <div>Em conta: {brl(r.cash)}</div>
                    {r.liabilities > 0 && <div>Dívidas e faturas: {brl(r.liabilities)}</div>}
                  </div>
                );
              }}
            />
            <Line type="monotone" dataKey="netWorth" stroke="var(--series-1)" strokeWidth={2} dot={{ r: 3 }} activeDot={{ r: 5 }} />
            <Line type="monotone" dataKey="invested" stroke="var(--series-2)" strokeWidth={1.5} dot={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div className="legend">
        <span><i style={{ background: 'var(--series-1)' }} />Patrimônio líquido</span>
        <span><i style={{ background: 'var(--series-2)' }} />Investido</span>
      </div>
    </>
  );
}

export function IncomeExpenseChart({ monthly }: { monthly: Dashboard['spending']['monthly'] }) {
  const rows = monthly.filter((m, i) => m.income > 0 || m.expenses > 0 || i === monthly.length - 1);
  if (rows.length === 0) return <p className="muted">Sem movimentações ainda.</p>;
  return (
    <>
      <div style={{ height: 240 }}>
        <ResponsiveContainer>
          <BarChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barGap={2}>
            <CartesianGrid vertical={false} stroke="var(--grid)" />
            <XAxis dataKey="month" tickFormatter={monthLabel} {...axis} />
            <YAxis tickFormatter={compact} {...axis} width={64} />
            <Tooltip
              cursor={{ fill: 'var(--grid)', opacity: 0.5 }}
              content={({ active, payload }) =>
                active && payload?.length ? (
                  <div className="chart-tip">
                    <div className="k">{monthLabel(String(payload[0].payload.month))}</div>
                    <div>Renda: {brl(Number(payload[0].payload.income))}</div>
                    <div>Gastos: {brl(Number(payload[0].payload.expenses))}</div>
                    <div>Sobra: {brl(Number(payload[0].payload.income) - Number(payload[0].payload.expenses))}</div>
                  </div>
                ) : null
              }
            />
            <Bar dataKey="income" name="Renda" fill="var(--series-1)" radius={[4, 4, 0, 0]} maxBarSize={18} />
            <Bar dataKey="expenses" name="Gastos" fill="var(--series-2)" radius={[4, 4, 0, 0]} maxBarSize={18} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div className="legend">
        <span><i style={{ background: 'var(--series-1)' }} />Renda</span>
        <span><i style={{ background: 'var(--series-2)' }} />Gastos</span>
      </div>
    </>
  );
}
