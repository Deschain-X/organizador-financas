import { Bar, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { CalendarDays, CalendarRange } from 'lucide-react';
import { compound, type MonthReturn } from '../../shared/returns';
import { brl, monthLabel, pct } from '../api';
import { axis, SUN_1 } from './Charts';
import { Ic } from './Ic';

const p2 = (v: number) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;

/** Rentabilidade mês a mês contra o CDI, com o que já foi resgatado. Lê os números prontos do servidor (shared/returns.ts). */
export function MonthlyReturns({ rows }: { rows: MonthReturn[] }) {
  if (rows.length < 2) return null;
  const all = compound(rows);
  const real = rows.filter((r) => r.source === 'real').length;
  return (
    <div className="card">
      <h2><Ic icon={CalendarRange} tone="gold" size="sm" />Rentabilidade mês a mês</h2>
      <div className="chart-head">
        <span className={`big ${all.pct < 0 ? 'neg' : ''}`}>{p2(all.pct)}</span>
        <span className="muted">em {rows.length} meses{all.cdi !== null && `, contra ${p2(all.cdi)} do CDI`}{all.pctOfCdi !== null && ` (${pct(all.pctOfCdi)} do CDI)`} · a mercado, com o que já foi resgatado</span>
      </div>
      <div style={{ height: 240 }}>
        <ResponsiveContainer>
          <ComposedChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barCategoryGap="26%">
            <CartesianGrid vertical={false} stroke="var(--grid)" />
            <XAxis dataKey="month" tickFormatter={monthLabel} {...axis} minTickGap={8} />
            <YAxis tickFormatter={(v: number) => `${v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`} {...axis} width={50} tickCount={5} />
            <ReferenceLine y={0} stroke="var(--text-secondary)" />
            <Tooltip cursor={{ fill: 'var(--grid)', opacity: 0.5 }} content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const r = payload[0].payload as MonthReturn;
              return (
                <div className="chart-tip">
                  <div className="k"><CalendarDays size={13} />{monthLabel(r.month)} · {r.source === 'real' ? 'valores gravados' : 'estimado'}</div>
                  <div className="row"><i style={{ background: 'var(--series-1)' }} />Carteira <b>{p2(r.pct)}</b></div>
                  {r.cdiPct !== null && <div className="row"><i style={{ background: 'var(--series-2)' }} />CDI <b>{p2(r.cdiPct)}</b></div>}
                  <div className="row"><i style={{ background: 'var(--neutral)' }} />Ganho no mês <b>{brl(r.gain)}</b></div>
                </div>
              );
            }} />
            <Bar dataKey="pct" fill={SUN_1} radius={[4, 4, 0, 0]} maxBarSize={26} />
            <Line type="monotone" dataKey="cdiPct" stroke="var(--series-2)" strokeWidth={2} dot={{ r: 3, fill: 'var(--series-2)', strokeWidth: 0 }} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <div className="legend"><span><i style={{ background: 'var(--series-1)' }} />Sua carteira</span><span><i style={{ background: 'var(--series-2)' }} />CDI do mês</span></div>
      <p className="muted" style={{ marginBottom: 0 }}>
        Ganho do mês dividido pelo dinheiro que estava aplicado, somando juros recebidos.{' '}
        {real === rows.length ? 'Todos os meses usam os valores que o app gravou.' : real === 0 ? 'Por enquanto os meses são estimados, em ritmo constante entre a compra e hoje; os próximos usam os valores que o app grava todo dia.' : `${real} de ${rows.length} meses usam os valores gravados pelo app; os outros são estimados, em ritmo constante entre a compra e hoje.`}
      </p>
    </div>
  );
}
