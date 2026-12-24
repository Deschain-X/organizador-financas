import { useMemo, useRef, useState } from 'react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { BriefcaseBusiness, CarFront, Shapes, ShieldCheck, Sparkles, ArrowUpRight, CalendarDays, ChevronLeft, ChevronRight, CreditCard, Landmark, Layers, Plus, Search, X } from 'lucide-react';
import { CATEGORIES, NON_SPENDING, type Category, type Dashboard } from '../../shared/types';
import { isSpending, monthOf } from '../../shared/analysis';
import { api, brl, dateBr, monthLabel, pct } from '../api';
import { CATEGORY_GROUPS, CATEGORY_META, CatIcon, groupOf } from '../categories';
import { axis, compact, SUN_1 } from './Charts';
import { Ic } from './Ic';
import { normalize } from '../../shared/categorize';
import { notify, removeWithUndo, SaveForm } from './Kit';
import { Money } from './Money';
import { brandOf } from '../../shared/brands';
import { AccountTag, BrandLogo, BrandMark, displayName } from './BrandLogo';
import { PeriodToggle, type PeriodMode } from './PeriodToggle';

/** Cada grupo tem uma face própria (azuis e dourados, como os cartões). */
const GROUP_FACE: Record<string, string> = {
  Essenciais: 'linear-gradient(135deg, #161640 0%, #2c2f96 55%, #4553d6 100%)',
  'Estilo de vida': 'linear-gradient(135deg, #8a1d5e 0%, #d9408f 48%, #f07a3a 100%)',
  'Carro e transporte': 'linear-gradient(135deg, #2b1a66 0%, #6a2aa6 52%, #b552d1 100%)',
  'Trabalho e impostos': 'linear-gradient(135deg, #a83c12 0%, #e2702f 50%, #f2a71b 100%)',
  Outros: 'linear-gradient(135deg, #221f45 0%, #4a4580 55%, #8a85bd 100%)',
};
const GROUP_ICON: Record<string, typeof Layers> = { Essenciais: ShieldCheck, 'Estilo de vida': Sparkles, 'Carro e transporte': CarFront, 'Trabalho e impostos': BriefcaseBusiness };
const weekday = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
const monthName = (m: string) => { const t = new Date(`${m}-15T12:00:00`).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }); return t[0].toUpperCase() + t.slice(1); };
const daysIn = (m: string) => { const [y, mo] = m.split('-').map(Number); return new Date(y, mo, 0).getDate(); };
const MONTHS_SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const prevMonth = (m: string) => { const [y, mo] = m.split('-').map(Number); const d = new Date(y, mo - 2, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };

export function Spending({ data, reload }: { data: Dashboard; reload: () => Promise<void> }) {
  const all = data.recentTransactions;
  const months = useMemo(() => {
    const set = new Set(all.map((t) => monthOf(t.date)));
    set.add(data.month);
    return [...set].sort();
  }, [all, data.month]);
  const [month, setMonth] = useState(data.month);
  const [mode, setMode] = useState<PeriodMode>('mes');
  const [year, setYear] = useState(data.month.slice(0, 4));
  const years = useMemo(() => [...new Set(months.map((m) => m.slice(0, 4)))], [months]);
  const yearly = mode === 'ano';
  const period = yearly ? year : month;
  const prevPeriod = yearly ? String(Number(year) - 1) : prevMonth(month);
  const unit = yearly ? 'ano' : 'mês';
  const inP = (d: string, p: string) => d.startsWith(p);
  const [account, setAccount] = useState<string>('');
  const [cat, setCat] = useState<Category | ''>('');
  const [q, setQ] = useState('');
  const [who, setWho] = useState('');
  const panelRef = useRef<HTMLElement>(null);
  const leftRef = useRef<HTMLElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [limit, setLimit] = useState(80);
  const accounts = data.accounts.filter((a) => a.kind !== 'bem' && all.some((t) => t.accountId === a.id));
  const budgets = new Map(data.spending.byCategory.map((c) => [c.category, c.budget]));

  const scoped = all.filter((t) => !account || t.accountId === account);
  const sumBy = (m: string) => {
    const out = new Map<Category, number>();
    for (const t of scoped) if (inP(t.date, m) && isSpending(t)) out.set(t.category, (out.get(t.category) ?? 0) - t.amount);
    return out;
  };
  const cur = sumBy(period);
  const prevTotal = [...sumBy(prevPeriod).values()].reduce((a, b) => a + b, 0);
  const total = [...cur.values()].reduce((a, b) => a + b, 0);
  const cats = [...cur.entries()].sort((a, b) => b[1] - a[1]);
  const [grp, setGrp] = useState('');
  const groupTotals = [...CATEGORY_GROUPS.map((g) => g.label), 'Outros']
    .map((label) => {
      const items = cats.filter(([c]) => groupOf(c) === label);
      return { label, items, total: items.reduce((t, [, v]) => t + v, 0) };
    })
    .filter((g) => g.total > 0)
    .sort((a, b) => b.total - a.total);
  const today = new Date().toISOString().slice(0, 10);
  const isCurrent = yearly ? year === data.month.slice(0, 4) : month === data.month;
  const daysSoFar = month === data.month ? Number(today.slice(8, 10)) : daysIn(month);
  // No ano: média por mês com gasto (o primeiro ano pode começar no meio).
  const monthsWithData = new Set(scoped.filter((t) => inP(t.date, year) && isSpending(t)).map((t) => monthOf(t.date))).size;
  const sameDayLabel = yearly ? `${today.slice(8, 10)}/${today.slice(5, 7)}/${prevPeriod}` : `dia ${daysSoFar} de ${monthLabel(prevPeriod)}`;

  // Ano: gasto de cada mês, este ano contra o anterior.
  const byMonth = useMemo(() => MONTHS_SHORT.map((label, i) => {
    const mm = String(i + 1).padStart(2, '0');
    const sum = (y: string) => scoped.filter((t) => monthOf(t.date) === `${y}-${mm}` && isSpending(t) && (cat ? t.category === cat : !grp || groupOf(t.category) === grp)).reduce((s, t) => s - t.amount, 0);
    const future = `${year}-${mm}` > data.month;
    return { label, month: `${year}-${mm}`, now: future ? null : Math.round(sum(year)), before: Math.round(sum(String(Number(year) - 1))) };
  }), [scoped, year, cat, grp, data.month]);

  const hasPrev = prevTotal > 0;

  // Gasto acumulado dia a dia: este mês contra o anterior (no mesmo filtro de conta e categoria).
  const pace = useMemo(() => {
    const daily = (m: string) => {
      const arr = new Array(32).fill(0);
      for (const t of scoped) if (monthOf(t.date) === m && isSpending(t) && (cat ? t.category === cat : !grp || groupOf(t.category) === grp)) arr[Number(t.date.slice(8, 10))] += -t.amount;
      return arr;
    };
    const a = daily(month);
    const b = daily(prevMonth(month));
    const rows = [];
    let ca = 0;
    let cb = 0;
    for (let d = 1; d <= Math.max(daysIn(month), daysIn(prevMonth(month))); d++) {
      ca += a[d];
      cb += b[d];
      rows.push({ day: d, now: d <= daysSoFar && d <= daysIn(month) ? Math.round(ca) : null, before: d <= daysIn(prevMonth(month)) ? Math.round(cb) : null });
    }
    return rows;
  }, [scoped, month, cat, grp, daysSoFar]);

  // Busca sem se importar com acento e maiúsculas, no nome, na categoria, na conta e no valor ("89,90" ou "89").
  const needle = normalize(q.trim());
  const amountText = needle.replace(/^r\$\s*/, '').replace(/\./g, '');
  const isAmount = /^\d+(,\d{0,2})?$/.test(amountText);
  const accountName = new Map(data.accounts.map((a) => [a.id, a.institution]));
  const matches = (t: (typeof all)[number]) =>
    !needle ||
    normalize(`${t.description} ${displayName(t.description)} ${t.category} ${accountName.get(t.accountId) ?? ''}`).includes(needle) ||
    (isAmount && Math.abs(t.amount).toFixed(2).replace('.', ',').startsWith(amountText));
  const txs = scoped
    .filter((t) => inP(t.date, period) && (!cat || t.category === cat) && (cat || !grp || groupOf(t.category) === grp) && (!who || displayName(t.description) === who) && matches(t))
    .sort((a, b) => (a.date < b.date ? 1 : -1));
  const shortDate = (d: string) => dateBr(d).slice(0, yearly ? 10 : 5);
  const txFrom = shortDate(txs[txs.length - 1]?.date ?? `${month}-01`);
  const txTo = shortDate(txs[0]?.date ?? `${month}-01`);
  const groups: [string, typeof txs][] = [];
  for (const t of txs.slice(0, limit)) {
    const g = groups[groups.length - 1];
    if (g && g[0] === t.date) g[1].push(t);
    else groups.push([t.date, [t]]);
  }

  const add = async (o: Record<string, string>) => {
    const value = Math.abs(Number(o.amount));
    await api.addTransaction({ date: o.date, description: o.description, amount: o.kind === 'saida' ? -value : value, category: o.category || undefined });
    await reload();
    return 'Lançamento salvo.';
  };
  const [saving, setSaving] = useState('');
  const setCategory = async (id: string, name: string, from: Category, to: Category) => {
    const apply = async (c: Category) => { const r = await api.setCategory(id, c); await reload(); return r.changed; };
    setSaving(id);
    try {
      const n = await apply(to);
      notify(`${name}: ${to}${n > 1 ? `, em ${n} lançamentos iguais` : ''}.`, { undo: () => apply(from) });
    } catch (e) {
      notify(`A categoria não foi salva: ${(e as Error).message}`, { tone: 'error' });
    } finally {
      setSaving('');
    }
  };

  const mi = months.indexOf(month);
  const yi = years.indexOf(year);
  const navPrev = () => (yearly ? setYear(years[yi - 1]) : setMonth(months[mi - 1]));
  const navNext = () => (yearly ? setYear(years[yi + 1]) : setMonth(months[mi + 1]));
  const canPrev = yearly ? yi > 0 : mi > 0;
  const canNext = yearly ? yi < years.length - 1 : mi < months.length - 1;
  const switchMode = (m: PeriodMode) => { setMode(m); if (m === 'ano') setYear(month.slice(0, 4)); else if (!month.startsWith(year)) setMonth(months.filter((x) => x.startsWith(year)).pop() ?? month); };

  // Seleção atual (tudo, um grupo ou uma categoria): é o que o painel da direita resume e lista.
  const sel = cat || grp;
  const inSel = (c: Category) => (cat ? c === cat : grp ? groupOf(c) === grp : true);
  const selSpend = scoped.filter((t) => inP(t.date, period) && isSpending(t) && inSel(t.category));
  const selTotal = selSpend.reduce((s, t) => s - t.amount, 0);
  const selBase = scoped
    .filter((t) => inP(t.date, prevPeriod) && isSpending(t) && inSel(t.category) && (!isCurrent || (yearly ? t.date.slice(5) <= today.slice(5) : Number(t.date.slice(8, 10)) <= daysSoFar)))
    .reduce((s, t) => s - t.amount, 0);
  const selChange = selBase > 0 ? ((selTotal - selBase) / selBase) * 100 : null;
  const selCats = cats.filter(([c]) => inSel(c));
  const selBudget = cat && !yearly ? budgets.get(cat) ?? null : null;
  const biggest = selSpend.reduce<(typeof selSpend)[number] | null>((m, t) => (!m || t.amount < m.amount ? t : m), null);
  const byWho = new Map<string, { name: string; sum: number; n: number; sample: string; category: Category }>();
  for (const t of selSpend) {
    const name = displayName(t.description);
    const m = byWho.get(name) ?? { name, sum: 0, n: 0, sample: t.description, category: t.category };
    m.sum -= t.amount;
    m.n += 1;
    byWho.set(name, m);
  }
  const merchants = [...byWho.values()].sort((x, y) => y.sum - x.sum);
  const selFace = cat ? undefined : grp ? GROUP_FACE[grp] ?? GROUP_FACE.Outros : 'var(--brand)';
  const SelIcon = grp ? GROUP_ICON[grp] ?? Shapes : Layers;
  const narrow = () => window.matchMedia('(max-width: 1180px)').matches;
  /** Escolhe um grupo ou uma categoria; em tela estreita, leva até o painel das movimentações. */
  const pick = (c: Category | '', g: string) => {
    setCat(c);
    setGrp(g);
    setWho('');
    setLimit(80);
    if (listRef.current) listRef.current.scrollTop = 0;
    if ((c || g) && narrow()) requestAnimationFrame(() => panelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };

  return (
    <div className="stack">
      <div className="spend-bar">
        <PeriodToggle value={mode} onChange={switchMode} />
        <div className="month-nav">
          <button className="icon-btn" aria-label={yearly ? 'Ano anterior' : 'Mês anterior'} disabled={!canPrev} onClick={navPrev}><ChevronLeft size={18} /></button>
          <span className="month-label"><CalendarDays size={15} />{yearly ? year : monthName(month)}</span>
          <button className="icon-btn" aria-label={yearly ? 'Próximo ano' : 'Próximo mês'} disabled={!canNext} onClick={navNext}><ChevronRight size={18} /></button>
        </div>
        <div className="chips">
          <button className="chip" aria-pressed={!account} onClick={() => setAccount('')}><Layers size={14} />Todas as contas</button>
          {accounts.map((a) => (
            <button key={a.id} className="chip" aria-pressed={account === a.id} onClick={() => setAccount(account === a.id ? '' : a.id)}>
              {brandOf(a.institution) ? <BrandMark brand={brandOf(a.institution)!} size={18} /> : a.kind === 'cartao' ? <CreditCard size={14} /> : <Landmark size={14} />}
              {brandOf(a.institution)?.name ?? a.institution} {a.kind === 'cartao' ? 'cartão' : 'conta'}
            </button>
          ))}
        </div>
      </div>

      <details className="card add-tx">
        <summary><Ic icon={Plus} tone="gold" size="sm" />Lançar à mão</summary>
        <SaveForm label="Adicionar" clear save={add} style={{ marginTop: 14 }}>
          <label>Data<input type="date" name="date" required defaultValue={new Date().toISOString().slice(0, 10)} /></label>
          <label style={{ flex: 1, minWidth: 160 }}>Descrição<input name="description" required placeholder="Ex.: Padaria" /></label>
          <label>Tipo
            <select name="kind"><option value="saida">Saída</option><option value="entrada">Entrada</option></select>
          </label>
          <label>Valor (R$)<input type="number" name="amount" step="0.01" min="0" required /></label>
          <label>Categoria
            <select name="category"><option value="">Automática</option>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select>
          </label>
        </SaveForm>
      </details>

      <div className="spend-cols">
        <section className="card spend-left" ref={leftRef} aria-label="Para onde foi o dinheiro">
          <div className="sl-head">
            <h2><Ic icon={Layers} size="sm" />Para onde foi</h2>
            <b><Money value={total} /></b>
          </div>
          {cats.length === 0 ? (
            <p className="muted">Sem gastos neste {unit}{account ? ' nesta conta' : ''}.</p>
          ) : (
            <>
              {groupTotals.map((g) => {
                const share = (g.total / Math.max(1, total)) * 100;
                const G = GROUP_ICON[g.label] ?? Shapes;
                const gOn = !cat && grp === g.label;
                return (
                  <div key={g.label} className={`sl-group ${grp && !gOn ? 'dim' : ''}`}>
                    <button className="sl-gh" aria-pressed={gOn} style={{ '--face': GROUP_FACE[g.label] ?? GROUP_FACE.Outros } as React.CSSProperties}
                      onClick={() => pick('', gOn ? '' : g.label)}>
                      <span className="gp-ic"><G size={15} strokeWidth={2.1} aria-hidden /></span>
                      <span className="nm">{g.label}</span>
                      <b>{brl(g.total)}</b>
                      <em>{pct(share)}</em>
                    </button>
                    {g.items.map(([c, v]) => {
                      const budget = yearly ? null : budgets.get(c) ?? null;
                      const over = budget !== null && v > budget;
                      const max = cats[0][1];
                      return (
                        <button key={c} className={`cat-line sl-cat ${cat === c ? 'on' : ''}`} aria-pressed={cat === c} style={{ '--c': CATEGORY_META[c]?.color } as React.CSSProperties}
                          title={over ? `${brl(v - budget)} acima do orçamento de ${brl(budget)}` : budget !== null ? `${brl(budget - v)} livre no orçamento de ${brl(budget)}` : undefined}
                          onClick={() => pick(cat === c ? '' : c, '')}>
                          <CatIcon category={c} size={28} />
                          <span className="nm">{c}</span>
                          <span className="amt">{brl(v)}</span>
                          <span className="bar">
                            <i style={{ width: `${(v / max) * 100}%` }} />
                            {budget !== null && budget <= max && <em style={{ left: `${(budget / max) * 100}%` }} />}
                          </span>
                          <span className={`pc ${over ? 'warn' : ''}`}>{over ? 'acima' : pct((v / Math.max(1, total)) * 100)}</span>
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </>
          )}
        </section>

        <section className="card spend-panel" ref={panelRef} aria-label="Movimentações">
          <div className="sp-head" style={{ '--face': selFace, '--c': cat ? CATEGORY_META[cat]?.color : undefined } as React.CSSProperties}>
            <div className="sp-title">
              {cat ? <CatIcon category={cat} size={34} /> : <span className="gp-ic"><SelIcon size={18} strokeWidth={2.1} aria-hidden /></span>}
              <span>{sel || `Gasto no ${unit}`}</span>
              {sel && <button className="sp-clear" onClick={() => { pick('', ''); if (narrow()) leftRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}>Ver tudo<X size={13} /></button>}
            </div>
            <div className="sp-total"><Money value={selTotal} /></div>
            <div className="sp-sub">
              {sel ? `${pct(total > 0 ? (selTotal / total) * 100 : 0)} do ${unit}` : `${cats.length} ${cats.length === 1 ? 'categoria' : 'categorias'}`}
              {` · ${selSpend.length} ${selSpend.length === 1 ? 'compra' : 'compras'} · `}
              {yearly ? `${brl(selTotal / Math.max(1, monthsWithData))} por mês` : `${brl(selTotal / Math.max(1, daysSoFar))} por dia`}
            </div>
          </div>

          <div className="sp-stats">
            <div>
              <small>Contra o {unit} anterior</small>
              <b className={selChange === null || Math.abs(selChange) < 0.5 ? '' : selChange > 0 ? 'neg' : 'pos'}>{selChange === null ? (selTotal > 0 && hasPrev ? 'Novo' : '—') : Math.abs(selChange) < 0.5 ? 'Igual' : `${selChange > 0 ? '+' : ''}${pct(selChange)}`}</b>
              <em>{!hasPrev ? `Sem dados de ${yearly ? prevPeriod : monthLabel(prevPeriod)}` : selBase <= 0 ? `Nada em ${yearly ? prevPeriod : monthLabel(prevPeriod)}` : isCurrent ? `${brl(selBase)} até ${yearly ? '' : 'o '}${sameDayLabel}` : `${yearly ? prevPeriod : monthLabel(prevPeriod)}: ${brl(selBase)}`}</em>
            </div>
            <div>
              <small>Maior compra</small>
              <b>{biggest ? brl(-biggest.amount) : '—'}</b>
              <em title={biggest?.description}>{biggest ? `${displayName(biggest.description)} · ${dateBr(biggest.date).slice(0, 5)}` : 'Sem compras'}</em>
            </div>
            {selBudget !== null ? (
              <div>
                <small>Orçamento</small>
                <b className={selTotal > selBudget ? 'warn' : ''}>{brl(Math.abs(selBudget - selTotal))}</b>
                <em>{selTotal > selBudget ? 'acima' : 'livre'} de {brl(selBudget)}</em>
              </div>
            ) : cat ? (
              <div>
                <small>Média por compra</small>
                <b>{brl(selTotal / Math.max(1, selSpend.length))}</b>
                <em>{selSpend.length} {selSpend.length === 1 ? 'compra' : 'compras'} no {unit}</em>
              </div>
            ) : (
              <div>
                <small>Onde mais foi</small>
                <b>{selCats[0]?.[0] ?? '—'}</b>
                <em>{selCats[0] ? `${brl(selCats[0][1])} · ${pct((selCats[0][1] / Math.max(1, selTotal)) * 100)} ${sel ? 'do grupo' : `do ${unit}`}` : 'Sem gastos'}</em>
              </div>
            )}
          </div>

          {merchants.length > 1 && (
            <div className="sp-who">
              <small>Onde mais gastou</small>
              <div className="sp-who-list">
                {merchants.slice(0, 4).map((m) => (
                  <button key={m.name} className="chip" aria-pressed={who === m.name} title={`${m.n} ${m.n === 1 ? 'compra' : 'compras'}`} onClick={() => { setWho(who === m.name ? '' : m.name); setLimit(80); }}>
                    <BrandLogo text={m.sample} category={m.category} size={20} />
                    <span className="nm">{m.name}</span>
                    <b>{brl(m.sum)}</b>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="tx-head">
            <h2 style={{ margin: 0 }}><Ic icon={CalendarDays} size="sm" />Movimentações <span className="tx-n">{txs.length}</span></h2>
            {who && <button className="chip on-filter" onClick={() => setWho('')}>{who}<X size={13} /></button>}
            <label className="search"><Search size={15} /><input placeholder="Nome ou valor" aria-label="Buscar" value={q} onChange={(e) => setQ(e.target.value)} /></label>
          </div>
          <div className="sp-list" ref={listRef}>
          {groups.length === 0 && <p className="muted">Nenhuma movimentação com esses filtros.</p>}
          {groups.map(([day, list]) => (
            <div key={day} className="tx-day">
              <div className="tx-date">
                <span>{weekday(day)}</span>
                <span>{brl(list.filter(isSpending).reduce((s, t) => s - t.amount, 0))}</span>
              </div>
              {list.map((t) => (
                <div key={t.id} className={`tx ${NON_SPENDING.has(t.category) ? 'dim' : ''}`}>
                  <BrandLogo text={t.description} category={t.category} size={38} />
                  <div className="tx-main">
                    <div className="tx-desc" title={t.description}>{displayName(t.description)}{displayName(t.description).toLowerCase() !== t.description.toLowerCase() && <small className="raw">{t.description}</small>}</div>
                    <div className="tx-sub">
                      <select
                        value={t.category}
                        aria-label="Categoria"
                        disabled={saving === t.id}
                        onChange={(e) => void setCategory(t.id, displayName(t.description), t.category, e.target.value as Category)}
                      >
                        {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
                      </select>
                      <span className="muted">·</span><AccountTag accounts={data.accounts} id={t.accountId} size={16} />
                    </div>
                  </div>
                  <div className={`tx-amt ${t.amount > 0 ? 'pos' : ''}`}>{t.amount > 0 ? '+' : ''}{brl(t.amount, 2)}</div>
                  {t.source !== 'pluggy' && !t.id.startsWith('fixed:') ? (
                    <button className="icon-btn sm" aria-label="Excluir" onClick={() => void removeWithUndo('transactions', t.id, displayName(t.description), reload)}><X size={14} /></button>
                  ) : <span style={{ width: 28 }} />}
                </div>
              ))}
            </div>
          ))}
          {txs.length > limit && (
            <button className="btn" onClick={() => setLimit(limit + 100)}>Mostrar mais ({txs.length - limit} restantes)</button>
          )}
          {txs.length > 0 && <p className="muted" style={{ marginBottom: 0 }}>{txFrom === txTo ? txTo : `${txFrom} a ${txTo}`} · {txs.length} {txs.length === 1 ? 'movimentação' : 'movimentações'}</p>}
          </div>
        </section>
      </div>

      {yearly ? (
      <div className="card">
        <h2><Ic icon={ArrowUpRight} tone="gold" size="sm" />Mês a mês em {year}{sel && ` · ${sel}`} <span className="muted" style={{ fontWeight: 500 }}>· toque num mês para abrir</span></h2>
        <div className="chart-head">
          <span className="big">{brl(byMonth.reduce((s, r) => s + (r.now ?? 0), 0))}</span>
          <span className="muted">no ano{sel ? ` em ${sel}` : ''}{hasPrev ? `, contra ${brl(byMonth.reduce((s, r) => s + r.before, 0))} em ${prevPeriod} inteiro` : ` · média de ${brl(byMonth.reduce((s, r) => s + (r.now ?? 0), 0) / Math.max(1, monthsWithData))} por mês`}</span>
        </div>
        <div style={{ height: 220 }}>
          <ResponsiveContainer>
            <BarChart data={byMonth} margin={{ top: 8, right: 12, bottom: 0, left: 0 }} barGap={2} barCategoryGap="22%"
              onClick={(e) => { const i = (e as { activeTooltipIndex?: number | string } | null)?.activeTooltipIndex; const r = i === undefined || i === null ? null : byMonth[Number(i)]; if (r && r.now !== null) { setMonth(r.month); setMode('mes'); } }}>
              <CartesianGrid vertical={false} stroke="var(--grid)" />
              <XAxis dataKey="label" {...axis} />
              <YAxis tickFormatter={compact} {...axis} width={62} tickCount={4} />
              <Tooltip
                cursor={{ fill: 'var(--grid)', opacity: 0.5 }}
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const r = payload[0].payload as (typeof byMonth)[number];
                  return (
                    <div className="chart-tip">
                      <div className="k"><CalendarDays size={13} />{monthName(r.month)}</div>
                      {r.now !== null && <div className="row"><i style={{ background: 'var(--series-1)' }} />{year} <b>{brl(r.now)}</b></div>}
                      {hasPrev && <div className="row"><i style={{ background: 'var(--neutral)' }} />{prevPeriod} <b>{brl(r.before)}</b></div>}
                    </div>
                  );
                }}
              />
              <Bar dataKey="before" fill="var(--neutral)" radius={[4, 4, 0, 0]} maxBarSize={14} animationDuration={700} />
              <Bar dataKey="now" fill={SUN_1} radius={[4, 4, 0, 0]} maxBarSize={14} animationDuration={900} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="legend">
          <span><i style={{ background: 'var(--series-1)' }} />{year}</span>
          {hasPrev && <span><i style={{ background: 'var(--neutral)' }} />{prevPeriod}</span>}
        </div>
      </div>
      ) : (
      <div className="card">
        <h2><Ic icon={ArrowUpRight} tone="gold" size="sm" />Ritmo do mês{sel && ` · ${sel}`}</h2>
        <div className="chart-head">
          <span className="big">{brl(pace[Math.min(daysSoFar, pace.length) - 1]?.now ?? 0)}</span>
          <span className="muted">até o dia {daysSoFar}, contra {brl(pace[Math.min(daysSoFar, pace.length) - 1]?.before ?? 0)} no mesmo dia do mês anterior</span>
        </div>
        <div style={{ height: 200 }}>
          <ResponsiveContainer>
            <AreaChart data={pace} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
              <defs>
                <linearGradient id="pace-fill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--series-1)" stopOpacity={0.18} />
                  <stop offset="100%" stopColor="var(--series-1)" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke="var(--grid)" />
              <XAxis dataKey="day" {...axis} ticks={[1, 5, 10, 15, 20, 25, 30]} />
              <YAxis tickFormatter={compact} {...axis} width={62} tickCount={4} />
              <Tooltip
                cursor={{ stroke: 'var(--text-secondary)', strokeWidth: 1 }}
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const r = payload[0].payload as (typeof pace)[number];
                  return (
                    <div className="chart-tip">
                      <div className="k"><CalendarDays size={13} />Até o dia {r.day}</div>
                      {r.now !== null && <div className="row"><i style={{ background: 'var(--series-1)' }} />{monthLabel(month)} <b>{brl(r.now)}</b></div>}
                      {r.before !== null && <div className="row"><i style={{ background: 'var(--neutral)' }} />{monthLabel(prevMonth(month))} <b>{brl(r.before)}</b></div>}
                    </div>
                  );
                }}
              />
              <Area type="monotone" dataKey="before" stroke="var(--neutral)" strokeWidth={2} strokeDasharray="4 4" fill="none" dot={false} connectNulls />
              <Area type="monotone" dataKey="now" stroke="var(--series-1)" strokeWidth={2} fill="url(#pace-fill)" dot={false} activeDot={{ r: 5, stroke: 'var(--surface-1)', strokeWidth: 2 }} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
        <div className="legend">
          <span><i style={{ background: 'var(--series-1)' }} />{monthLabel(month)}</span>
          <span><i style={{ background: 'var(--neutral)' }} />{monthLabel(prevMonth(month))}</span>
        </div>
      </div>
      )}
    </div>
  );
}
