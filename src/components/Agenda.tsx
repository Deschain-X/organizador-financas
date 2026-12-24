import { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { CalendarDays, CalendarRange } from 'lucide-react';
import type { Dashboard } from '../../shared/types';
import { cashAgenda, type CashKind } from '../../shared/agenda';
import { brl, dateBr, monthLabel } from '../api';
import { axis, compact, SUN_1, SUN_2 } from './Charts';
import { Ic } from './Ic';

const KIND: Record<CashKind, string> = { juros: 'Juros e aluguéis', vencimento: 'Vencimento', fatura: 'Fatura', parcelas: 'Parcelas', financiamento: 'Financiamento', fixo: 'Gasto fixo' };

/** Agenda de 12 meses: o que já se sabe que entra e o que já está comprometido. */
export function Agenda({ data }: { data: Dashboard }) {
  const model = data.model!;
  const { months, noForecast } = useMemo(() => cashAgenda(data, model.positions, model.today), [data, model]);
  const [sel, setSel] = useState(months[0]?.month ?? '');
  const rows = months.map((m) => ({ ...m, saida: -m.out }));
  const totalIn = months.reduce((s, m) => s + m.in, 0);
  const totalOut = months.reduce((s, m) => s + m.out, 0);
  const by = (k: CashKind) => Math.abs(months.flatMap((m) => m.events).filter((e) => e.kind === k).reduce((s, e) => s + e.amount, 0));
  const cur = months.find((m) => m.month === sel) ?? months[0];
  return (
    <div className="stack">
      <div className="kpis">
        <div className="card tile hero"><div className="label"><Ic icon={CalendarRange} />Entra das aplicações em 12 meses</div><div className="value">{brl(totalIn)}</div><div className="sub">{brl(by('vencimento'))} de vencimentos e {brl(by('juros'))} de juros e aluguéis</div></div>
        <div className="card tile"><div className="label"><Ic icon={CalendarDays} tone="gold" />Já comprometido</div><div className="value">{brl(totalOut)}</div><div className="sub">faturas abertas, parcelas, financiamento e gastos fixos</div></div>
      </div>
      <div className="card">
        <h2><Ic icon={CalendarRange} size="sm" />Mês a mês <span className="muted" style={{ fontWeight: 500 }}>· toque num mês para ver</span></h2>
        <div style={{ height: 250 }}>
          <ResponsiveContainer>
            <BarChart data={rows} stackOffset="sign" margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barCategoryGap="24%" onClick={(e) => { const m = (e as { activeLabel?: string } | null)?.activeLabel; if (m) setSel(String(m)); }}>
              <CartesianGrid vertical={false} stroke="var(--grid)" />
              <XAxis dataKey="month" tickFormatter={monthLabel} {...axis} minTickGap={6} />
              <YAxis tickFormatter={compact} {...axis} width={62} tickCount={5} />
              <ReferenceLine y={0} stroke="var(--text-secondary)" />
              <Tooltip cursor={{ fill: 'var(--grid)', opacity: 0.5 }} content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const r = payload[0].payload as (typeof rows)[number];
                return <div className="chart-tip"><div className="k"><CalendarDays size={13} />{monthLabel(r.month)}</div><div className="row"><i style={{ background: 'var(--series-1)' }} />Entra <b>{brl(r.in)}</b></div><div className="row"><i style={{ background: 'var(--series-2)' }} />Sai <b>{brl(r.out)}</b></div></div>;
              }} />
              <Bar dataKey="in" stackId="a" fill={SUN_1} radius={[4, 4, 0, 0]} maxBarSize={26} />
              <Bar dataKey="saida" stackId="a" fill={SUN_2} radius={[4, 4, 0, 0]} maxBarSize={26} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="legend"><span><i style={{ background: 'var(--series-1)' }} />Entra</span><span><i style={{ background: 'var(--series-2)' }} />Já comprometido</span></div>
        <div className="chips" style={{ marginTop: 14 }} role="group" aria-label="Mês">
          {months.map((m) => <button key={m.month} className="chip" aria-pressed={cur?.month === m.month} onClick={() => setSel(m.month)}>{monthLabel(m.month)}</button>)}
        </div>
        {cur && (
          <ul className="agenda">
            {cur.events.length === 0 && <li className="muted">Nada previsto neste mês.</li>}
            {cur.events.map((e, i) => (
              <li key={i}>
                <span className="ag-day">{dateBr(e.date).slice(0, 5)}</span>
                <span className="ag-what"><b>{e.label}</b><small className="muted">{KIND[e.kind]}{e.estimated ? ' · estimado' : ''}</small></span>
                <b className={e.amount > 0 ? 'pos' : ''}>{e.amount > 0 ? '+' : '−'}{brl(Math.abs(e.amount))}</b>
              </li>
            ))}
          </ul>
        )}
        <p className="muted">
          Salário, atendimentos e os gastos do dia a dia não entram: a agenda mostra só o que já está marcado. Os juros repetem a média dos últimos pagamentos vistos no extrato, na mesma frequência; os vencimentos são líquidos de IR, pela taxa contratada.
          {noForecast > 0 && ` ${noForecast} ${noForecast === 1 ? 'aplicação paga' : 'aplicações pagam'} juros mas ainda não ${noForecast === 1 ? 'tem' : 'têm'} pagamento recente no extrato, então não ${noForecast === 1 ? 'aparece' : 'aparecem'} aqui.`}
        </p>
      </div>
    </div>
  );
}
