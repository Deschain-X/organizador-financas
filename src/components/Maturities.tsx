import { useMemo } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { CalendarClock, CalendarDays, CircleAlert, CircleCheck, Hourglass, ShieldCheck, TrendingUp, Unlock } from 'lucide-react';
import type { Dashboard } from '../../shared/types';
import { FGC_GLOBAL_LIMIT, FGC_LIMIT, fgcCoverage, fgcSummary, maturedItems, maturityByYear, maturityCalendar, maturitySummary, type MaturityItem } from '../../shared/maturities';
import { brandOf } from '../../shared/brands';
import { brl, dateBr, pct } from '../api';
import { axis, compact } from './Charts';
import { BrandMark } from './BrandLogo';
import { Ic } from './Ic';
import { Money } from './Money';

const todayIso = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
const monthYear = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('pt-BR', { month: 'short', year: 'numeric' }).replace('. de ', '/').replace(' de ', '/');

/** "em 18 dias", "em 5 meses", "em 2 anos e 3 meses". */
function howLong(days: number): string {
  if (days <= 0) return 'hoje';
  if (days === 1) return 'amanhã';
  if (days < 60) return `em ${days} dias`;
  const months = Math.round(days / 30.44);
  if (months < 24) return `em ${months} meses`;
  const y = Math.floor(months / 12);
  const m = months % 12;
  return m ? `em ${y} anos e ${m} ${m === 1 ? 'mês' : 'meses'}` : `em ${y} anos`;
}

function IssuerMark({ name, issuer, size = 40 }: { name: string; issuer: string; size?: number }) {
  const brand = brandOf(name) ?? brandOf(issuer);
  if (brand) return <BrandMark brand={brand} size={size} />;
  return <span className="brand-logo mono" style={{ width: size, height: size, fontSize: size * 0.42, '--c': 'var(--row-c, var(--purple-500))' } as React.CSSProperties} aria-hidden>{issuer.replace(/^(banco|bco)\s+/i, '')[0]?.toUpperCase() ?? '?'}</span>;
}

/**
 * Vencimentos da carteira e cobertura do FGC por banco emissor.
 * Só mostra o que vence quando e quanto está dentro ou fora do limite; a decisão é de quem investe.
 */
