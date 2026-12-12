import type { Dashboard } from '../../shared/types';
import { brl, monthLabel, pct } from '../api';
import { IncomeExpenseChart, NetWorthDailyChart, NetWorthMonthlyChart } from './Charts';
import { assetProjection } from '../../shared/history';
import { SuggestionList } from './Suggestions';
import { Money } from './Money';
import { CalendarRange, ChartColumn, ChartLine, Gem, Landmark, Lightbulb, ShoppingBag, Telescope, TrendingUp } from 'lucide-react';
import { Ic } from './Ic';
import { Journey } from './Journey';

type GoTo = (tab: 'overview' | 'spending' | 'portfolio' | 'projection' | 'suggestions' | 'settings') => void;

export function Overview({ data, goTo }: { data: Dashboard; goTo: GoTo }) {
  const { netWorth: nw, spending } = data;
  const monthlyYield = assetProjection(data.investments, data.rates, 0).reduce((t, a) => t + a.monthlyYield, 0);
  const empty = data.accounts.length === 0 && data.investments.length === 0 && data.recentTransactions.length === 0;

  return (
    <div className="stack">
      {empty && (
        <div className="notice">
          Ainda não há dados. Configure a conexão automática com seus bancos (MeuPluggy) no arquivo <code>.env</code>, ou cadastre contas,
          investimentos e o financiamento à mão em{' '}
          <button className="btn link" onClick={() => goTo('settings')}>Contas e ajustes</button>.
        </div>
      )}
      <div className="grid">
        <div className="card tile hero">
          <div className="label"><Ic icon={Gem} />Patrimônio líquido</div>
          <div className={`value ${nw.netWorth < 0 ? 'neg' : ''}`}><Money value={nw.netWorth} /></div>
          <div className="sub">Bens {brl(nw.assets)} menos dívidas {brl(nw.liabilities)}</div>
        </div>
        <div className="card tile">
          <div className="label"><Ic icon={TrendingUp} tone="gold" />Investido</div>
          <div className="value"><Money value={nw.invested} /></div>
          <div className="sub">{data.investments.length} aplicações</div>
        </div>
        <div className="card tile">
          <div className="label"><Ic icon={Landmark} tone="blue" />Em conta</div>
          <div className="value"><Money value={nw.cash} /></div>
          <div className="sub">{data.accounts.filter((a) => a.kind === 'conta' || a.kind === 'poupanca').length} contas
            {nw.property > 0 && ` · bens ${brl(nw.property)}`}</div>
        </div>
        <div className="card tile">
          <div className="label"><Ic icon={ShoppingBag} tone="gold" />Gastos do mês</div>
          <div className="value"><Money value={spending.expenses} /></div>
          <div className="sub">
            Renda {brl(spending.income)}
            {spending.savingsRate !== null && ` · poupou ${pct(spending.savingsRate * 100)}`}
          </div>
        </div>
      </div>

      {!empty && <Journey data={data} />}

      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))' }}>
        <div className="card">
          <h2><Ic icon={ChartLine} size="sm" />Evolução do patrimônio · 12 meses</h2>
          <NetWorthMonthlyChart rows={data.netWorthMonthly} />
        </div>
        <div className="card">
          <h2><Ic icon={CalendarRange} tone="gold" size="sm" />Este mês, dia a dia</h2>
          <NetWorthDailyChart rows={data.netWorthDaily ?? []} month={data.month} monthlyYield={monthlyYield} />
        </div>
        <div className="card">
          <h2><Ic icon={ChartColumn} tone="gold" size="sm" />Renda e gastos por mês</h2>
          <IncomeExpenseChart monthly={spending.monthly} />
        </div>
      </div>

      {data.netWorthMonthly.length > 0 && (
        <div className="card">
          <h2><Ic icon={CalendarRange} tone="blue" size="sm" />Patrimônio mês a mês</h2>
          <div style={{ overflowX: 'auto' }}>
            <table>
              <thead>
                <tr>
                  <th>Mês</th>
                  <th className="num hide-sm">Em conta</th>
                  <th className="num">Investido</th>
                  <th className="num hide-sm">Dívidas e faturas</th>
                  <th className="num">Patrimônio líquido</th>
                  <th className="num">Variação no mês</th>
                </tr>
              </thead>
              <tbody>
                {data.netWorthMonthly.map((r, idx, all) => {
                  const prev = all[idx - 1];
                  const diff = prev ? r.netWorth - prev.netWorth : null;
                  return (
                    <tr key={r.month}>
                      <td>{monthLabel(r.month)}{idx === all.length - 1 && <span className="muted"> (até hoje)</span>}
                        <div className="muted small">{r.source === 'registrado' ? 'saldo real' : 'estimado'}</div></td>
                      <td className="num hide-sm">{brl(r.cash)}</td>
                      <td className="num">{brl(r.invested)}</td>
                      <td className="num hide-sm">{brl(r.liabilities)}</td>
                      <td className="num"><b>{brl(r.netWorth)}</b></td>
                      <td className={`num ${diff === null ? '' : diff < 0 ? 'neg' : 'pos'}`}>
                        {diff === null ? '—' : `${diff > 0 ? '+' : ''}${brl(diff)}`}
                        {diff !== null && prev.netWorth > 0 && <div className="muted">{diff > 0 ? '+' : ''}{pct((diff / prev.netWorth) * 100)}</div>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              {(() => {
                const first = data.netWorthMonthly[0];
                const last = data.netWorthMonthly[data.netWorthMonthly.length - 1];
                const d = last.netWorth - first.netWorth;
                return (
                  <tfoot>
                    <tr>
                      <th colSpan={4}>No período ({monthLabel(first.month)} a {monthLabel(last.month)})</th>
                      <th className="num" />
                      <th className={`num ${d < 0 ? 'neg' : 'pos'}`}>{d > 0 ? '+' : ''}{brl(d)}{first.netWorth > 0 && <div className="muted">{d > 0 ? '+' : ''}{pct((d / first.netWorth) * 100)}</div>}</th>
                    </tr>
                  </tfoot>
                );
              })()}
            </table>
          </div>
          <p className="muted">
            "Saldo real" é o patrimônio que o app gravou de verdade no último dia do mês: ele grava a soma dos saldos todo dia, então daqui
            para frente todos os meses ficam exatos. Os meses anteriores à instalação são estimados: o app parte dos saldos de hoje e desfaz os
            lançamentos de cada mês (conta corrente exata); títulos ficam entre o valor aplicado e o atual; fundos e exterior sem histórico
            ficam com o valor de hoje.
          </p>
        </div>
      )}

      <div className="card teaser">
        <Ic icon={Telescope} tone="navy" size="lg" />
        <div>
          <b>Quanto o seu patrimônio pode virar?</b>
          <div className="muted">Brinque com aportes, rendimento e prazo e veja suas próximas conquistas.</div>
        </div>
        <button className="btn primary" onClick={() => goTo('projection')}>Ver projeções</button>
      </div>

      {data.suggestions.length > 0 && (
        <div className="card">
          <h2><Ic icon={Lightbulb} tone="gold" size="sm" />Principais sugestões</h2>
          <SuggestionList items={data.suggestions.slice(0, 3)} />
          {data.suggestions.length > 3 && (
            <button className="btn link" onClick={() => goTo('suggestions')}>
              Ver todas as {data.suggestions.length} sugestões
            </button>
          )}
        </div>
      )}
    </div>
  );
}
