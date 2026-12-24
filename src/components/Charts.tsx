import { Area, AreaChart, Bar, BarChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { CalendarDays, Flag, PiggyBank, TriangleAlert } from 'lucide-react';
import type { Dashboard } from '../../shared/types';
import { brl, monthLabel, pct } from '../api';

/** Número curto com a precisão que o valor pede: 1.250 vira "1,3 mil", 137.400 vira "137 mil", 1.725.000 vira "1,73 mi". */
export const compact = (v: number) => {
  const a = Math.abs(v);
  const f = (x: number, d: number) => x.toLocaleString('pt-BR', { maximumFractionDigits: d });
  return a >= 999_500 ? `${f(v / 1_000_000, a >= 10_000_000 ? 1 : 2)} mi` : a >= 1000 ? `${f(v / 1000, a < 10_000 ? 1 : 0)} mil` : f(v, 0);
};
const compactBrl = (v: number) => `R$ ${compact(v)}`;

export const axis = { stroke: 'var(--text-secondary)', fontSize: 12, tickLine: false, axisLine: false } as const;
const grid = <CartesianGrid vertical={false} stroke="var(--grid)" />;

/** Rótulos do eixo para uma faixa de valores: aumenta as casas até dois rótulos vizinhos não saírem iguais. */
export const axisFormat = (values: number[]) => {
  const min = Math.min(...values);
  const max = Math.max(...values);
  // Faixa estreita em número grande (1,163 mi a 1,168 mi): o eixo usa passos menores que um quarto da faixa.
  const step = (max - min) / 5 || 1;
  return (v: number) => {
    const a = Math.max(Math.abs(min), Math.abs(max));
    const unit = a >= 1_000_000 ? 1_000_000 : a >= 1000 ? 1000 : 1;
    const digits = Math.min(3, Math.max(0, Math.ceil(-Math.log10(step / unit))));
    return `${(v / unit).toLocaleString('pt-BR', { maximumFractionDigits: digits })}${unit === 1_000_000 ? ' mi' : unit === 1000 ? ' mil' : ''}`;
  };
};

/**
 * Cores das classes da carteira, sempre na mesma ordem (roxo, laranja, azul, dourado, rosa e azul-céu; os valores ficam em --class-1 a --class-6 no styles.css).
 * Conferidas com o validador de paleta (faixa de luminosidade e separação para daltonismo).
 */
export const CLASS_COLORS = [1, 2, 3, 4, 5, 6].map((n) => `var(--class-${n})`);
export const classColor = (i: number) => (i < CLASS_COLORS.length ? CLASS_COLORS[i] : 'var(--neutral)');

/** Preenchimentos em degradê para as barras: a série principal sobe do azul ao rosa e a segunda, do laranja ao dourado. */
export const SUN_1 = 'url(#sun-1)';
export const SUN_2 = 'url(#sun-2)';
/** Definições dos degradês, uma vez só na página (os gráficos apontam para elas pelo id). */
export function SunDefs() {
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden focusable="false">
      <defs>
        <linearGradient id="sun-1" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0%" stopColor="var(--sun-1a)" />
          <stop offset="55%" stopColor="var(--sun-1b)" />
          <stop offset="100%" stopColor="var(--sun-1c)" />
        </linearGradient>
        <linearGradient id="sun-2" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0%" stopColor="var(--sun-2a)" />
          <stop offset="100%" stopColor="var(--sun-2b)" />
        </linearGradient>
      </defs>
    </svg>
  );
}

/** Ponto final destacado, com anel na cor do fundo e o valor escrito ao lado. */
function EndDot({ cx, cy, index, count, value, color }: { cx?: number; cy?: number; index?: number; count: number; value?: number; color: string }) {
  if (index !== count - 1 || cx === undefined || cy === undefined) return null;
  return (
    <g>
      <circle cx={cx} cy={cy} r={6} fill={color} stroke="var(--surface-1)" strokeWidth={2} />
      <text x={cx - 10} y={cy - 12} textAnchor="end" fontSize={12} fontWeight={600} fill="var(--text-primary)">{compactBrl(Number(value))}</text>
    </g>
  );
}