export function Maturities({ data }: { data: Dashboard }) {
  const today = todayIso();
  const items = useMemo(() => maturityCalendar(data.investments, today, data.rates), [data.investments, data.rates, today]);
  const years = useMemo(() => maturityByYear(items), [items]);
  const sum = useMemo(() => maturitySummary(data.investments, items), [data.investments, items]);
  const fgc = useMemo(() => fgcCoverage(data.investments, today, data.rates), [data.investments, data.rates, today]);
  const fgcTotals = useMemo(() => fgcSummary(data.investments, fgc), [data.investments, fgc]);
  const byYear = useMemo(() => {
    const map = new Map<string, MaturityItem[]>();
    for (const it of items) map.set(it.dueDate.slice(0, 4), [...(map.get(it.dueDate.slice(0, 4)) ?? []), it]);
    return [...map.entries()];
  }, [items]);
  const matured = useMemo(() => maturedItems(data.investments, data.recentTransactions, today), [data.investments, data.recentTransactions, today]);
  const thisYear = today.slice(0, 4);
  const maxValue = Math.max(1, ...items.map((i) => i.value));

  if (data.investments.filter((i) => i.status !== 'withdrawn').length === 0) {
    return <div className="notice">Ainda não há aplicações. Quando a carteira aparecer, os vencimentos e a cobertura do FGC entram aqui.</div>;
  }

  return (
    <div className="stack">
      <div className="kpis">
        <div className="card tile hero">
          <div className="label"><Ic icon={CalendarClock} />Próximo vencimento</div>
          {sum.next ? (
            <>
              <div className="value">{dateBr(sum.next.dueDate)}</div>
              <div className="sub">{sum.next.name} · {brl(sum.next.value)} · {howLong(sum.next.days)}</div>
            </>
          ) : (
            <>
              <div className="value">Nenhum</div>
              <div className="sub">Nenhuma aplicação com data para vencer</div>
            </>
          )}
        </div>
        <div className="card tile">
          <div className="label"><Ic icon={CalendarDays} tone="gold" />Vence em 12 meses</div>
          <div className="value"><Money value={sum.in12m} /></div>
          <div className="sub">{sum.in12mCount} {sum.in12mCount === 1 ? 'aplicação' : 'aplicações'}{sum.in30Count > 0 && ` · ${brl(sum.in30)} em 30 dias`}</div>
        </div>
        <div className="card tile">
          <div className="label"><Ic icon={Hourglass} tone="blue" />Prazo médio</div>
          <div className="value">{sum.averageYears === null ? '—' : `${sum.averageYears.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} anos`}</div>
          <div className="sub">do que tem vencimento, pesado pelo valor</div>
        </div>
        <div className="card tile">
          <div className="label"><Ic icon={Unlock} tone="gold" />Sem data para vencer</div>
          <div className="value"><Money value={sum.undated} /></div>
          <div className="sub">fundos, ações e o que sai quando você pede</div>
        </div>
      </div>

      {matured.length > 0 && (
        <div className="card">
          <h2><Ic icon={CircleAlert} tone="gold" size="sm" />Venceu: conferir se o dinheiro caiu</h2>
          <div className="rows">
            {matured.map((it) => (
              <div key={it.id} className="row mat-row" style={{ '--c': 'var(--orange-500)' } as React.CSSProperties}>
                <IssuerMark name={it.name} issuer={it.issuer} />
                <div className="row-main">
                  <b title={it.name}>{it.name}</b>
                  <small><span>{it.arrived ? `Entrou um crédito de ${brl(it.arrived.amount)} em ${dateBr(it.arrived.date)}, valor parecido. Confira se é este.` : 'Nenhum crédito parecido apareceu na conta até agora.'}</span></small>
                </div>
                <div className="row-col"><small>Venceu</small><span>{dateBr(it.dueDate)}</span></div>
                <div className="row-amt"><b>{brl(it.value)}</b><small>valor que o banco ainda lista</small></div>
              </div>
            ))}
          </div>
          <p className="muted" style={{ margin: '14px 0 0' }}>Papel vencido não rende mais e não entra nas projeções. Ele some daqui quando o banco parar de listar.</p>
        </div>
      )}

      <div className="card">
        <h2><Ic icon={ShieldCheck} size="sm" />Cobertura do FGC por banco</h2>
        <p className="muted" style={{ marginTop: 0 }}>
          O FGC garante até {brl(FGC_LIMIT)} por CPF em cada banco (ou conglomerado), somando principal e juros de CDB, LCI, LCA, LC e RDB. A barra mostra quanto do limite cada banco já usa.
        </p>
        {fgc.length === 0 ? (
          <p className="muted">Nenhuma aplicação do tipo coberto pelo FGC na carteira.</p>
        ) : (
          <>
            <div className="fgc-sum">
              <div className="mini-stat"><span className="label"><Ic icon={ShieldCheck} size="sm" />Dentro do limite</span><b>{brl(fgcTotals.covered)}</b><span className="muted">{pct(fgcTotals.globalPct)} do teto de {brl(FGC_GLOBAL_LIMIT)} a cada 4 anos</span></div>
              <div className="mini-stat"><span className="label"><Ic icon={CircleAlert} tone="gold" size="sm" />Acima do limite</span><b>{brl(fgcTotals.excess)}</b><span className="muted">{fgcTotals.overIssuers ? `em ${fgcTotals.overIssuers} ${fgcTotals.overIssuers === 1 ? 'banco' : 'bancos'}` : 'nenhum banco passa hoje'}{fgcTotals.willPassIssuers > 0 && ` · ${fgcTotals.willPassIssuers} ${fgcTotals.willPassIssuers === 1 ? 'passa' : 'passam'} com os juros`}</span></div>
              <div className="mini-stat"><span className="label"><Ic icon={TrendingUp} tone="navy" size="sm" />Sem FGC por natureza</span><b>{brl(fgcTotals.outside)}</b><span className="muted">Tesouro, fundos, CRI, CRA, debêntures e exterior</span></div>
            </div>
            <div className="rows">
              {fgc.map((r) => {
                const state = r.excess > 0 ? 'over' : r.peakExcess > 0 ? 'near' : 'ok';
                const scale = Math.max(FGC_LIMIT * 1.15, r.total, r.peak) * 1.02;
                return (
                  <div key={r.id} className={`row fgc-row ${state}`} style={(state === 'over' ? { '--c': 'var(--critical)' } : state === 'near' ? { '--c': 'var(--orange-500)' } : undefined) as React.CSSProperties | undefined}>
                    <IssuerMark name={r.papers[0]?.name ?? r.issuer} issuer={r.issuer} size={44} />
                    <div className="row-main">
                      <b>{r.issuer}</b>
                      <small><span>{r.count} {r.count === 1 ? 'papel' : 'papéis'}</span>{r.lastDue && <span>último vencimento em {monthYear(r.lastDue)}</span>}</small>
                      <div className="fgc-meter" role="img" aria-label={`${pct(r.usedPct)} do limite do FGC`}>
                        <i className="fill" style={{ width: `${(Math.min(r.total, FGC_LIMIT) / scale) * 100}%` }} />
                        {r.excess > 0 && <i className="over" style={{ left: `${(FGC_LIMIT / scale) * 100}%`, width: `${(r.excess / scale) * 100}%` }} />}
                        {r.peak > r.total + 1 && <i className="peak" style={{ left: `${(r.total / scale) * 100}%`, width: `${((r.peak - r.total) / scale) * 100}%` }} />}
                        <em style={{ left: `${(FGC_LIMIT / scale) * 100}%` }}><span>limite</span></em>
                      </div>
                      <small className="fgc-papers">{r.papers.slice(0, 4).map((p) => `${p.name} (${brl(p.gross)})`).join(' · ')}{r.papers.length > 4 && ` · mais ${r.papers.length - 4}`}</small>
                    </div>
                    <div className="row-col">
                      <small>Situação</small>
                      {state === 'over' && <span className="fgc-state over"><CircleAlert size={14} />{brl(r.excess)} acima do limite</span>}
                      {state === 'near' && <span className="fgc-state near"><CircleAlert size={14} />Passa do limite com os juros</span>}
                      {state === 'ok' && <span className="fgc-state ok"><CircleCheck size={14} />Dentro do limite</span>}
                      {r.peakDate && r.peak > r.total * 1.01 && <span className="muted">chega a {brl(r.peak)} em {monthYear(r.peakDate)}</span>}
                    </div>
                    <div className="row-amt">
                      <b>{brl(r.total)}</b>
                      <small>{pct(r.usedPct)} do limite</small>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
        <p className="muted" style={{ margin: '14px 0 0' }}>
          Conta o valor bruto de hoje (principal mais juros), que é o que o FGC olha. A projeção usa a taxa contratada de cada papel até o vencimento. O saldo em conta corrente e o que você tem no mesmo banco fora desta carteira não entram na soma. Tesouro Direto é garantido pelo Tesouro Nacional; fundos, CRI, CRA e debêntures não têm FGC.
        </p>
      </div>

      {years.length > 0 && (
        <div className="card">
          <h2><Ic icon={CalendarDays} size="sm" />Quanto vence em cada ano</h2>
          <p className="muted" style={{ marginTop: 0 }}>Valor de hoje das aplicações que vencem em cada ano. É o dinheiro que volta para a conta e precisa de um novo destino.</p>
          <div style={{ height: 240 }}>
            <ResponsiveContainer>
              <BarChart data={years} margin={{ top: 26, right: 12, bottom: 0, left: 0 }} barCategoryGap="28%">
                <defs>
                  <linearGradient id="mat-bar" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--sun-1c)" />
                    <stop offset="45%" stopColor="var(--sun-1b)" />
                    <stop offset="100%" stopColor="var(--sun-1a)" />
                  </linearGradient>
                  <linearGradient id="mat-bar-now" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--yellow-500)" />
                    <stop offset="100%" stopColor="var(--orange-500)" />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke="var(--grid)" />
                <XAxis dataKey="year" {...axis} />
                <YAxis tickFormatter={compact} {...axis} width={62} tickCount={4} />
                <Tooltip
                  cursor={{ fill: 'var(--grid)', opacity: 0.5 }}
                  content={({ active, payload }) => {
                    if (!active || !payload?.[0]) return null;
                    const r = payload[0].payload as (typeof years)[number];
                    return (
                      <div className="chart-tip">
                        <div className="k"><CalendarDays size={13} />{r.year}</div>
                        <div className="row"><i style={{ background: 'var(--series-1)' }} />Vence <b>{brl(r.total)}</b></div>
                        <div className="row">{r.count} {r.count === 1 ? 'aplicação' : 'aplicações'}</div>
                      </div>
                    );
                  }}
                />
                <Bar dataKey="total" radius={[4, 4, 0, 0]} maxBarSize={72} animationDuration={900}>
                  {years.map((y) => <Cell key={y.year} fill={y.year === thisYear ? 'url(#mat-bar-now)' : 'url(#mat-bar)'} />)}
                  <LabelList dataKey="total" position="top" formatter={(v: unknown) => `R$ ${compact(Number(v))}`} fill="var(--text-primary)" fontSize={12} fontWeight={600} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {byYear.length > 0 && (
        <div className="card">
          <h2><Ic icon={CalendarClock} tone="gold" size="sm" />Calendário de vencimentos</h2>
          {byYear.map(([year, list]) => (
            <div key={year} className="mat-year">
              <div className="mat-year-h">
                <b>{year}</b>
                <span>{list.length} {list.length === 1 ? 'aplicação' : 'aplicações'} · {brl(list.reduce((s, i) => s + i.value, 0))}</span>
              </div>
              <div className="rows">
                {list.map((it) => (
                  <div key={it.id} className="row mat-row" style={(it.days <= 90 ? { '--c': 'var(--orange-500)' } : undefined) as React.CSSProperties | undefined}>
                    <IssuerMark name={it.name} issuer={it.issuer} />
                    <div className="row-main">
                      <b title={it.name}>{it.name}</b>
                      <small><span>{it.issuer}</span><span>{it.assetClass}</span></small>
                      <span className="row-meter"><i style={{ width: `${Math.max(3, (it.value / maxValue) * 100)}%` }} /></span>
                    </div>
                    <div className="row-col">
                      <small>Vence</small>
                      <span>{dateBr(it.dueDate)}</span>
                      <span className={`delta ${it.days <= 90 ? 'warn' : ''}`}>{howLong(it.days)}</span>
                    </div>
                    <div className="row-col hide-sm">
                      <small>Garantia</small>
                      {it.fgc ? <span className="fgc-tag yes"><ShieldCheck size={13} />FGC</span> : <span className="fgc-tag">Sem FGC</span>}
                    </div>
                    <div className="row-amt">
                      <b>{brl(it.value)}</b>
                      <small>{it.atMaturity !== null ? `≈ ${brl(it.atMaturity)} no vencimento` : 'valor de hoje'}</small>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
          <p className="muted" style={{ margin: '14px 0 0' }}>O valor no vencimento é uma estimativa líquida de IR, pela taxa contratada, com CDI de {pct(data.rates.cdi)} e IPCA de {pct(data.rates.ipca)} ao ano. Papéis que pagam juros pelo caminho devolvem parte disso antes.</p>
        </div>
      )}

    </div>
  );
}
