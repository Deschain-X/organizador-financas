import { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Briefcase, CalendarClock, ChartColumn, Coins, Layers, Pin, Receipt, Trash2, TrendingUp } from 'lucide-react';
import { yearBalance } from '../../shared/cost';
import { CATEGORIES, NON_SPENDING, type Category, type Dashboard, type FixedExpense } from '../../shared/types';
import { isSpending, monthOf } from '../../shared/analysis';
import { api, brl, monthLabel, pct } from '../api';
import { CatIcon } from '../categories';
import { axis, compact, SUN_1 } from './Charts';
import { Ic } from './Ic';
import { GlobalValuationToggle } from './Valuation';
import { Money } from './Money';
import { CardTable, notify, SaveForm } from './Kit';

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

  const y = useMemo(() => yearBalance(data), [data]);
  const returns = y.interest + y.accrued;
  const span = y.months.length ? `${monthLabel(y.months[0])} a ${monthLabel(y.months.at(-1)!)}` : '';

  const [busy, setBusy] = useState(false);
  const save = async (list: FixedExpense[]) => { await api.saveFixedExpenses(list); await reload(); };
  const add = async (o: Record<string, string>) => {
    await save([...data.fixedExpenses, { id: `f${Date.now()}`, description: o.description, amount: Number(o.amount), category: o.category as Category, day: Number(o.day) || 5, since: o.since || first }]);
    return 'Gasto fixo adicionado.';
  };
  const removeFixed = async (f: FixedExpense) => {
    const before = data.fixedExpenses;
    setBusy(true);
    try {
      await save(before.filter((x) => x.id !== f.id));
      notify(`${f.description}: removido.`, { undo: () => save(before) });
    } catch (e) {
      notify(`Não deu para remover: ${(e as Error).message}`, { tone: 'error' });
    } finally {
      setBusy(false);
    }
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

      <div className="grid two">
        <div className="card">
          <h2><Ic icon={Briefcase} size="sm" />O que sobrou do seu trabalho</h2>
          <div className="chart-head">
            <span className={`big ${y.surplus < 0 ? 'neg' : ''}`}>{brl(y.surplus)}</span>
            <span className="muted">{y.surplusRate !== null ? `${pct(y.surplusRate * 100)} do que você ganhou trabalhando` : 'sem renda do trabalho no período'}</span>
          </div>
          <table>
            <tbody>
              <tr><td><Ic icon={Coins} size="sm" /> Salário (empresa)</td><td className="num">{brl(y.salary)}</td><td className="num muted">{brl(y.salary / n)}/mês</td></tr>
              <tr><td><Ic icon={Coins} size="sm" /> Atendimentos</td><td className="num">{brl(y.visits)}</td><td className="num muted">{brl(y.visits / n)}/mês</td></tr>
              <tr><td><Ic icon={Receipt} tone="gold" size="sm" /> Gastos</td><td className="num">−{brl(y.spend)}</td><td className="num muted">−{brl(y.spend / n)}/mês</td></tr>
              <tr><td><b>Sobra</b></td><td className="num"><b>{brl(y.surplus)}</b></td><td className="num muted">{brl(y.surplus / n)}/mês</td></tr>
            </tbody>
          </table>
          <p className="muted" style={{ marginBottom: 0 }}>Ganhos e gastos dos mesmos {n} {n === 1 ? 'mês fechado' : 'meses fechados'}{span && ` (${span})`}.</p>
        </div>
        <div className="card">
          <div className="card-head">
            <h2><Ic icon={TrendingUp} tone="gold" size="sm" />O que as aplicações renderam</h2>
            <GlobalValuationToggle />
          </div>
          <div className="chart-head"><span className="big">{brl(returns)}</span><span className="muted">à parte da sobra: a maior parte fica aplicada</span></div>
          <table>
            <tbody>
              <tr><td>Juros, cupons e dividendos que caíram na conta</td><td className="num">{brl(y.interest)}</td></tr>
              <tr><td>Rendimento que ficou nas aplicações, em 12 meses ({(data.model?.mode === 'curva') ? 'na curva' : 'a mercado'})</td><td className="num">{brl(y.accrued)}</td></tr>
            </tbody>
          </table>
          {data.portfolioEarnings?.estimated ? <p className="muted" style={{ marginBottom: 0 }}>{brl(data.portfolioEarnings.estimated)} do rendimento é estimativa pela taxa (fundos e exterior sem histórico).</p> : null}
        </div>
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
              <ReferenceLine y={avg} stroke="var(--series-2)" strokeDasharray="4 4" label={{ value: `média ${compact(avg)}`, position: 'insideTopLeft', fill: 'var(--text-secondary)', fontSize: 12 }} />
              <Bar dataKey="total" fill={SUN_1} radius={[4, 4, 0, 0]} maxBarSize={22} />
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
            <CardTable>
              <thead><tr><th>Descrição</th><th>Categoria</th><th className="num">Por mês</th><th /></tr></thead>
              <tbody>
                {data.fixedExpenses.map((f) => (
                  <tr key={f.id}>
                    <td>{f.description}<div className="muted small">dia {f.day} · desde {monthLabel(f.since)}</div></td>
                    <td>{f.category}</td>
                    <td className="num">{brl(f.amount)}</td>
                    <td><button className="btn ghost" disabled={busy} aria-label="Remover" onClick={() => void removeFixed(f)}><Trash2 size={15} /></button></td>
                  </tr>
                ))}
              </tbody>
            </CardTable>
          )}
          <SaveForm label="Adicionar" clear save={add} style={{ marginTop: 12 }}>
            <label style={{ flex: 1, minWidth: 160 }}>Descrição<input name="description" required placeholder="Financiamento imobiliário" /></label>
            <label>Valor/mês (R$)<input type="number" name="amount" step="0.01" min="0" required /></label>
            <label>Categoria
              <select name="category" defaultValue="Moradia">{CATEGORIES.filter((c) => !NON_SPENDING.has(c)).map((c) => <option key={c}>{c}</option>)}</select>
            </label>
            <label>Dia<input type="number" name="day" min="1" max="28" defaultValue={5} style={{ width: 64 }} /></label>
            <label>Desde<input type="month" name="since" defaultValue={first} /></label>
          </SaveForm>
        </div>
      </div>
    </div>
  );
}