export function NetWorthMonthlyChart({ rows }: { rows: Dashboard['netWorthMonthly'] }) {
  if (rows.length === 0) return <p className="muted">Sem dados ainda.</p>;
  const first = rows[0];
  const last = rows[rows.length - 1];
  const diff = last.netWorth - first.netWorth;
  const growth = first.netWorth > 0 ? (diff / first.netWorth) * 100 : null;
  return (
    <>
      <div className="chart-head">
        <span className={`big ${diff < 0 ? 'neg' : ''}`}>{diff >= 0 ? '+' : '−'}{brl(Math.abs(diff))}</span>
        <span className="muted">
          {diff >= 0 ? 'Você cresceu' : 'Seu patrimônio caiu'} desde {monthLabel(first.month)}{growth !== null && ` (${diff >= 0 ? '+' : ''}${pct(growth)})`}
        </span>
      </div>
      <div style={{ height: 220 }}>
        <ResponsiveContainer>
          <AreaChart data={rows} margin={{ top: 22, right: 12, bottom: 0, left: 0 }}>
            <defs>
              <linearGradient id="nwm-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--series-1)" stopOpacity={0.18} />
                <stop offset="100%" stopColor="var(--series-1)" stopOpacity={0} />
              </linearGradient>
            </defs>
            {grid}
            <XAxis dataKey="month" tickFormatter={monthLabel} {...axis} minTickGap={18} />
            <YAxis tickFormatter={axisFormat(rows.flatMap((r) => [r.netWorth, r.invested]))} {...axis} width={66} tickCount={4} domain={['auto', 'auto']} />
            <Tooltip
              cursor={{ stroke: 'var(--text-secondary)', strokeWidth: 1 }}
              content={({ active, payload }) => {
                if (!active || !payload?.[0]) return null;
                const r = payload[0].payload as Dashboard['netWorthMonthly'][number];
                return (
                  <div className="chart-tip">
                    <div className="k"><CalendarDays size={13} />{monthLabel(r.month)}</div>
                    <div className="row"><i style={{ background: 'var(--series-1)' }} />Patrimônio líquido <b>{brl(r.netWorth)}</b></div>
                    <div className="row"><i style={{ background: 'var(--series-2)' }} />Investido <b>{brl(r.invested)}</b></div>
                    <div className="row"><i style={{ background: 'var(--neutral)' }} />Em conta <b>{brl(r.cash)}</b></div>
                    {r.liabilities > 0 && <div className="row"><i style={{ background: 'var(--neutral)' }} />Dívidas e faturas <b>{brl(r.liabilities)}</b></div>}
                  </div>
                );
              }}
            />
            <Area type="monotone" dataKey="invested" stroke="var(--series-2)" strokeWidth={2} fill="none" dot={false}
              activeDot={{ r: 5, fill: 'var(--series-2)', stroke: 'var(--surface-1)', strokeWidth: 2 }} animationDuration={1200} />
            <Area type="monotone" dataKey="netWorth" stroke="var(--series-1)" strokeWidth={2} fill="url(#nwm-fill)"
              dot={(p: object) => <EndDot key={`d${(p as { index: number }).index}`} {...(p as object)} value={last.netWorth} count={rows.length} color="var(--series-1)" />}
              activeDot={{ r: 6, fill: 'var(--series-1)', stroke: 'var(--surface-1)', strokeWidth: 2 }} animationDuration={1200} />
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

/**
 * Patrimônio dia a dia no mês corrente, e daqui até o fim do mês só com o rendimento esperado das aplicações.
 * monthlyYield: quanto as aplicações devem render em um mês, pelas taxas de cada uma.
 */
export function NetWorthDailyChart({ rows, month, monthlyYield }: { rows: Dashboard['netWorthDaily']; month: string; monthlyYield: number }) {
  if (rows.length === 0) return <p className="muted">Sem dados ainda.</p>;
  const [y, m] = month.split('-').map(Number);
  const lastDay = new Date(y, m, 0).getDate();
  const first = rows[0];
  const today = rows[rows.length - 1];
  const t = rows.length;
  const perDay = monthlyYield / lastDay;
  const data: { day: number; nw: number | null; proj: number | null; invested: number | null }[] = [];
  for (let d = 1; d <= lastDay; d++) {
    const r = rows[d - 1];
    data.push({
      day: d,
      nw: r ? Math.round(r.netWorth) : null,
      invested: r ? Math.round(r.invested) : null,
      proj: d >= t ? Math.round(today.netWorth + perDay * (d - t)) : null,
    });
  }
  const end = data[data.length - 1].proj ?? today.netWorth;
  const diff = today.netWorth - first.netWorth;
  const yieldSoFar = perDay * (t - 1);
  return (
    <>
      <div className="chart-head">
        <span className={`big ${diff < 0 ? 'neg' : ''}`}>{diff >= 0 ? '+' : '−'}{brl(Math.abs(diff))}</span>
        <span className="muted">desde o dia 1 · as aplicações devem render cerca de {brl(monthlyYield)} no mês</span>
      </div>
      <div style={{ height: 220 }}>
        <ResponsiveContainer>
          <AreaChart data={data} margin={{ top: 22, right: 12, bottom: 0, left: 0 }}>
            <defs>
              <linearGradient id="nwd-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--series-1)" stopOpacity={0.18} />
                <stop offset="100%" stopColor="var(--series-1)" stopOpacity={0} />
              </linearGradient>
            </defs>
            {grid}
            <XAxis dataKey="day" {...axis} ticks={[1, 5, 10, 15, 20, 25, lastDay]} />
            <YAxis tickFormatter={axisFormat(data.flatMap((r) => [r.nw, r.proj]).filter((v): v is number => v !== null))} {...axis} width={66} tickCount={4} domain={['auto', 'auto']} />
            <ReferenceLine x={t} stroke="var(--text-secondary)" strokeDasharray="2 4" label={{ value: 'hoje', position: 'insideTopLeft', fontSize: 12, fill: 'var(--text-secondary)' }} />
            <Tooltip
              cursor={{ stroke: 'var(--text-secondary)', strokeWidth: 1 }}
              content={({ active, payload }) => {
                if (!active || !payload?.[0]) return null;
                const r = payload[0].payload as (typeof data)[number];
                return (
                  <div className="chart-tip">
                    <div className="k"><CalendarDays size={13} />Dia {r.day}</div>
                    {r.nw !== null && <div className="row"><i style={{ background: 'var(--series-1)' }} />Patrimônio <b>{brl(r.nw)}</b></div>}
                    {r.invested !== null && <div className="row"><i style={{ background: 'var(--series-2)' }} />Investido <b>{brl(r.invested)}</b></div>}
                    {r.nw === null && r.proj !== null && <div className="row"><i style={{ background: 'var(--series-2)' }} />Projeção <b>{brl(r.proj)}</b></div>}
                  </div>
                );
              }}
            />
            <Area type="monotone" dataKey="proj" stroke="var(--series-2)" strokeWidth={2} strokeDasharray="5 4" fill="none" dot={false} connectNulls={false}
              activeDot={{ r: 5, fill: 'var(--series-2)', stroke: 'var(--surface-1)', strokeWidth: 2 }} animationDuration={1200} />
            <Area type="monotone" dataKey="nw" stroke="var(--series-1)" strokeWidth={2} fill="url(#nwd-fill)" dot={false}
              activeDot={{ r: 6, fill: 'var(--series-1)', stroke: 'var(--surface-1)', strokeWidth: 2 }} animationDuration={1200} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <div className="legend">
        <span><i style={{ background: 'var(--series-1)' }} />Patrimônio até hoje</span>
        <span><i style={{ background: 'var(--series-2)' }} />Projeção até o dia {lastDay}: {brl(end)} (só rendimentos)</span>
      </div>
      <p className="muted" style={{ margin: '6px 0 0', fontSize: 12.5 }}>
        Rendimento estimado até hoje: cerca de {brl(yieldSoFar)}. O resto da variação vem de entradas, gastos e faturas.
      </p>
    </>
  );
}

export function IncomeExpenseChart({ monthly }: { monthly: Dashboard['spending']['monthly'] }) {
  const rows = monthly
    .filter((m, i) => m.income > 0 || m.expenses > 0 || i === monthly.length - 1)
    .map((m) => ({ ...m, left: m.income - m.expenses }));
  if (rows.length === 0) return <p className="muted">Sem movimentações ainda.</p>;
  const closed = rows.length > 1 ? rows.slice(0, -1) : rows;
  const avgLeft = closed.reduce((t, m) => t + m.left, 0) / closed.length;
  return (
    <>
      <div className="chart-head">
        <span className={`big ${avgLeft < 0 ? 'neg' : ''}`}>{brl(avgLeft)}</span>
        <span className="muted">é quanto sobra por mês, em média, depois dos gastos</span>
      </div>
      <div style={{ height: 220 }}>
        <ResponsiveContainer>
          <BarChart data={rows} margin={{ top: 22, right: 8, bottom: 0, left: 0 }} barGap={2} barCategoryGap="28%">
            {grid}
            <XAxis dataKey="month" tickFormatter={monthLabel} {...axis} />
            <YAxis tickFormatter={compact} {...axis} width={62} tickCount={4} />
            <Tooltip
              cursor={{ fill: 'var(--grid)', opacity: 0.5 }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const p = payload[0].payload as (typeof rows)[number];
                return (
                  <div className="chart-tip">
                    <div className="k"><CalendarDays size={13} />{monthLabel(p.month)}</div>
                    <div className="row"><i style={{ background: 'var(--series-1)' }} />Renda <b>{brl(p.income)}</b></div>
                    <div className="row"><i style={{ background: 'var(--series-2)' }} />Gastos <b>{brl(p.expenses)}</b></div>
                    <div className="row">{p.left >= 0 ? <PiggyBank size={13} /> : <TriangleAlert size={13} className="neg" />} Sobra <b className={p.left >= 0 ? '' : 'neg'}>{brl(p.left)}</b></div>
                  </div>
                );
              }}
            />
            <Bar dataKey="income" name="Renda" fill={SUN_1} radius={[4, 4, 0, 0]} maxBarSize={16} animationDuration={900} />
            <Bar dataKey="expenses" name="Gastos" fill={SUN_2} radius={[4, 4, 0, 0]} maxBarSize={16} animationDuration={900} animationBegin={120} />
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

/** Faixa única de 100% mostrando como a carteira se divide (no lugar da pizza). */
export function AllocationStrip({ rows }: { rows: Dashboard['allocation'] }) {
  const data = rows.filter((r) => r.value > 0);
  return (
    <div className="alloc-strip" role="img" aria-label={data.map((r) => `${r.assetClass} ${pct(r.pct)}`).join(', ')}>
      {data.map((r, i) => (
        <div key={r.assetClass} className="seg" style={{ flexGrow: r.pct, background: classColor(i) }} title={`${r.assetClass}: ${brl(r.value)} (${pct(r.pct)})`}>
          {r.pct >= 9 && <span>{pct(r.pct)}</span>}
        </div>
      ))}
    </div>
  );
}

export interface ProjectionPoint { year: number; label: string; contributed: number; growth: number; total: number; low: number; high: number }

export function ProjectionChart({ points, goal }: { points: ProjectionPoint[]; goal: number | null }) {
  const lastTotal = points[points.length - 1].total;
  return (
    <div style={{ height: 320 }}>
      <ResponsiveContainer>
        <AreaChart data={points.map((p) => ({ ...p, range: [p.low, p.high] }))} margin={{ top: 22, right: 12, bottom: 0, left: 0 }}>
          {grid}
          <XAxis dataKey="label" {...axis} minTickGap={20} />
          <YAxis tickFormatter={compact} {...axis} width={62} tickCount={5} />
          <Tooltip
            cursor={{ stroke: 'var(--text-secondary)', strokeWidth: 1 }}
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const p = payload[0].payload as ProjectionPoint;
              return (
                <div className="chart-tip">
                  <div className="k"><CalendarDays size={13} />{p.label} {p.year > 0 && `· daqui a ${p.year} ${p.year === 1 ? 'ano' : 'anos'}`}</div>
                  <div className="row"><i style={{ background: 'var(--series-2)' }} />Você colocou <b>{brl(p.contributed)}</b></div>
                  <div className="row"><i style={{ background: 'var(--series-1)' }} />Rendimentos <b>{brl(p.growth)}</b></div>
                  <div className="row"><Flag size={13} /> Total <b>{brl(p.total)}</b></div>
                  <div className="row muted">Entre <b>{compactBrl(p.low)} e {compactBrl(p.high)}</b></div>
                </div>
              );
            }}
          />
          <Area type="monotone" dataKey="range" stroke="var(--series-1)" strokeOpacity={0.55} strokeDasharray="4 4" strokeWidth={1.5} fill="var(--series-1)" fillOpacity={0.2} animationDuration={1000} />
          <Area type="monotone" dataKey="contributed" stroke="var(--series-2)" strokeWidth={2} fill="none" animationDuration={1000} />
          <Area type="monotone" dataKey="total" stroke="var(--series-1)" strokeWidth={2.5} fill="none" animationDuration={1200}
            dot={(p: object) => <EndDot key={`d${(p as { index: number }).index}`} {...(p as object)} value={lastTotal} count={points.length} color="var(--series-1)" />}
            activeDot={{ r: 6, fill: 'var(--series-1)', stroke: 'var(--surface-1)', strokeWidth: 2 }} />
          {goal !== null && (
            <ReferenceLine y={goal} stroke="var(--text-secondary)" strokeWidth={1.5} strokeDasharray="6 4"
              label={{ value: `Meta ${compactBrl(goal)}`, position: 'insideTopRight', fill: 'var(--text-secondary)', fontSize: 12, fontWeight: 600 }} />
          )}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
