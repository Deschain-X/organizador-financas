import { useMemo } from 'react';
import { Area, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { CalendarDays, ChartLine, Flame, Gauge, ListChecks, Scale, Trophy } from 'lucide-react';
import type { Dashboard } from '../../shared/types';
import { benchmark } from '../../shared/benchmark';
import { GlobalValuationToggle } from './Valuation';
import { brandOf } from '../../shared/brands';
import { brl, dateBr, monthLabel, pct } from '../api';
import { axis, compact } from './Charts';
import { BrandMark } from './BrandLogo';
import { CatIcon } from '../categories';
import { Ic } from './Ic';
import { Money } from './Money';
import { MonthlyReturns } from './MonthlyReturns';

const money = (v: number) => `${v >= 0 ? '+' : '−'}${brl(Math.abs(v))}`;
const signed = (v: number) => `${v >= 0 ? '+' : '−'}${pct(Math.abs(v))}`;

// Cores fixas de cada linha (a mesma em legenda, gráfico e dica).
const C = { portfolio: 'var(--series-1)', cdi: 'var(--series-2)', ipca: 'var(--text-secondary)', applied: 'var(--neutral)' };

/**
 * Carteira contra o CDI e o IPCA num gráfico só: o mesmo dinheiro, aplicado nas mesmas datas, em três caminhos.
 * Informação neutra: mostra a conta e o que ficou de fora dela.
 */
export function Performance({ data }: { data: Dashboard }) {
  const model = data.model!;
  const curve = model.mode === 'curva';
  const b = useMemo(() => benchmark(model, data.cdiIndex ?? [], data.ipcaIndex ?? []), [model, data.cdiIndex, data.ipcaIndex]);
  const receivedTotal = b.assets.reduce((s, a) => s + a.received, 0);
  const estimated = b.assets.filter((a) => a.basis !== 'real');
  const t = b.totals;
  const gain = t.portfolio - t.applied;
  const g = model.gains;
  const last = b.points[b.points.length - 1];
  const gains = useMemo(() => b.points.map((p) => ({ date: p.date, applied: p.applied, portfolio: p.portfolio - p.applied, cdi: p.cdi - p.applied, ipca: p.ipca - p.applied })), [b.points]);
  const ranked = useMemo(() => [...b.assets].sort((x, y) => (y.pctOfCdi ?? -1e9) - (x.pctOfCdi ?? -1e9)), [b.assets]);
  const maxPct = Math.max(130, ...ranked.map((a) => a.pctOfCdi ?? 0));
  const above = ranked.filter((a) => (a.pctOfCdi ?? 0) >= 100).length;

  if (b.assets.length === 0) {
    return (
      <div className="stack">
        <div className="notice">
          Ainda não dá para comparar a carteira com o CDI e o IPCA: nenhuma aplicação tem valor e data de compra dentro do histórico.
          {(data.cdiIndex ?? []).length === 0 && ' O histórico do CDI é baixado do Banco Central na próxima atualização.'}
        </div>
        {b.excluded.length > 0 && <Excluded b={b} />}
      </div>
    );
  }

  return (
    <div className="stack">
      <div className="card-head" style={{ justifyContent: 'flex-end' }}><GlobalValuationToggle /></div>
      <div className="kpis">
        <div className="card tile hero">
          <div className="label"><Ic icon={ChartLine} />Sua carteira ganhou desde a compra</div>
          <div className="value">{g.gain >= 0 ? '+' : '−'}<Money value={Math.abs(g.gain)} /></div>
          <div className="sub">{g.pct !== null && `${signed(g.pct)} sobre ${brl(g.cost)} aplicados · `}antes do IR · {curve ? 'na curva' : 'a mercado'}, com os juros já recebidos. É o mesmo número da tabela de aplicações.</div>
        </div>
        <div className="card tile">
          <div className="label"><Ic icon={Gauge} tone="gold" />Contra o CDI</div>
          <div className="value">{t.pctOfCdi === null ? '—' : `${pct(t.pctOfCdi)} do CDI`}</div>
          <div className="sub">no CDI seriam {brl(t.cdi)} ({t.portfolio >= t.cdi ? `${brl(t.portfolio - t.cdi)} a mais` : `${brl(t.cdi - t.portfolio)} a menos`})</div>
        </div>
        <div className="card tile">
          <div className="label"><Ic icon={Flame} tone="blue" />Acima da inflação</div>
          <div className="value">{t.realPct === null ? '—' : signed(t.realPct)}</div>
          <div className="sub">só corrigido pelo IPCA seriam {brl(t.ipca)}</div>
        </div>
        <div className="card tile">
          <div className="label"><Ic icon={Scale} tone="gold" />Parte da carteira comparada</div>
          <div className="value">{pct(b.coverage.pct)}</div>
          <div className="sub">{b.coverage.count} {b.coverage.count === 1 ? 'aplicação' : 'aplicações'} ({brl(b.coverage.value)}) entram na comparação</div>
        </div>
      </div>

      {(Math.abs(b.bridge.notCompared) >= 1 || Math.abs(b.bridge.partial) >= 1) && (
        <div className="card">
          <h2><Ic icon={Scale} tone="gold" size="sm" />Por que a comparação com o CDI usa outro valor</h2>
          <dl className="bridge">
            <div><dt>Ganho da carteira toda</dt><dd>{money(g.gain)}</dd></div>
            {Math.abs(b.bridge.notCompared) >= 1 && <div><dt>Sai: aplicações sem comparação possível <small>(os motivos estão no fim da tela)</small></dt><dd>{money(-b.bridge.notCompared)}</dd></div>}
            {Math.abs(b.bridge.partial) >= 1 && <div><dt>Entra: aplicações sem valor de compra <small>(medidas só nos últimos 12 meses ou desde que o app acompanha)</small></dt><dd>{money(b.bridge.partial)}</dd></div>}
            <div className="total"><dt>Ganho comparado com o CDI</dt><dd>{money(gain)}</dd></div>
          </dl>
          {(receivedTotal > 0.5 || estimated.length > 0) && <p className="muted" style={{ marginBottom: 0 }}>{receivedTotal > 0.5 && `Inclui ${brl(receivedTotal)} de juros e aluguéis recebidos. `}{estimated.length > 0 && `${estimated.length} com rendimento estimado (taxa contratada ou 12 meses do banco).`}</p>}
        </div>
      )}

      <MonthlyReturns rows={data.monthlyReturns ?? []} />

      <div className="card">
        <h2><Ic icon={ChartLine} size="sm" />Carteira, CDI e inflação: o mesmo dinheiro em três caminhos</h2>
        <p className="muted" style={{ marginTop: 0 }}>Cada aplicação entra na data e no valor em que foi comprada. O gráfico mostra o ganho acumulado sobre o que foi aplicado: quanto a sua carteira rendeu, quanto teria rendido a 100% do CDI e quanto a inflação comeu no mesmo período.</p>
        {last && (
          <div className="bench-legend">
            <span><i style={{ background: C.portfolio }} />Sua carteira <b>{money(last.portfolio - last.applied)}</b></span>
            <span><i style={{ background: C.cdi }} />100% do CDI <b>{money(last.cdi - last.applied)}</b></span>
            <span><i className="dash" style={{ color: C.ipca }} />Inflação (IPCA) <b>{money(last.ipca - last.applied)}</b></span>
          </div>
        )}
        <div style={{ height: 300 }}>
          <ResponsiveContainer>
            <ComposedChart data={gains} margin={{ top: 10, right: 14, bottom: 0, left: 0 }}>
              <defs>
                <linearGradient id="bench-fill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--series-1)" stopOpacity={0.16} />
                  <stop offset="100%" stopColor="var(--series-1)" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke="var(--grid)" />
              <XAxis dataKey="date" tickFormatter={(d: string) => monthLabel(d.slice(0, 7))} {...axis} minTickGap={28} />
              <YAxis tickFormatter={compact} {...axis} width={62} tickCount={5} />
              <Tooltip
                cursor={{ stroke: 'var(--text-secondary)', strokeWidth: 1 }}
                content={({ active, payload }) => {
                  if (!active || !payload?.[0]) return null;
                  const p = payload[0].payload as (typeof gains)[number];
                  return (
                    <div className="chart-tip">
                      <div className="k"><CalendarDays size={13} />{dateBr(p.date)}</div>
                      <div className="row"><i style={{ background: C.portfolio }} />Sua carteira <b>{money(p.portfolio)}</b></div>
                      <div className="row"><i style={{ background: C.cdi }} />100% do CDI <b>{money(p.cdi)}</b></div>
                      <div className="row"><i style={{ background: C.ipca }} />Inflação (IPCA) <b>{money(p.ipca)}</b></div>
                      <div className="row"><i style={{ background: C.applied }} />Aplicado até aqui <b>{brl(p.applied)}</b></div>
                    </div>
                  );
                }}
              />
              <Line type="monotone" dataKey="ipca" stroke={C.ipca} strokeWidth={2} strokeDasharray="6 4" dot={false} activeDot={{ r: 4, stroke: 'var(--surface-1)', strokeWidth: 2 }} animationDuration={900} />
              <Line type="monotone" dataKey="cdi" stroke={C.cdi} strokeWidth={2} dot={false} activeDot={{ r: 5, stroke: 'var(--surface-1)', strokeWidth: 2 }} animationDuration={900} />
              <Area type="monotone" dataKey="portfolio" stroke={C.portfolio} strokeWidth={2.5} fill="url(#bench-fill)" dot={false} activeDot={{ r: 6, stroke: 'var(--surface-1)', strokeWidth: 2 }} animationDuration={900} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
        <p className="muted" style={{ margin: '12px 0 0' }}>
          O ganho de hoje é o real (bruto, antes do IR, como o CDI). Entre a compra e hoje, o caminho de cada aplicação é estimado em ritmo constante. Ficar acima da linha da inflação é ganhar poder de compra.
          {data.ipcaOfficialThrough ? ` IPCA oficial até ${monthLabel(data.ipcaOfficialThrough)}; depois disso, pela projeção de ${pct(data.rates.ipca)} ao ano.` : ` IPCA pela projeção de ${pct(data.rates.ipca)} ao ano (o número oficial é baixado do Banco Central na próxima atualização).`}
        </p>
      </div>

      <div className="card">
        <div className="card-head">
          <h2><Ic icon={Trophy} tone="gold" size="sm" />Cada aplicação contra o CDI</h2>
          <span className="muted">{above} de {ranked.filter((a) => a.pctOfCdi !== null).length} no CDI ou acima (com 6+ meses)</span>
        </div>
        <div className="rows">
          {ranked.map((a) => {
            const brand = brandOf(a.name);
            const p = a.pctOfCdi;
            const tone = p === null ? 'var(--neutral)' : p >= 100 ? 'var(--purple-500)' : 'var(--orange-500)';
            return (
              <div key={a.id} className="row bench-row" style={{ '--c': tone } as React.CSSProperties}>
                {brand ? <BrandMark brand={brand} size={40} /> : <CatIcon category="Investimentos" size={40} />}
                <div className="row-main">
                  <b title={a.name}>{a.name}</b>
                  <small><span>{a.assetClass}</span><span>{a.basis === '12m' ? 'últimos 12 meses' : `desde ${dateBr(a.purchaseDate)}`}</span><span>{brl(a.applied)} {a.basis === '12m' ? 'há 1 ano' : a.basis === 'acompanhado' ? 'no início' : 'aplicados'}</span>{a.basis === 'taxa' && <span title="Paga juros e foi comprado antes do início do extrato: o rendimento desde a compra é estimado pela taxa contratada (a mercado, ajustado pelo preço de hoje).">estimado pela taxa</span>}{a.basis === '12m' && <span title="Sem valor de compra: usa a rentabilidade dos últimos 12 meses informada pelo banco.">rentabilidade do banco</span>}{a.basis === 'acompanhado' && <span title="Sem data de compra: mede desde o primeiro dia em que o app registrou o valor.">acompanhado pelo app</span>}{a.currency === 'USD' && <span>em dólar, com o câmbio</span>}{(() => { const q = model.byId.get(a.id); return q && q.curve > 0 && q.market < q.curve * 0.8 ? <span className="neg" title="O preço que a corretora informa está muito abaixo da curva. Pode ser só o valor de resgate antecipado (marcação a mercado): confira no app da corretora.">a mercado {pct((1 - q.market / q.curve) * 100)} abaixo da curva</span> : null; })()}</small>
                  <div className="bench-meter" role="img" aria-label={p === null ? 'Sem comparação' : `${pct(p)} do CDI`}>
                    <i style={{ width: `${Math.max(2, Math.min(100, ((p ?? 0) / maxPct) * 100))}%` }} />
                    <em style={{ left: `${(100 / maxPct) * 100}%` }}><span>100% do CDI</span></em>
                  </div>
                </div>
                <div className="row-col hide-sm">
                  <small>Rendeu</small>
                  <span>{signed(a.totalPct)}</span>
                  <span className="muted">CDI {signed(a.cdiPct)}</span>
                </div>
                <div className="row-col hide-sm">
                  <small>Acima da inflação</small>
                  <span className={a.realPct < 0 ? 'neg' : ''}>{signed(a.realPct)}</span>
                  <span className="muted">IPCA {signed(a.ipcaPct)}</span>
                </div>
                <div className="row-amt">
                  <b>{p === null ? '—' : `${pct(p)} do CDI`}</b>
                  {p === null && <small className="muted">menos de 6 meses</small>}
                  <small>{brl(a.value)} hoje</small>
                </div>
              </div>
            );
          })}
        </div>
        <p className="muted" style={{ margin: '14px 0 0' }}>Tudo antes do IR. LCI e LCA são isentas, então nelas um percentual do CDI abaixo de 100% pode valer mais, no bolso, que um CDB acima de 100%. Em compra recente, a oscilação do preço de mercado ainda conta mais que o rendimento.</p>
      </div>

      {b.excluded.length > 0 && <Excluded b={b} />}
    </div>
  );
}

function Excluded({ b }: { b: ReturnType<typeof benchmark> }) {
  return (
    <div className="card">
      <h2><Ic icon={ListChecks} tone="navy" size="sm" />O que ficou de fora da comparação</h2>
      <p className="muted" style={{ marginTop: 0 }}>Só fica de fora o que não tem como comparar; o motivo aparece aqui.</p>
      <div className="excl">
        {b.excluded.map((e) => (
          <div key={e.reason} className="excl-item">
            <b>{brl(e.value)}</b>
            <span>{e.count} {e.count === 1 ? 'aplicação' : 'aplicações'}</span>
            <small>{e.reason}</small>
          </div>
        ))}
      </div>
      <p className="muted" style={{ margin: '12px 0 0' }}>Aplicações já resgatadas não entram nesta comparação; elas entram na rentabilidade mês a mês.</p>
    </div>
  );
}
