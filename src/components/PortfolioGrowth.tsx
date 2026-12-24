import { useMemo } from 'react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { CalendarDays, Hourglass, Layers, Sprout, TrendingUp } from 'lucide-react';
import type { Dashboard } from '../../shared/types';
import { assetProjection } from '../../shared/history';
import { brl, pct } from '../api';
import { axis, classColor, compact } from './Charts';
import { Ic } from './Ic';
import { CardTable } from './Kit';

const THIS_YEAR = new Date().getFullYear();

/**
 * Projeção da carteira de hoje, aplicação por aplicação, cada uma pela própria taxa.
 * Sem novos aportes, antes do IR. Mostra a soma por classe ano a ano e quanto cada aplicação vira.
 */
export function PortfolioGrowth({ data, years, inflation }: { data: Dashboard; years: number; inflation: number | null }) {
  const assets = useMemo(() => assetProjection(data.investments, data.rates, years), [data.investments, data.rates, years]);
  const deflate = (v: number, y: number) => (inflation ? v / (1 + inflation / 100) ** y : v);
  const classes = data.allocation.filter((r) => r.value > 0).map((r) => r.assetClass);
  const colorOf = (c: string) => classColor(classes.indexOf(c as (typeof classes)[number]));
  const present = classes.filter((c) => assets.some((a) => a.assetClass === c));

  const rows = Array.from({ length: years + 1 }, (_, y) => {
    const row: Record<string, number | string> = { year: y, label: String(THIS_YEAR + y) };
    let total = 0;
    for (const c of present) {
      const v = deflate(assets.filter((a) => a.assetClass === c).reduce((s, a) => s + a.values[y], 0), y);
      row[c] = Math.round(v);
      total += v;
    }
    row.total = Math.round(total);
    return row;
  });
  if (assets.length === 0) return null;

  const total0 = Number(rows[0].total);
  const totalN = Number(rows[years].total);
  const nominalAt = (y: number) => assets.reduce((s, a) => s + a.values[y], 0);
  const yearlyGain = (y: number) => deflate(nominalAt(y) - nominalAt(y - 1), y);
  const rate = total0 > 0 ? ((nominalAt(1) / nominalAt(0)) - 1) * 100 : 0;
  const doubling = rate > 0 ? Math.log(2) / Math.log(1 + rate / 100) : null;
  const monthlyNow = assets.reduce((s, a) => s + a.monthlyYield, 0);
  const monthlyEnd = yearlyGain(years) / 12;
  const table = [1, 2, 3, 5, 10, 15, 20, 30].filter((y) => y <= years);
  const assumed = assets.filter((a) => a.basis !== 'contratada');

  return (
    <div className="card">
      <h2><Ic icon={Sprout} tone="gold" size="sm" />Sua carteira de hoje, aplicação por aplicação</h2>
      <p className="muted" style={{ marginTop: 0 }}>
        Cada aplicação cresce pela própria taxa, e a soma mostra para onde a carteira vai sem aportes novos.
        {inflation ? ` Valores em dinheiro de hoje (inflação de ${pct(inflation)} ao ano).` : ' Valores da época, sem descontar a inflação.'}
      </p>

      <div className="grid" style={{ marginBottom: 14 }}>
        <div className="mini-stat">
          <span className="label"><Ic icon={TrendingUp} size="sm" />Rende hoje</span>
          <b>{brl(monthlyNow)} por mês</b>
          <span className="muted">média de {pct(rate)} ao ano</span>
        </div>
        <div className="mini-stat">
          <span className="label"><Ic icon={CalendarDays} tone="gold" size="sm" />Em {THIS_YEAR + years}</span>
          <b>{brl(totalN)}</b>
          <span className="muted">rendendo {brl(monthlyEnd)} por mês</span>
        </div>
        <div className="mini-stat">
          <span className="label"><Ic icon={Hourglass} tone="navy" size="sm" />Dobra em</span>
          <b>{doubling ? `${doubling.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} anos` : '—'}</b>
          <span className="muted">{doubling ? `por volta de ${THIS_YEAR + Math.ceil(doubling)}, em valores da época` : 'sem taxa positiva'}</span>
        </div>
      </div>

      <div style={{ height: 280 }}>
        <ResponsiveContainer>
          <AreaChart data={rows} margin={{ top: 12, right: 12, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--grid)" />
            <XAxis dataKey="label" {...axis} minTickGap={24} />
            <YAxis tickFormatter={compact} {...axis} width={62} tickCount={5} />
            <Tooltip
              cursor={{ stroke: 'var(--text-secondary)', strokeWidth: 1 }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const r = payload[0].payload as Record<string, number | string>;
                return (
                  <div className="chart-tip">
                    <div className="k"><CalendarDays size={13} />{r.label} · {brl(Number(r.total))}</div>
                    {[...present].reverse().map((c) => <div key={c} className="row"><i style={{ background: colorOf(c) }} />{c} <b>{brl(Number(r[c]))}</b></div>)}
                  </div>
                );
              }}
            />
            {present.map((c) => (
              <Area key={c} type="monotone" dataKey={c} stackId="1" stroke={colorOf(c)} strokeWidth={1.5} fill={colorOf(c)} fillOpacity={0.55} animationDuration={1000} />
            ))}
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <div className="legend">
        {present.map((c) => <span key={c}><i style={{ background: colorOf(c) }} />{c}</span>)}
      </div>

      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', marginTop: 16, alignItems: 'start' }}>
        <div>
          <h3 className="sub-h"><Ic icon={CalendarDays} size="sm" />Ano a ano</h3>
          <CardTable>
            <thead><tr><th>Ano</th><th className="num">Carteira</th><th className="num">Rende no ano</th><th className="num">Por mês</th></tr></thead>
            <tbody>
              {table.map((y) => (
                <tr key={y}>
                  <td>{THIS_YEAR + y} <span className="muted">· {y} {y === 1 ? 'ano' : 'anos'}</span></td>
                  <td className="num">{brl(Number(rows[y].total))}</td>
                  <td className="num pos">+{brl(yearlyGain(y))}</td>
                  <td className="num">{brl(yearlyGain(y) / 12)}</td>
                </tr>
              ))}
            </tbody>
          </CardTable>
        </div>
        <div>
          <h3 className="sub-h"><Ic icon={Layers} tone="gold" size="sm" />Cada aplicação</h3>
          <CardTable>
            <thead><tr><th>Aplicação</th><th className="num">Hoje</th><th className="num">Rende por mês</th><th className="num">Em {THIS_YEAR + years}</th></tr></thead>
            <tbody>
              {assets.map((a) => (
                <tr key={a.id}>
                  <td>
                    <div>{a.name}</div>
                    <span className="class-tag" style={{ '--c': colorOf(a.assetClass) } as React.CSSProperties}>{a.assetClass}</span>{' '}
                    <span className={`rate-pill ${a.basis === 'contratada' ? '' : 'none'}`} title={a.basis === 'estimada' ? a.basisNote : a.basis === 'CDI' ? 'Sem taxa informada: usamos o CDI' : a.basis === '12 meses' ? 'Pela rentabilidade dos últimos 12 meses' : 'Taxa contratada'}>
                      ≈ {pct(a.rate)} a.a.{a.basis !== 'contratada' && ` · ${a.basis}`}
                    </span>
                    {a.dueDate && <div className="muted small">vence em {a.dueDate.split('-').reverse().join('/')}; depois, CDI</div>}
                    {a.description && <div className="muted small" style={{ marginTop: 4, maxWidth: 520 }}>{a.description}</div>}
                    {a.basisNote && <div className="muted small">{a.basisNote}</div>}
                  </td>
                  <td className="num">{brl(a.balance)}</td>
                  <td className="num pos">+{brl(a.monthlyYield)}</td>
                  <td className="num">{brl(deflate(a.values[years], years))}</td>
                </tr>
              ))}
            </tbody>
          </CardTable>
        </div>
      </div>
      <p className="muted" style={{ marginBottom: 0, fontSize: 12.5 }}>
        Antes do IR e sem aportes novos. Título que vence passa a render 100% do CDI projetado ({pct(data.rates.cdi)}) dali em diante, porque não dá para saber em que ele será reaplicado.
        {assumed.length > 0 && ` ${assumed.length} ${assumed.length === 1 ? 'aplicação não tem' : 'aplicações não têm'} taxa contratada: usamos a rentabilidade de 12 meses (entre −5% e 25%) ou o CDI de ${pct(data.rates.cdi)}.`}
      </p>
    </div>
  );
}
