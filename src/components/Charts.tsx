import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ArrowDownRight, ArrowUpRight, CalendarDays, Flag, PiggyBank, Sprout, TriangleAlert } from 'lucide-react';
import type { Dashboard } from '../../shared/types';
import { brl, dateBr, monthLabel, pct } from '../api';

export const compact = (v: number) =>
  Math.abs(v) >= 1_000_000 ? `${(v / 1_000_000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mi` : Math.abs(v) >= 1000 ? `${Math.round(v / 1000)} mil` : String(Math.round(v));

export const axis = { stroke: 'var(--text-secondary)', fontSize: 12, tickLine: false, axisLine: false } as const;

/** Paleta da carteira: tons de azul e amarelo intercalados, para vizinhos se distinguirem. */
export const CLASS_COLORS = ['#1d4ed8', '#cf9c18', '#0e2670', '#7d9ff0', '#9c7108', '#0f8a7e', '#e8c25a', '#5b45c4'];

export function NetWorthChart({ history }: { history: Dashboard['history'] }) {
  if (history.length < 2) {
    return <p className="muted"><Sprout size={14} style={{ verticalAlign: -2, marginRight: 6 }} />O gráfico aparece a partir do segundo dia de uso: o app guarda uma foto do patrimônio por dia.</p>;
  }
  const first = history[0].netWorth;
  const last = history[history.length - 1].netWorth;
  const up = last >= first;
  return (
    <>
      <div style={{ height: 240 }}>
        <ResponsiveContainer>
          <AreaChart data={history} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <defs>
              <linearGradient id="nw-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--series-1)" stopOpacity={0.55} />
                <stop offset="75%" stopColor="var(--series-2)" stopOpacity={0.18} />
                <stop offset="100%" stopColor="var(--series-2)" stopOpacity={0} />
              </linearGradient>
              <linearGradient id="nw-stroke" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="var(--series-1)" />
                <stop offset="100%" stopColor="var(--series-2)" />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} stroke="var(--grid)" strokeDasharray="4 6" />
            <XAxis dataKey="date" tickFormatter={(d: string) => dateBr(d).slice(0, 5)} {...axis} minTickGap={24} />
            <YAxis tickFormatter={compact} {...axis} width={64} domain={['auto', 'auto']} />
            <Tooltip
              cursor={{ stroke: 'var(--series-2)', strokeWidth: 2, strokeDasharray: '4 4' }}
              content={({ active, payload }) =>
                active && payload?.[0] ? (
                  <div className="chart-tip">
                    <div className="k"><CalendarDays size={13} />{dateBr(String(payload[0].payload.date))}</div>
                    <div className="row"><i style={{ background: 'var(--series-1)' }} />Patrimônio <b>{brl(Number(payload[0].value))}</b></div>
                  </div>
                ) : null
              }
            />
            <Area
              type="monotone" dataKey="netWorth" stroke="url(#nw-stroke)" strokeWidth={3} fill="url(#nw-fill)"
              dot={false} activeDot={{ r: 7, fill: 'var(--series-2)', stroke: '#fff', strokeWidth: 3 }}
              animationDuration={1400} animationEasing="ease-out"
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <p className="muted" style={{ margin: '8px 0 0' }}>
        {up ? <ArrowUpRight size={15} className="pos" style={{ verticalAlign: -3 }} /> : <ArrowDownRight size={15} className="neg" style={{ verticalAlign: -3 }} />} No período, seu patrimônio {up ? 'cresceu' : 'caiu'} <b className={up ? 'pos' : 'neg'}>{brl(Math.abs(last - first))}</b>.
      </p>
    </>
  );
}

