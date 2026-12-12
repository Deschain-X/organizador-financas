import { useMemo, useState, type FormEvent } from 'react';
import { Bar, BarChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { CalendarClock, ChartColumn, Coins, Layers, Pin, Plus, Receipt, Trash2, TrendingUp } from 'lucide-react';
import { INVESTMENT_INCOME, normalize } from '../../shared/categorize';
import { CATEGORIES, NON_SPENDING, type Category, type Dashboard, type FixedExpense } from '../../shared/types';
import { isSpending, monthOf } from '../../shared/analysis';
import { api, brl, monthLabel, pct } from '../api';
import { CatIcon } from '../categories';
import { axis, compact } from './Charts';
import { Ic } from './Ic';
import { GlobalValuationToggle } from './Valuation';
import { Money } from './Money';

const shift = (m: string, n: number) => {
  const [y, mo] = m.split('-').map(Number);
  const d = new Date(y, mo - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

/** Custo de vida: média dos últimos 12 meses fechados, por categoria, com os gastos fixos lançados à mão. */
export function MonthlyCost({ data, reload }: { data: Dashboard; reload: () => Promise<void> }) {
  const months = useMemo(() => Array.from({ length: 12 }, (_, i) => shift(data.month, i - 12)), [data.month]);
  const first = months[0];
  const spend = useMemo(
    () => data.recentTransactions.filter((t) => isSpending(t) && monthOf(t.date) >= first && monthOf(t.date) < data.month),
    [data.recentTransactions, first, data.month],
  );
  const covered = months.filter((m) => data.recentTransactions.some((t) => !t.id.startsWith('fixed:') && monthOf(t.date) === m));
  const n = Math.max(1, covered.length);

  const byMonth = months.map((m) => ({
    month: m,
    label: monthLabel(m),
    total: spend.filter((t) => monthOf(t.date) === m).reduce((s, t) => s - t.amount, 0),
  }));
  const total = byMonth.reduce((s, r) => s + r.total, 0);
  const avg = total / n;
  const fixedTotal = data.fixedExpenses.reduce((s, f) => s + f.amount, 0);
  const sorted = [...byMonth].filter((r) => covered.includes(r.month)).sort((a, b) => a.total - b.total);
  const mid = Math.floor(sorted.length / 2);
  const median = !sorted.length ? 0 : sorted.length % 2 ? sorted[mid].total : (sorted[mid - 1].total + sorted[mid].total) / 2;

  const byCat = useMemo(() => {
    const map = new Map<Category, number>();
    for (const t of spend) map.set(t.category, (map.get(t.category) ?? 0) - t.amount);
    return [...map.entries()].map(([category, v]) => ({ category, avg: v / n, share: total ? v / total : 0 })).filter((r) => Math.abs(r.avg) >= 1).sort((a, b) => b.avg - a.avg);
  }, [spend, n, total]);

  const earn = useMemo(() => {
    const inP = data.recentTransactions.filter((t) => t.amount > 0 && monthOf(t.date) >= first && monthOf(t.date) < data.month);
    const sum = (f: (t: (typeof inP)[number]) => boolean) => inP.filter(f).reduce((s, t) => s + t.amount, 0);
    const interest = sum((t) => t.category === 'Salário e renda' && INVESTMENT_INCOME.test(normalize(t.description)));
    const salary = sum((t) => t.category === 'Salário e renda') - interest;
    const visits = sum((t) => t.category === 'Atendimentos');
    const accrued = data.portfolioEarnings?.accrued ?? 0;
    const work = salary + visits;
    const all = work + interest + accrued;
    return { salary, visits, interest, accrued, work, all, rate: all > 0 ? (all - total) / all : null };
  }, [data.recentTransactions, data.portfolioEarnings, first, data.month, total]);

  const [busy, setBusy] = useState(false);
  const save = async (list: FixedExpense[]) => {
    setBusy(true);
    try { await api.saveFixedExpenses(list); await reload(); } finally { setBusy(false); }
  };
  const add = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const item: FixedExpense = {
      id: `f${Date.now()}`,
      description: String(f.get('description')),
      amount: Number(f.get('amount')),
      category: f.get('category') as Category,
      day: Number(f.get('day')) || 5,
      since: String(f.get('since')) || first,
    };
    await save([...data.fixedExpenses, item]);
    e.currentTarget?.reset();
  };

  return (
    <div className="stack">
      <div className="kpis">
        <div className="card tile hero">
          <div className="label"><Ic icon={Receipt} />Custo mensal médio</div>
          <div className="value"><Money value={avg} /></div>
          <div className="sub">Média de {n} {n === 1 ? 'mês' : 'meses'} ({monthLabel(covered[0] ?? first)} a {monthLabel(shift(data.month, -1))}), sem investimentos nem transferências</div>
        </div>
        <div className="card tile">
          <div className="label"><Ic icon={Layers} tone="gold" />Mês típico</div>
          <div className="value"><Money value={median} /></div>
          <div className="sub">Mediana: tira o peso de meses com gasto fora da curva</div>
        </div>
        <div className="card tile">
          <div className="label"><Ic icon={Pin} tone="blue" />Gastos fixos lançados</div>
          <div className="value"><Money value={fixedTotal} /></div>
          <div className="sub">{data.fixedExpenses.length ? `${pct((fixedTotal / (avg || 1)) * 100)} do custo médio` : 'Nenhum ainda'}</div>
        </div>
        <div className="card tile">
          <div className="label"><Ic icon={CalendarClock} tone="gold" />No ano</div>
          <div className="value"><Money value={total} /></div>
          <div className="sub">Maior mês {brl(sorted.at(-1)?.total ?? 0)} · menor {brl(sorted[0]?.total ?? 0)}</div>
        </div>
      </div>

      <div className="card">
        <div className="card-head">
          <h2><Ic icon={TrendingUp} tone="gold" size="sm" />Ganhos nos últimos 12 meses</h2>
          <GlobalValuationToggle />
        </div>
        <div className="chart-head">
          <span className="big">{brl(earn.all)}</span>
          <span className="muted">
            ganhos totais, contra {brl(total)} de custo{earn.rate !== null && ` · sobrou ${pct(earn.rate * 100)}`}
          </span>
        </div>
        <table>
          <tbody>
            <tr><td><Ic icon={Coins} size="sm" /> Salário (empresa)</td><td className="num">{brl(earn.salary)}</td><td className="num muted">{brl(earn.salary / 12)}/mês</td></tr>
            <tr><td><Ic icon={Coins} size="sm" /> Atendimentos</td><td className="num">{brl(earn.visits)}</td><td className="num muted">{brl(earn.visits / 12)}/mês</td></tr>
            <tr><td><Ic icon={TrendingUp} tone="gold" size="sm" /> Juros, cupons e dividendos pagos em conta</td><td className="num">{brl(earn.interest)}</td><td className="num muted">{brl(earn.interest / 12)}/mês</td></tr>
            <tr><td><Ic icon={TrendingUp} tone="gold" size="sm" /> Rendimento acumulado da carteira (sem cair em conta, {data.valuation?.curve ? 'na curva' : 'a mercado'})</td><td className="num">{brl(earn.accrued)}</td><td className="num muted">{brl(earn.accrued / 12)}/mês</td></tr>
            <tr><td><b>Total</b></td><td className="num"><b>{brl(earn.all)}</b></td><td className="num muted">{brl(earn.all / 12)}/mês</td></tr>
          </tbody>
        </table>
        <p className="muted">
          Só do trabalho sobraram {brl(earn.work - total)} ({earn.work > 0 ? pct(((earn.work - total) / earn.work) * 100) : '—'}).
          {data.portfolioEarnings?.estimated ? ` ${brl(data.portfolioEarnings.estimated)} do rendimento acumulado é estimativa pela taxa (fundos e exterior sem histórico).` : ''}
        </p>
      </div>

      <div className="card">
        <h2><Ic icon={ChartColumn} tone="gold" size="sm" />Custo de cada mês</h2>
        <div style={{ height: 240 }}>
          <ResponsiveContainer>
            <BarChart data={byMonth} margin={{ top: 8, right: 12, bottom: 0, left: 0 }} barCategoryGap="22%">
              <CartesianGrid vertical={false} stroke="var(--grid)" />
              <XAxis dataKey="label" {...axis} />
              <YAxis tickFormatter={compact} {...axis} width={62} tickCount={4} />
              <Tooltip
                cursor={{ fill: 'var(--grid)', opacity: 0.5 }}
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const r = payload[0].payload as (typeof byMonth)[number];
                  return <div className="chart-tip"><div className="k">{r.label}</div><div className="row"><i style={{ background: 'var(--series-1)' }} />Custo <b>{brl(r.total)}</b></div></div>;
                }}
              />
              <ReferenceLine y={avg} stroke="var(--series-2, #cf9c18)" strokeDasharray="4 4" label={{ value: `média ${compact(avg)}`, position: 'insideTopLeft', fill: 'var(--text-secondary)', fontSize: 11 }} />
              <Bar dataKey="total" fill="var(--series-1)" radius={[4, 4, 0, 0]} maxBarSize={22} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))' }}>
        <div className="card">
          <h2><Ic icon={Layers} size="sm" />Por categoria, por mês</h2>
          <table>
            <thead><tr><th>Categoria</th><th className="num">Média/mês</th><th className="num">Parte</th></tr></thead>
            <tbody>
              {byCat.map((r) => (
                <tr key={r.category}>
                  <td><span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}><CatIcon category={r.category} size={24} />{r.category}</span></td>
                  <td className="num">{brl(r.avg)}</td>
                  <td className="num muted">{pct(r.share * 100)}</td>
                </tr>
              ))}
              <tr><td><b>Total</b></td><td className="num"><b>{brl(avg)}</b></td><td /></tr>
            </tbody>
          </table>
        </div>

        <div className="card">
          <h2><Ic icon={Pin} tone="gold" size="sm" />Gastos fixos fora dos bancos conectados</h2>
          <p className="muted">Ex.: parcela do financiamento. Cada um vira um lançamento por mês, desde o mês de início, e entra no custo e nos gastos.</p>
          {data.fixedExpenses.length > 0 && (
            <table>
              <thead><tr><th>Descrição</th><th>Categoria</th><th className="num">Por mês</th><th /></tr></thead>
              <tbody>
                {data.fixedExpenses.map((f) => (
                  <tr key={f.id}>
                    <td>{f.description}<div className="muted small">dia {f.day} · desde {monthLabel(f.since)}</div></td>
                    <td>{f.category}</td>
                    <td className="num">{brl(f.amount)}</td>
                    <td><button className="btn ghost" disabled={busy} aria-label="Remover" onClick={() => save(data.fixedExpenses.filter((x) => x.id !== f.id))}><Trash2 size={15} /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <form className="inline" onSubmit={add} style={{ marginTop: 12, flexWrap: 'wrap', gap: 8 }}>
            <label style={{ flex: 1, minWidth: 160 }}>Descrição<input name="description" required placeholder="Financiamento imobiliário" /></label>
            <label>Valor/mês (R$)<input type="number" name="amount" step="0.01" min="0" required /></label>
            <label>Categoria
              <select name="category" defaultValue="Moradia">{CATEGORIES.filter((c) => !NON_SPENDING.has(c)).map((c) => <option key={c}>{c}</option>)}</select>
            </label>
            <label>Dia<input type="number" name="day" min="1" max="28" defaultValue={5} style={{ width: 64 }} /></label>
            <label>Desde<input type="month" name="since" defaultValue={first} /></label>
            <button className="btn primary" disabled={busy}><Plus size={15} />Adicionar</button>
          </form>
        </div>
      </div>
    </div>
  );
}
