import { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { CalendarDays, ChevronLeft, ChevronRight, ChartColumn, Layers, ListOrdered, Receipt, Wifi, X } from 'lucide-react';
import type { Category, Dashboard } from '../../shared/types';
import { addMonths, isSpending, monthOf } from '../../shared/analysis';
import { brl, dateBr, monthLabel, pct } from '../api';
import { CATEGORY_META, CatIcon } from '../categories';
import { axis, compact } from './Charts';
import { Ic } from './Ic';
import { Money } from './Money';
import { brandOf } from '../../shared/brands';
import { BrandLogo, BrandMark, displayName } from './BrandLogo';
import { futureInstallments } from '../../shared/agenda';
import { PeriodToggle, type PeriodMode } from './PeriodToggle';

/** Cada cartão ganha uma cor fixa (azul e dourado), usada no plástico e nos gráficos. */
const CARD_STYLES = [
  { color: '#4553d6', face: 'linear-gradient(135deg, #161640 0%, #2c2f96 55%, #4553d6 100%)' },
  { color: '#d9408f', face: 'linear-gradient(135deg, #8a1d5e 0%, #d9408f 48%, #f07a3a 100%)' },
  { color: '#8f3fc4', face: 'linear-gradient(135deg, #2b1a66 0%, #6a2aa6 52%, #b552d1 100%)' },
  { color: '#e2702f', face: 'linear-gradient(135deg, #a83c12 0%, #e2702f 50%, #f2a71b 100%)' },
];
const monthName = (m: string) => { const t = new Date(`${m}-15T12:00:00`).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }); return t[0].toUpperCase() + t.slice(1); };
const weekday = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('pt-BR', { weekday: 'short', day: 'numeric', month: 'short' });

