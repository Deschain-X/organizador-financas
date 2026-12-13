import type { Dashboard } from '../../shared/types';
import { brl, monthLabel, pct } from '../api';
import { IncomeExpenseChart, NetWorthDailyChart, NetWorthMonthlyChart } from './Charts';
import { assetProjection } from '../../shared/history';
import { SuggestionList } from './Suggestions';
import { Money } from './Money';
import { CalendarClock, CalendarRange, Target, ChartColumn, ChartLine, Gem, Landmark, Lightbulb, ShoppingBag, Telescope, TrendingUp } from 'lucide-react';
import { Ic } from './Ic';
import { useMemo } from 'react';
import { detectSubscriptions } from '../../shared/subscriptions';
import { BrandLogo, displayName } from './BrandLogo';
import { Journey } from './Journey';
import { goalProgress } from '../../shared/goals';
import { useValuation, ValuationToggle } from './Valuation';

type GoTo = (tab: 'overview' | 'goals' | 'subs' | 'spending' | 'portfolio' | 'projection' | 'suggestions' | 'settings') => void;

export function Overview({ data, goTo }: { data: Dashboard; goTo: GoTo }) {
  const { netWorth: nw, spending } = data;
  const monthlyYield = assetProjection(data.investments, data.rates, 0).reduce((t, a) => t + a.monthlyYield, 0);
  const [curve, setValuation] = useValuation();
  const delta = data.model?.curveDelta ?? 0;
  const other = curve ? nw.netWorth - delta : nw.netWorth + delta;
  const todayIso = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
  const upcoming = useMemo(() => {
    const limit = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
    return detectSubscriptions(data.recentTransactions, todayIso, data.cancelledSubs ?? {})
      .filter((s) => !s.cancelled && s.nextCharge <= limit)
      .sort((a, b) => (a.nextCharge < b.nextCharge ? -1 : 1))
      .slice(0, 8);
  }, [data.recentTransactions, data.cancelledSubs, todayIso]);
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
      <div className="kpis">
        <div className="card tile hero">
          <div className="hero-head"><div className="label"><Ic icon={Gem} />Patrimônio líquido</div>{Math.abs(delta) > 10 && <ValuationToggle curve={curve} onChange={setValuation} light />}</div>
          <div className={`value ${nw.netWorth < 0 ? 'neg' : ''}`}><Money value={nw.netWorth} /></div>
          {Math.abs(delta) > 10 && <div className="sub">{curve ? `na curva; a mercado ${brl(other)}` : `a mercado; na curva ${brl(other)}`}</div>}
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

      {(data.goals ?? []).length > 0 && (
        <div className="card">
          <div className="card-head">
            <h2><Ic icon={Target} tone="gold" size="sm" />Suas metas</h2>
            <button className="btn link" onClick={() => goTo('goals')}>Ver metas</button>
          </div>
          <div className="goal-strip">
            {data.goals.map((g) => {
              const p = goalProgress(g, data, todayIso);
              return (
                <button key={g.id} className="goal-mini" onClick={() => goTo('goals')}>
                  <span className="gm-top"><b>{g.name}</b><em>{pct(Math.floor(p.pct * 10) / 10)}</em></span>
                  <span className="gm-track"><i style={{ width: `${Math.max(1.5, p.pct)}%` }} /></span>
                  <small>{p.done ? 'Meta batida' : `${g.kind === 'divida' ? 'ainda deve' : 'falta'} ${brl(p.remaining)}${p.eta ? ` · nesse ritmo, ${monthLabel(p.eta)}` : ''}`}</small>
                </button>
              );
            })}
          </div>
        </div>
      )}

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

      {upcoming.length > 0 && (
        <div className="card">
          <div className="card-head">
            <h2><Ic icon={CalendarClock} tone="gold" size="sm" />Próximas cobranças</h2>
            <button className="btn link" onClick={() => goTo('subs')}>Ver assinaturas</button>
          </div>
          <div className="upcoming">
            {upcoming.map((s) => {
              const d = Math.round((Date.parse(s.nextCharge) - Date.parse(todayIso)) / 86_400_000);
              return (
                <div key={s.key} className="up-item">
                  <BrandLogo text={s.name} category={s.category} size={40} />
                  <div>
                    <b>{displayName(s.name)}</b>
                    <small>{d < 0 ? 'atrasada' : d === 0 ? 'hoje' : d === 1 ? 'amanhã' : `em ${d} dias`} · {new Date(`${s.nextCharge}T12:00:00`).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' })}</small>
                  </div>
                  <span className="up-amt">{brl(s.amount, 2)}</span>
                </div>
              );
            })}
          </div>
          <p className="muted" style={{ margin: '12px 0 0' }}>{brl(upcoming.reduce((t, s) => t + s.amount, 0))} previstos nos próximos 30 dias, pelas assinaturas detectadas.</p>
        </div>
      )}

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
