import { useMemo, useState } from 'react';
import { brandOf } from '../../shared/brands';
import { BrandMark } from './BrandLogo';
import { Bar, BarChart, CartesianGrid, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Building2, CalendarDays, Car, Home, ChartColumn, ChartLine, Gem, Layers, TrendingDown, TrendingUp } from 'lucide-react';
import type { Dashboard } from '../../shared/types';
import { INCOME } from '../../shared/types';
import { isSpending, monthOf, netWorthByBank } from '../../shared/analysis';
import { INVESTMENT_INCOME, normalize } from '../../shared/categorize';
import { useValuation, ValuationToggle } from './Valuation';
import { brl, monthLabel, pct } from '../api';
import { NetWorthMonthlyChart, axis, compact } from './Charts';
import { Ic } from './Ic';
import { Money } from './Money';

/** Aba Patrimônio: evolução mês a mês, variação de cada mês e de onde ela veio (sobra do trabalho x rendimento). */
export function NetWorthTab({ data }: { data: Dashboard }) {
  const rows = useMemo(() => {
    const tx = data.recentTransactions;
    return data.netWorthMonthly.map((r, i, all) => {
      const prev = all[i - 1];
      const inM = tx.filter((t) => monthOf(t.date) === r.month);
      const work = inM.filter((t) => INCOME.has(t.category) && !INVESTMENT_INCOME.test(normalize(t.description))).reduce((s, t) => s + t.amount, 0);
      const spend = inM.filter(isSpending).reduce((s, t) => s - t.amount, 0);
      const change = prev ? r.netWorth - prev.netWorth : null;
      const surplus = work - spend;
      return { ...r, label: monthLabel(r.month), change, work, spend, surplus, other: change === null ? null : change - surplus };
    });
  }, [data.netWorthMonthly, data.recentTransactions]);

  const [curve, setValuation] = useValuation();
  const delta = data.model?.curveDelta ?? 0;
  const banks = useMemo(() => {
    // data.investments já vem na forma escolhida (a mercado ou na curva).
    return netWorthByBank(data.accounts, data.investments, data.liabilities);
  }, [data.accounts, data.investments, data.liabilities]);
  const bankTotal = banks.reduce((s, b) => s + b.net, 0);

  if (rows.length < 2) return <div className="notice">O histórico do patrimônio aparece aqui depois da primeira sincronização com os bancos.</div>;

  const first = rows[0];
  const last = rows[rows.length - 1];
  const changes = rows.filter((r) => r.change !== null) as (typeof rows[number] & { change: number; other: number })[];
  const total = last.netWorth - first.netWorth;
  const surplusSum = changes.reduce((s, r) => s + r.surplus, 0);
  const otherSum = total - surplusSum;
  const best = [...changes].sort((a, b) => b.change - a.change)[0];
  const worst = [...changes].sort((a, b) => a.change - b.change)[0];
  const real = rows.filter((r) => r.source === 'registrado').length;

  return (
    <div className="stack">
      <div className="kpis">
        <div className="card tile hero">
          <div className="hero-head"><div className="label"><Ic icon={Gem} />Patrimônio hoje</div><ValuationToggle curve={curve} onChange={setValuation} light /></div>
          <div className="value"><Money value={last.netWorth} /></div>
          <div className="sub">{curve ? `na curva; a mercado ${brl(last.netWorth - delta)}` : `a mercado; na curva ${brl(last.netWorth + delta)}`}</div>
          <div className="sub">Em conta {brl(last.cash)} · investido {brl(last.invested)}{last.property > 0 ? ` · bens ${brl(last.property)}` : ''}{last.liabilities > 0 ? ` · dívidas ${brl(last.liabilities)}` : ''}</div>
        </div>
        <div className="card tile">
          <div className="label"><Ic icon={TrendingUp} tone="gold" />Cresceu em 12 meses</div>
          <div className={`value ${total < 0 ? 'neg' : ''}`}>{total >= 0 ? '+' : '−'}<Money value={Math.abs(total)} /></div>
          <div className="sub">{first.netWorth > 0 ? `${total >= 0 ? '+' : ''}${pct((total / first.netWorth) * 100)} desde ${monthLabel(first.month)}` : ''}</div>
        </div>
        <div className="card tile">
          <div className="label"><Ic icon={Layers} tone="blue" />De onde veio</div>
          <div className="value"><Money value={surplusSum} /></div>
          <div className="sub">sobra do trabalho (salário + atendimentos − gastos) · {brl(otherSum)} de rendimentos e ajustes da estimativa</div>
        </div>
        <div className="card tile">
          <div className="label"><Ic icon={best.change >= 0 ? TrendingUp : TrendingDown} tone="gold" />Melhor e pior mês</div>
          <div className="value" style={{ fontSize: 22 }}>{best.label} +{compact(best.change)}</div>
          <div className="sub">Pior: {worst.label} {worst.change >= 0 ? '+' : '−'}{compact(Math.abs(worst.change))}</div>
        </div>
      </div>

      <div className="card">
        <div className="card-head">
          <h2><Ic icon={Building2} tone="blue" size="sm" />Onde está o patrimônio</h2>
          <ValuationToggle curve={curve} onChange={setValuation} />
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table className="bank-table">
            <thead>
              <tr>
                <th>Banco ou corretora</th>
                <th className="num hide-sm">Em conta</th>
                <th className="num">Investido</th>
                <th className="num hide-sm">Bens</th>
                <th className="num hide-sm">Fatura e dívidas</th>
                <th className="num">Total</th>
                <th className="num hide-sm">Fatia</th>
              </tr>
            </thead>
            <tbody>
              {banks.map((b) => (
                <tr key={b.bank}>
                  <td>
                    <span className="acct-tag big">
                      {b.kind === 'bem'
                        ? <span className="asset-mark" aria-hidden>{/imóvel|imovel|apart|casa/i.test(`${b.detail} ${b.bank}`) ? <Home size={16} strokeWidth={1.8} /> : <Car size={16} strokeWidth={1.8} />}</span>
                        : brandOf(b.bank) && <BrandMark brand={brandOf(b.bank)!} size={28} />}
                      <span className="bank-name">
                        <b>{b.bank === 'XP' ? 'XP Investimentos' : b.bank}</b>
                        {b.kind === 'bem' ? <small>{b.detail === 'Veículo' ? 'Veículo · Tabela FIPE' : 'Imóvel · estimativa FipeZAP'}</small> : b.bank === 'XP Global' ? <small>Exterior · em US$</small> : null}
                      </span>
                    </span>
                  </td>
                  <td className="num hide-sm">{b.cash ? brl(b.cash) : '—'}</td>
                  <td className="num">
                    {b.invested ? brl(b.invested) : '—'}
                    {!curve && b.grossInvested - b.invested > 1 && <div className="muted small">bruto {brl(b.grossInvested)}</div>}
                  </td>
                  <td className="num hide-sm">{b.property ? brl(b.property) : '—'}</td>
                  <td className="num hide-sm">{b.cards + b.loans ? `−${brl(b.cards + b.loans)}` : '—'}</td>
                  <td className={`num ${b.net < 0 ? 'neg' : ''}`}><b>{brl(b.net)}</b></td>
                  <td className="num hide-sm">
                    {b.net > 0 && bankTotal > 0 ? (
                      <span className="share">
                        <span className="share-bar" aria-hidden><i style={{ width: `${Math.max(3, (b.net / bankTotal) * 100)}%` }} /></span>
                        <span className="share-pct">{pct((b.net / bankTotal) * 100)}</span>
                      </span>
                    ) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th>Total</th>
                <th className="num hide-sm">{brl(banks.reduce((s, b) => s + b.cash, 0))}</th>
                <th className="num">{brl(banks.reduce((s, b) => s + b.invested, 0))}</th>
                <th className="num hide-sm">{brl(banks.reduce((s, b) => s + b.property, 0))}</th>
                <th className="num hide-sm">−{brl(banks.reduce((s, b) => s + b.cards + b.loans, 0))}</th>
                <th className="num">{brl(bankTotal)}</th>
                <th className="hide-sm" />
              </tr>
            </tfoot>
          </table>
        </div>
        <p className="muted">
          {curve
            ? 'Na curva: renda fixa pela taxa contratada desde a compra, bruta de IR, como o "saldo na taxa de compra" da XP. É o que o título rende se levado até o vencimento. Títulos com IPCA ou CDI usam a projeção atual desses índices, então o valor é aproximado. '
            : 'A mercado: quanto as aplicações valem se vendidas hoje, líquidas do IR estimado ("bruto" é antes do IR). '}
          Cada aplicação entra no banco ou corretora onde está guardada, não no emissor do título; a fatura aberta do cartão e o financiamento descontam do banco de origem.</p>
      </div>

      <div className="card">
        <h2><Ic icon={ChartLine} size="sm" />Progressão do patrimônio</h2>
        <NetWorthMonthlyChart rows={data.netWorthMonthly} />
      </div>

      <div className="card">
        <h2><Ic icon={ChartColumn} tone="gold" size="sm" />Quanto subiu ou desceu a cada mês</h2>
        <div style={{ height: 240 }}>
          <ResponsiveContainer>
            <BarChart data={changes} margin={{ top: 8, right: 12, bottom: 0, left: 0 }} barCategoryGap="22%">
              <CartesianGrid vertical={false} stroke="var(--grid)" />
              <XAxis dataKey="label" {...axis} />
              <YAxis tickFormatter={compact} {...axis} width={62} tickCount={5} />
              <ReferenceLine y={0} stroke="var(--text-secondary)" />
              <Tooltip
                cursor={{ fill: 'var(--grid)', opacity: 0.5 }}
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const r = payload[0].payload as (typeof changes)[number];
                  return (
                    <div className="chart-tip">
                      <div className="k"><CalendarDays size={13} />{r.label} · {r.source === 'registrado' ? 'saldo real' : 'estimado'}</div>
                      <div className="row"><i style={{ background: r.change >= 0 ? 'var(--series-1)' : 'var(--series-2)' }} />Variação <b>{r.change >= 0 ? '+' : ''}{brl(r.change)}</b></div>
                      <div className="row"><i style={{ background: 'var(--neutral)' }} />Sobra do trabalho <b>{brl(r.surplus)}</b></div>
                      <div className="row"><i style={{ background: 'var(--neutral)' }} />Rendimentos e ajustes <b>{brl(r.other)}</b></div>
                    </div>
                  );
                }}
              />
              <Bar dataKey="change" radius={[4, 4, 4, 4]} maxBarSize={26}>
                {changes.map((r) => (
                  <Cell key={r.month} fill={r.change >= 0 ? 'var(--series-1)' : 'var(--series-2)'} fillOpacity={r.source === 'registrado' ? 1 : 0.75} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="legend">
          <span><i style={{ background: 'var(--series-1)' }} />Subiu</span>
          <span><i style={{ background: 'var(--series-2)' }} />Desceu</span>
        </div>
      </div>

      <div className="card">
        <h2><Ic icon={CalendarDays} tone="blue" size="sm" />Mês a mês</h2>
        <div style={{ overflowX: 'auto' }}>
          <table className="month-table">
            <thead>
              <tr>
                <th>Mês</th>
                <th className="num hide-sm">Em conta</th>
                <th className="num">Investido</th>
                <th className="num hide-sm">Bens</th>
                <th className="num hide-sm">Dívidas</th>
                <th className="num">Patrimônio</th>
                <th className="num">Variação</th>
                <th className="num hide-sm" title="Ganhos do trabalho menos gastos">Sobra</th>
                <th className="num hide-sm" title="Juros, valorização, câmbio e erros da estimativa">Rendimentos</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.month}>
                  <td>{r.label}<span className={`src-tag${r.source === 'registrado' || i === rows.length - 1 ? ' real' : ''}`}>{i === rows.length - 1 ? 'hoje' : r.source === 'registrado' ? 'real' : 'estimado'}</span></td>
                  <td className="num hide-sm">{brl(r.cash)}</td>
                  <td className="num">{brl(r.invested)}</td>
                  <td className="num hide-sm">{r.property ? brl(r.property) : '—'}</td>
                  <td className="num hide-sm">{r.liabilities ? `−${brl(r.liabilities)}` : '—'}</td>
                  <td className="num"><b>{brl(r.netWorth)}</b></td>
                  <td className={`num ${r.change === null ? '' : r.change < 0 ? 'neg' : 'pos'}`}>{r.change === null ? '—' : `${r.change > 0 ? '+' : ''}${brl(r.change)}`}</td>
                  <td className="num hide-sm">{r.change === null ? '—' : brl(r.surplus)}</td>
                  <td className="num hide-sm">{r.other === null ? '—' : brl(r.other)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th>Total do período</th>
                <th className="hide-sm" /><th /><th className="hide-sm" /><th className="hide-sm" />
                <th className="num">{brl(last.netWorth)}</th>
                <th className={`num ${total < 0 ? 'neg' : 'pos'}`}>{total > 0 ? '+' : ''}{brl(total)}</th>
                <th className="num hide-sm">{brl(surplusSum)}</th>
                <th className="num hide-sm">{brl(otherSum)}</th>
              </tr>
            </tfoot>
          </table>
        </div>
        <p className="muted">
          {real} de {rows.length} meses com saldo real gravado; o app grava a soma dos saldos todo dia, então daqui para frente cada fim de mês entra como saldo real.
          Os meses anteriores são estimados a partir dos saldos de hoje; imóvel, carro e financiamento entram pelo valor de hoje em todos os meses. "Rendimentos e ajustes" é a variação que não veio da sobra do trabalho: juros, valorização, câmbio e também erros da estimativa nos meses estimados (por isso alguns meses podem sair negativos sem ter havido perda). O rendimento real da carteira está em Custo e ganhos.
        </p>
      </div>
    </div>
  );
}
