import type { Dashboard } from '../../shared/types';
import { brl, monthLabel, pct } from '../api';
import { IncomeExpenseChart, NetWorthDailyChart, NetWorthMonthlyChart } from './Charts';
import { assetProjection } from '../../shared/history';
import { SuggestionList } from './Suggestions';
import { Money } from './Money';
import { CalendarRange, ChartColumn, ChartLine, Gem, Landmark, Lightbulb, ShoppingBag, Telescope, TrendingUp } from 'lucide-react';
import { Ic } from './Ic';
import { Journey } from './Journey';
import { curveDelta, useValuation, ValuationToggle } from './Valuation';

type GoTo = (tab: 'overview' | 'spending' | 'portfolio' | 'projection' | 'suggestions' | 'settings') => void;

export function Overview({ data, goTo }: { data: Dashboard; goTo: GoTo }) {
  const { netWorth: nw, spending } = data;
  const monthlyYield = assetProjection(data.investments, data.rates, 0).reduce((t, a) => t + a.monthlyYield, 0);
  const [curve, setValuation] = useValuation();
  const delta = curveDelta(data);
  const adj = curve ? delta : 0;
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
          <div className="hero-head"><div className="label"><Ic icon={Gem} />Patrimônio líquido</div>{Math.abs(delta) > 10 && <ValuationToggle curve={curve} onChange={setValuation} light />}</div>
          <div className={`value ${nw.netWorth + adj < 0 ? 'neg' : ''}`}><Money value={nw.netWorth + adj} /></div>
          {Math.abs(delta) > 10 && <div className="sub">{curve ? `na curva; a mercado ${brl(nw.netWorth)}` : `a mercado; na curva ${brl(nw.netWorth + delta)}`}</div>}
          <div className="sub">Bens {brl(nw.assets + adj)} menos dívidas {brl(nw.liabilities)}</div>
        </div>
        <div className="card tile">
          <div className="label"><Ic icon={TrendingUp} tone="gold" />Investido</div>
          <div className="value"><Money value={nw.invested + adj} /></div>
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
