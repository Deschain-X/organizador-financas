import { useMemo } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { CalendarDays, Car, ChartColumn, Fuel, ListOrdered, ShieldCheck, Wrench } from 'lucide-react';
import type { Dashboard } from '../../shared/types';
import { CAR_GROUPS, carReport } from '../../shared/car';
import { accountLabel } from '../../shared/subscriptions';
import { brl, dateBr, monthLabel } from '../api';
import { CLASS_COLORS, axis, compact } from './Charts';
import { Ic } from './Ic';
import { Money } from './Money';

const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
const color = (g: string) => CLASS_COLORS[CAR_GROUPS.indexOf(g as (typeof CAR_GROUPS)[number])] ?? 'var(--neutral)';

/** Aba Carro e transporte: combustível, seguro, manutenção, estacionamento e aplicativos. */
export function CarTab({ data }: { data: Dashboard }) {
  const r = useMemo(() => carReport(data.recentTransactions, today()), [data.recentTransactions]);
  const shown = CAR_GROUPS.filter((g) => r.byGroup.some((x) => x.group === g));
  const chart = r.months.map((m) => ({ ...m, label: monthLabel(m.month) }));
  const sum = (g: string) => r.byGroup.find((x) => x.group === g)?.total ?? 0;
  const fuel = r.items.filter((t) => t.group === 'Combustível');

  if (!r.items.length) return <div className="notice">Nenhum gasto de carro ou transporte nos últimos 12 meses.</div>;

  return (
    <>
      <div className="grid">
        <div className="card tile hero">
          <div className="label"><Ic icon={Car} />Carro e transporte em 12 meses</div>
          <div className="value"><Money value={r.total} /></div>
          <div className="sub">média de {brl(r.total / 12)} por mês</div>
        </div>
        <div className="card tile">
          <div className="label"><Ic icon={Fuel} tone="gold" />Combustível</div>
          <div className="value"><Money value={sum('Combustível')} /></div>
          <div className="sub">{fuel.length} abastecimentos{fuel.length ? ` · média ${brl(sum('Combustível') / fuel.length)} cada` : ''}</div>
        </div>
        <div className="card tile">
          <div className="label"><Ic icon={ShieldCheck} tone="blue" />Seguro</div>
          <div className="value"><Money value={sum('Seguro')} /></div>
          <div className="sub">{brl(sum('Seguro') / 12)} por mês</div>
        </div>
        <div className="card tile">
          <div className="label"><Ic icon={Wrench} tone="gold" />Manutenção</div>
          <div className="value"><Money value={sum('Manutenção')} /></div>
          <div className="sub">pneus, oficina e revisões</div>
        </div>
      </div>

      <div className="card">
        <h2><Ic icon={ChartColumn} size="sm" />Mês a mês</h2>
        <div style={{ height: 260 }}>
          <ResponsiveContainer>
            <BarChart data={chart} margin={{ top: 8, right: 12, bottom: 0, left: 0 }} barCategoryGap="22%">
              <CartesianGrid vertical={false} stroke="var(--grid)" />
              <XAxis dataKey="label" {...axis} />
              <YAxis tickFormatter={compact} {...axis} width={56} tickCount={5} />
              <Tooltip
                cursor={{ fill: 'var(--grid)', opacity: 0.5 }}
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const m = payload[0].payload as (typeof chart)[number];
                  return (
                    <div className="chart-tip">
                      <div className="k"><CalendarDays size={13} />{m.label} · <b>{brl(m.total)}</b></div>
                      {shown.filter((g) => Math.abs(m[g]) > 0.5).map((g) => (
                        <div key={g} className="row"><i style={{ background: color(g) }} />{g} <b>{brl(m[g])}</b></div>
                      ))}
                    </div>
                  );
                }}
              />
              {shown.map((g, i) => (
                <Bar key={g} dataKey={g} stackId="a" fill={color(g)} stroke="var(--surface-1)" strokeWidth={1} radius={i === shown.length - 1 ? [4, 4, 0, 0] : 0} maxBarSize={28} />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="legend">
          {shown.map((g) => <span key={g}><i style={{ background: color(g) }} />{g} {brl(sum(g))}</span>)}
        </div>
      </div>

      <div className="card">
        <h2><Ic icon={ListOrdered} tone="blue" size="sm" />Lançamentos</h2>
        <div style={{ overflowX: 'auto' }}>
          <table>
            <thead><tr><th>Data</th><th>Descrição</th><th>Tipo</th><th className="hide-sm">Onde</th><th className="num">Valor</th></tr></thead>
            <tbody>
              {r.items.map((t) => (
                <tr key={t.id}>
                  <td>{dateBr(t.date)}</td>
                  <td>{t.description}</td>
                  <td><span className="muted"><i className="dot" style={{ background: color(t.group) }} /> {t.group}</span></td>
                  <td className="hide-sm muted">{accountLabel(data.accounts, t.accountId)}</td>
                  <td className={`num ${t.amount > 0 ? 'pos' : ''}`}>{brl(-t.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted">Entram aqui os lançamentos da categoria Transporte, além de IPVA e licenciamento. Para mover algo para cá, mude a categoria dele para Transporte na aba Gastos.</p>
      </div>
    </>
  );
}