export function Cards({ data }: { data: Dashboard }) {
  const cards = data.cards;
  const style = (id: string) => CARD_STYLES[Math.max(0, cards.findIndex((c) => c.id === id)) % CARD_STYLES.length];
  const [sel, setSel] = useState<string>(''); // '' = todos
  const [month, setMonth] = useState(data.month);
  const [cat, setCat] = useState<Category | ''>('');
  const [mode, setMode] = useState<PeriodMode>('mes');
  const [limit, setLimit] = useState(60);
  const [year, setYear] = useState(data.month.slice(0, 4));
  const yearly = mode === 'ano';
  const unit = yearly ? 'ano' : 'mês';

  const cardTx = useMemo(() => data.recentTransactions.filter((t) => cards.some((c) => c.id === t.accountId) && isSpending(t)), [data.recentTransactions, cards]);
  // Até 12 meses, começando no primeiro mês com compra (mínimo de 6 para o gráfico não ficar vazio).
  const months = useMemo(() => {
    const all = Array.from({ length: 12 }, (_, i) => addMonths(data.month, i - 11));
    const first = all.findIndex((m) => cardTx.some((t) => monthOf(t.date) === m));
    return all.slice(Math.min(first < 0 ? 6 : first, 6));
  }, [data.month, cardTx]);
  const years = useMemo(() => [...new Set([...cardTx.map((t) => t.date.slice(0, 4)), data.month.slice(0, 4)])].sort(), [cardTx, data.month]);
  // No modo ano, o gráfico mostra os 12 meses do ano escolhido.
  const chartMonths = yearly ? Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`).filter((m) => m <= data.month) : months;
  const period = yearly ? year : month;
  const prevPeriod = yearly ? String(Number(year) - 1) : addMonths(month, -1);
  const shown = sel ? cards.filter((c) => c.id === sel) : cards;
  const scoped = cardTx.filter((t) => !sel || t.accountId === sel);

  // Gasto por mês, uma coluna por cartão.
  const monthly = chartMonths.map((m) => {
    const row: Record<string, number | string> = { month: m };
    for (const c of shown) row[c.id] = Math.round(cardTx.filter((t) => t.accountId === c.id && monthOf(t.date) === m).reduce((s, t) => s - t.amount, 0));
    return row;
  });

  const inMonth = scoped.filter((t) => t.date.startsWith(period));
  const total = inMonth.reduce((s, t) => s - t.amount, 0);
  // No ano em andamento, compara com o ano anterior até o mesmo dia.
  const today = new Date().toISOString().slice(0, 10);
  const sameDay = (d: string) => !yearly || year !== today.slice(0, 4) || d.slice(5) <= today.slice(5);
  const prevTotal = scoped.filter((t) => t.date.startsWith(prevPeriod) && sameDay(t.date)).reduce((s, t) => s - t.amount, 0);
  const monthsWithData = new Set(inMonth.map((t) => monthOf(t.date))).size;
  const byCat = new Map<Category, number>();
  for (const t of inMonth) byCat.set(t.category, (byCat.get(t.category) ?? 0) - t.amount);
  const prevByCat = new Map<Category, number>();
  for (const t of scoped) if (t.date.startsWith(prevPeriod) && sameDay(t.date)) prevByCat.set(t.category, (prevByCat.get(t.category) ?? 0) - t.amount);
  const cats = [...byCat.entries()].sort((a, b) => b[1] - a[1]);
  const list = inMonth.filter((t) => !cat || t.category === cat).sort((a, b) => (a.date < b.date ? 1 : -1));
  const mi = months.indexOf(month);
  const yi = years.indexOf(year);
  const canPrev = yearly ? yi > 0 : mi > 0;
  const canNext = yearly ? yi < years.length - 1 : mi < months.length - 1;
  const step = (d: number) => (yearly ? setYear(years[yi + d]) : setMonth(months[mi + d]));
  const switchMode = (m: PeriodMode) => { setMode(m); if (m === 'ano') setYear(month.slice(0, 4)); };
  const cardName = (id: string) => { const c = cards.find((x) => x.id === id); return c ? brandOf(c.institution)?.name ?? c.institution : ''; };

  const coming = useMemo(() => futureInstallments(data.recentTransactions, today).filter((f) => cards.some((c) => c.id === f.accountId) && (!sel || f.accountId === sel)), [data.recentTransactions, today, cards, sel]);
  const comingMonths = [...new Set(coming.map((c) => c.month))];
  if (cards.length === 0) {
    return <div className="notice">Nenhum cartão ainda. Eles chegam pela conexão com os bancos, ou podem ser cadastrados em Ajustes.</div>;
  }

  return (
    <div className="stack">
      <div className="plastics">
        {cards.length > 1 && (
          <button className={`plastic all ${sel === '' ? 'on' : ''}`} onClick={() => setSel('')}>
            <span className="pl-top"><Layers size={18} />Todos os cartões</span>
            <span className="pl-amt"><small>Faturas em aberto</small>{brl(cards.reduce((s, c) => s + c.openBill, 0))}</span>
            <span className="pl-foot">{cards.length} cartões · {brl(cards.reduce((s, c) => s + c.spentThisMonth, 0))} gastos este mês</span>
          </button>
        )}
        {cards.map((c) => {
          const used = c.creditLimit ? Math.min(100, ((c.creditLimit - (c.availableLimit ?? c.creditLimit - c.openBill)) / c.creditLimit) * 100) : null;
          return (
            <button key={c.id} className={`plastic ${sel === c.id ? 'on' : ''}`} style={{ background: style(c.id).face }} onClick={() => setSel(sel === c.id ? '' : c.id)}>
              <span className="pl-top">
                <b className="pl-brand">{brandOf(c.institution) && <BrandMark brand={brandOf(c.institution)!} size={26} />}{brandOf(c.institution)?.name ?? c.institution}</b>
                <span className="chip-ic" aria-hidden><Wifi size={16} style={{ transform: 'rotate(90deg)' }} /></span>
              </span>
              <span className="pl-amt"><small>Fatura atual</small>{brl(c.openBill, 2)}</span>
              <span className="pl-foot">
                {c.name}
                <span>{c.dueDate ? `vence ${dateBr(c.dueDate).slice(0, 5)}` : ''}</span>
              </span>
              {used !== null && <span className="pl-limit" title={`${pct(used)} do limite usado`}><i style={{ width: `${used}%` }} /></span>}
              {used !== null && <span className="pl-limit-txt">{brl(Math.max(0, c.availableLimit ?? c.creditLimit! - c.openBill))} livres de {brl(c.creditLimit!)}</span>}
            </button>
          );
        })}
      </div>

      <div className="card">
        <h2><Ic icon={ChartColumn} size="sm" />Gasto por mês{yearly ? ` em ${year}` : ''} {sel ? `· ${cardName(sel)}` : '· por cartão'} <span className="muted" style={{ fontWeight: 500 }}>· toque num mês para ver</span></h2>
        <div style={{ height: 220 }}>
          <ResponsiveContainer>
            <BarChart data={monthly} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barGap={2} barCategoryGap="24%"
              onClick={(e) => { const m = (e as { activeLabel?: string } | null)?.activeLabel; if (m) { setMonth(String(m)); setMode('mes'); } }}>
              <CartesianGrid vertical={false} stroke="var(--grid)" />
              <XAxis dataKey="month" tickFormatter={monthLabel} {...axis}
                tick={(p: { x: number | string; y: number | string; payload: { value: string } }) => (
                  <text x={Number(p.x)} y={Number(p.y) + 12} textAnchor="middle" fontSize={11.5} fontWeight={!yearly && p.payload.value === month ? 700 : 400}
                    fill={!yearly && p.payload.value === month ? 'var(--text-primary)' : 'var(--text-secondary)'}>{monthLabel(p.payload.value)}</text>
                )} />
              <YAxis tickFormatter={compact} {...axis} width={62} tickCount={4} />
              <Tooltip
                cursor={{ fill: 'var(--grid)', opacity: 0.5 }}
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const r = payload[0].payload as Record<string, number | string>;
                  return (
                    <div className="chart-tip">
                      <div className="k"><CalendarDays size={13} />{monthLabel(String(r.month))}</div>
                      {shown.map((c) => (
                        <div key={c.id} className="row"><i style={{ background: style(c.id).color }} />{cardName(c.id)} <b>{brl(Number(r[c.id]))}</b></div>
                      ))}
                    </div>
                  );
                }}
              />
              {shown.map((c) => (
                <Bar key={c.id} dataKey={c.id} name={c.institution} fill={style(c.id).color} radius={[4, 4, 0, 0]} maxBarSize={16} animationDuration={800} />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>
        {shown.length > 1 && (
          <div className="legend">
            {shown.map((c) => <span key={c.id}><i style={{ background: style(c.id).color }} />{cardName(c.id)}</span>)}
          </div>
        )}
      </div>

      <div className="spend-bar">
        <div className="spend-bar" style={{ gap: 8 }}>
          <PeriodToggle value={mode} onChange={switchMode} />
          <div className="month-nav">
            <button className="icon-btn" aria-label={yearly ? 'Ano anterior' : 'Mês anterior'} disabled={!canPrev} onClick={() => step(-1)}><ChevronLeft size={18} /></button>
            <span className="month-label"><CalendarDays size={15} />{yearly ? year : monthName(month)}</span>
            <button className="icon-btn" aria-label={yearly ? 'Próximo ano' : 'Próximo mês'} disabled={!canNext} onClick={() => step(1)}><ChevronRight size={18} /></button>
          </div>
        </div>
        <div className="month-sum">
          <span className="big"><Money value={total} digits={2} /></span>
          <span className={`muted ${prevTotal > 0 && total > prevTotal ? 'neg' : ''}`}>
            {prevTotal > 0 ? `${total > prevTotal ? '▲' : '▼'} ${pct(Math.abs((total - prevTotal) / prevTotal) * 100)} vs ${yearly ? prevPeriod : monthLabel(prevPeriod)}` : ''}
            {yearly && monthsWithData > 0 ? `${prevTotal > 0 ? ' · ' : ''}média de ${brl(total / monthsWithData)} por mês` : ''}
          </span>
        </div>
      </div>

      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))' }}>
        <div className="card">
          <h2><Ic icon={Layers} tone="gold" size="sm" />Por tipo de compra</h2>
          {cats.length === 0 && <p className="muted">Nenhuma compra neste {unit}.</p>}
          <div className="cat-rows">
            {cats.map(([c, v]) => {
              const p = prevByCat.get(c) ?? 0;
              return (
                <button key={c} className={`cat-row ${cat === c ? 'on' : ''}`} style={{ '--c': CATEGORY_META[c]?.color } as React.CSSProperties} onClick={() => setCat(cat === c ? '' : c)}>
                  <CatIcon category={c} size={34} />
                  <span className="cr-main">
                    <span className="cr-top"><b>{c}</b><b className="num">{brl(v)}</b></span>
                    <span className="cr-bar"><i style={{ width: `${(v / cats[0][1]) * 100}%` }} /></span>
                    <span className="cr-sub">
                      <span>{pct((v / Math.max(1, total)) * 100)} do {unit}</span>
                      <span>{p > 0 ? (Math.abs(v - p) < 1 ? `igual ao ${unit} anterior` : `${v > p ? '▲' : '▼'} ${brl(Math.abs(v - p))}`) : yearly && prevTotal === 0 ? `${brl(v / Math.max(1, monthsWithData))}/mês` : 'novo'}</span>
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="card">
          <div className="tx-head">
            <h2 style={{ margin: 0 }}><Ic icon={Receipt} size="sm" />Compras</h2>
            {cat && <button className="chip on-filter" onClick={() => setCat('')}><CatIcon category={cat} size={18} />{cat}<X size={13} /></button>}
          </div>
          {list.length === 0 && <p className="muted">Nenhuma compra com esse filtro.</p>}
          {list.slice(0, limit).map((t) => (
            <div key={t.id} className="tx">
              <BrandLogo text={t.description} category={t.category} size={36} />
              <div className="tx-main">
                <div className="tx-desc" title={t.description}>{displayName(t.description)}{displayName(t.description).toLowerCase() !== t.description.toLowerCase() && <small className="raw">{t.description}</small>}</div>
                <div className="tx-sub muted">
                  {weekday(t.date)} · {t.category}
                  {!sel && cards.length > 1 && <span className="card-tag" style={{ background: style(t.accountId).color }}>{cardName(t.accountId)}</span>}
                </div>
              </div>
              <div className="tx-amt">{brl(-t.amount, 2)}</div>
              <span />
            </div>
          ))}
          {list.length > limit && <button className="btn" onClick={() => setLimit(limit + 100)}>Mostrar mais ({list.length - limit} restantes)</button>}
        </div>
      </div>

      <div className="card">
        <h2><Ic icon={ListOrdered} tone="blue" size="sm" />Parcelas que ainda vêm</h2>
        {coming.length === 0 ? <p className="muted" style={{ margin: 0 }}>Nenhuma compra parcelada em aberto{sel ? ' neste cartão' : ''}.</p> : (
          <>
            <p className="muted" style={{ marginTop: 0 }}>{brl(coming.reduce((s, c) => s + c.amount, 0))} já comprometidos nas próximas faturas.</p>
            <div className="inst-months">
              {comingMonths.map((m) => {
                const l = coming.filter((c) => c.month === m);
                return (
                  <details key={m} open={m === comingMonths[0]}>
                    <summary><b>{monthName(m)}</b><span className="muted">{l.length} {l.length === 1 ? 'parcela' : 'parcelas'}</span><b className="num">{brl(l.reduce((s, c) => s + c.amount, 0))}</b></summary>
                    <ul>{l.map((c, i) => <li key={i}><span>{displayName(c.description)}{c.n !== null && <small className="muted"> {c.n} de {c.of}</small>}{!sel && cards.length > 1 && <small className="muted"> · {cardName(c.accountId)}</small>}</span><span className="num">{brl(c.amount, 2)}</span></li>)}</ul>
                  </details>
                );
              })}
            </div>
          </>
        )}
      </div>

      {shown.some((c) => c.bills.length > 0) && (
        <div className="card">
          <h2><Ic icon={Receipt} tone="gold" size="sm" />Faturas fechadas</h2>
          {shown.filter((c) => c.bills.length > 0).map((c) => (
            <div key={c.id} className="bills">
              <div className="muted" style={{ fontWeight: 600 }}>{cardName(c.id)} · média {brl(c.bills.reduce((s, b) => s + b.total, 0) / c.bills.length)}</div>
              <div className="bill-strip">
                {c.bills.map((b) => (
                  <div key={b.dueDate} className="bill" title={`Vencimento ${dateBr(b.dueDate)}`}>
                    <i style={{ height: `${(b.total / Math.max(...c.bills.map((x) => x.total))) * 100}%`, background: style(c.id).color }} />
                    <span>{monthLabel(b.dueDate.slice(0, 7))}</span>
                    <b>{compact(b.total)}</b>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