export function NetWorthMonthlyChart({ rows }: { rows: Dashboard['netWorthMonthly'] }) {
  if (rows.length === 0) return <p className="muted">Sem dados ainda.</p>;
  return (
    <>
      <div style={{ height: 240 }}>
        <ResponsiveContainer>
          <AreaChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <defs>
              <linearGradient id="nwm-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--series-1)" stopOpacity={0.5} />
                <stop offset="75%" stopColor="var(--series-2)" stopOpacity={0.14} />
                <stop offset="100%" stopColor="var(--series-2)" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} stroke="var(--grid)" strokeDasharray="4 6" />
            <XAxis dataKey="month" tickFormatter={monthLabel} {...axis} minTickGap={12} />
            <YAxis tickFormatter={compact} {...axis} width={64} domain={['auto', 'auto']} />
            <Tooltip
              cursor={{ stroke: 'var(--series-2)', strokeWidth: 2, strokeDasharray: '4 4' }}
              content={({ active, payload }) => {
                if (!active || !payload?.[0]) return null;
                const r = payload[0].payload as Dashboard['netWorthMonthly'][number];
                return (
                  <div className="chart-tip">
                    <div className="k"><CalendarDays size={13} />{monthLabel(r.month)} (estimativa)</div>
                    <div className="row"><i style={{ background: 'var(--series-1)' }} />Patrimônio líquido <b>{brl(r.netWorth)}</b></div>
                    <div className="row"><i style={{ background: 'var(--series-2)' }} />Investido <b>{brl(r.invested)}</b></div>
                    <div className="row"><i style={{ background: 'var(--series-3)' }} />Em conta <b>{brl(r.cash)}</b></div>
                    {r.liabilities > 0 && <div className="row"><i style={{ background: 'var(--critical)' }} />Dívidas e faturas <b>{brl(r.liabilities)}</b></div>}
                  </div>
                );
              }}
            />
            <Area type="monotone" dataKey="netWorth" stroke="var(--series-1)" strokeWidth={3} fill="url(#nwm-fill)"
              dot={{ r: 3, fill: 'var(--surface-1)', stroke: 'var(--series-1)', strokeWidth: 2 }}
              activeDot={{ r: 7, fill: 'var(--series-2)', stroke: '#fff', strokeWidth: 3 }} animationDuration={1400} />
            <Area type="monotone" dataKey="invested" stroke="var(--series-2)" strokeWidth={2} strokeDasharray="6 4" fill="none" animationDuration={1400} />
          </AreaChart>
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
          <BarChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barGap={4}>
            <defs>
              <linearGradient id="bar-income" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#4f7be6" />
                <stop offset="100%" stopColor="var(--blue-700)" />
              </linearGradient>
              <linearGradient id="bar-expense" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--yellow-300)" />
                <stop offset="100%" stopColor="var(--series-2)" />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} stroke="var(--grid)" strokeDasharray="4 6" />
            <XAxis dataKey="month" tickFormatter={monthLabel} {...axis} />
            <YAxis tickFormatter={compact} {...axis} width={64} />
            <Tooltip
              cursor={{ fill: 'var(--blue-100)', opacity: 0.6 }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const p = payload[0].payload as { month: string; income: number; expenses: number };
                const left = p.income - p.expenses;
                return (
                  <div className="chart-tip">
                    <div className="k"><CalendarDays size={13} />{monthLabel(p.month)}</div>
                    <div className="row"><i style={{ background: 'var(--series-1)' }} />Renda <b>{brl(p.income)}</b></div>
                    <div className="row"><i style={{ background: 'var(--series-2)' }} />Gastos <b>{brl(p.expenses)}</b></div>
                    <div className="row">{left >= 0 ? <PiggyBank size={13} className="pos" /> : <TriangleAlert size={13} className="neg" />} Sobra <b className={left >= 0 ? 'pos' : 'neg'}>{brl(left)}</b></div>
                  </div>
                );
              }}
            />
            <Bar dataKey="income" name="Renda" fill="url(#bar-income)" radius={[8, 8, 3, 3]} maxBarSize={22} animationDuration={900} />
            <Bar dataKey="expenses" name="Gastos" fill="url(#bar-expense)" radius={[8, 8, 3, 3]} maxBarSize={22} animationDuration={900} animationBegin={150} />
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

export function AllocationDonut({ rows, total }: { rows: Dashboard['allocation']; total: number }) {
  const data = rows.filter((r) => r.value > 0);
  return (
    <div style={{ position: 'relative', height: 230 }}>
      <ResponsiveContainer>
        <PieChart>
          <Pie
            data={data} dataKey="value" nameKey="assetClass" innerRadius="62%" outerRadius="92%" paddingAngle={3} cornerRadius={8}
            stroke="none" animationDuration={1100} startAngle={90} endAngle={-270}
          >
            {data.map((r, i) => <Cell key={r.assetClass} fill={CLASS_COLORS[i % CLASS_COLORS.length]} />)}
          </Pie>
          <Tooltip
            content={({ active, payload }) =>
              active && payload?.[0] ? (
                <div className="chart-tip">
                  <div className="k">{String(payload[0].name)}</div>
                  <div className="row">Valor <b>{brl(Number(payload[0].value))}</b></div>
                  <div className="row">Fatia <b>{pct((Number(payload[0].value) / Math.max(1, total)) * 100)}</b></div>
                </div>
              ) : null
            }
          />
        </PieChart>
      </ResponsiveContainer>
      <div className="donut-center">
        <div>
          <div className="muted">Total investido</div>
          <div className="v">{compact(total)}</div>
        </div>
      </div>
    </div>
  );
}

export interface ProjectionPoint { year: number; label: string; contributed: number; growth: number; total: number; low: number; high: number }

export function ProjectionChart({ points, goal }: { points: ProjectionPoint[]; goal: number | null }) {
  return (
    <div style={{ height: 320 }}>
      <ResponsiveContainer>
        <AreaChart data={points} margin={{ top: 16, right: 12, bottom: 0, left: 0 }}>
          <defs>
            <linearGradient id="pj-contrib" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--series-2)" stopOpacity={0.95} />
              <stop offset="100%" stopColor="var(--series-2)" stopOpacity={0.55} />
            </linearGradient>
            <linearGradient id="pj-growth" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#4f7be6" stopOpacity={0.95} />
              <stop offset="100%" stopColor="var(--series-1)" stopOpacity={0.75} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="var(--grid)" strokeDasharray="4 6" />
          <XAxis dataKey="label" {...axis} minTickGap={16} />
          <YAxis tickFormatter={compact} {...axis} width={64} />
          <Tooltip
            cursor={{ stroke: 'var(--text-secondary)', strokeDasharray: '4 4' }}
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const p = payload[0].payload as ProjectionPoint;
              return (
                <div className="chart-tip">
                  <div className="k"><CalendarDays size={13} />{p.label} {p.year > 0 && `(daqui a ${p.year} ${p.year === 1 ? 'ano' : 'anos'})`}</div>
                  <div className="row"><i style={{ background: 'var(--series-2)' }} />Você colocou <b>{brl(p.contributed)}</b></div>
                  <div className="row"><i style={{ background: 'var(--series-1)' }} />Rendimentos <b>{brl(p.growth)}</b></div>
                  <div className="row"><Flag size={13} /> Total <b>{brl(p.total)}</b></div>
                  <div className="row muted">Faixa <b>{compact(p.low)} a {compact(p.high)}</b></div>
                </div>
              );
            }}
          />
          <Area type="monotone" dataKey="high" stroke="none" fill="var(--series-1)" fillOpacity={0.08} animationDuration={1200} isAnimationActive />
          <Area type="monotone" dataKey="contributed" stackId="t" stroke="var(--yellow-600)" strokeWidth={2} fill="url(#pj-contrib)" animationDuration={1200} />
          <Area type="monotone" dataKey="growth" stackId="t" stroke="var(--series-1)" strokeWidth={3} fill="url(#pj-growth)" animationDuration={1400}
            activeDot={{ r: 7, fill: 'var(--series-2)', stroke: '#fff', strokeWidth: 3 }} />
          <Area type="monotone" dataKey="low" stroke="var(--series-1)" strokeDasharray="5 5" strokeWidth={1.5} fill="none" animationDuration={1200} />
          {goal !== null && (
            <ReferenceLine y={goal} stroke="var(--yellow-600)" strokeWidth={2} strokeDasharray="6 4"
              label={{ value: `Meta ${compact(goal)}`, position: 'insideTopLeft', fill: 'var(--text-primary)', fontSize: 12, fontWeight: 700 }} />
          )}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
