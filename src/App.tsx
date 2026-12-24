import { useCallback, useEffect, useMemo, useState } from 'react';
import { useValuation, valuedView } from './components/Valuation';
import type { Dashboard } from '../shared/types';
import { api } from './api';
import { Overview } from './components/Overview';
import { Spending } from './components/Spending';
import { Portfolio } from './components/Portfolio';
import { Cards } from './components/Cards';
import { Suggestions } from './components/Suggestions';
import { Settings } from './components/Settings';
import { Projection } from './components/Projection';
import { MonthlyCost } from './components/MonthlyCost';
import { Subscriptions } from './components/Subscriptions';
import { NetWorthTab } from './components/NetWorthTab';
import { Maturities } from './components/Maturities';
import { Radar } from './components/Radar';
import { Performance } from './components/Performance';
import { Goals } from './components/Goals';
import { CalendarClock, ChartLine, ChartPie, CreditCard, Gem, Target, House, Lightbulb, Menu, Radar as RadarIcon, Receipt, RefreshCw, Repeat, Settings2, ShoppingCart, Telescope, TriangleAlert } from 'lucide-react';
import { Logo } from './components/Logo';
import { SunDefs } from './components/Charts';

const TABS = [
  ['overview', 'Visão geral', House],
  ['networth', 'Patrimônio', Gem],
  ['goals', 'Metas', Target],
  ['spending', 'Gastos', ShoppingCart],
  ['cost', 'Custo e ganhos', Receipt],
  ['subs', 'Assinaturas', Repeat],
  ['cards', 'Cartões', CreditCard],
  ['portfolio', 'Carteira', ChartPie],
  ['performance', 'Desempenho', ChartLine],
  ['maturities', 'Vencimentos', CalendarClock],
  ['projection', 'Projeções', Telescope],
  ['radar', 'Radar de produtos', RadarIcon],
  ['suggestions', 'Sugestões', Lightbulb],
  ['settings', 'Ajustes', Settings2],
] as const;
type Tab = (typeof TABS)[number][0];

/** Grupos do menu lateral (abas sem grupo ficam no fim). */
const GROUP_OF: Partial<Record<Tab, string>> = {
  overview: 'Resumo', networth: 'Resumo', goals: 'Resumo',
  spending: 'Dia a dia', cards: 'Dia a dia', subs: 'Dia a dia', cost: 'Dia a dia',
  portfolio: 'Investimentos', performance: 'Investimentos', maturities: 'Investimentos', projection: 'Investimentos', radar: 'Investimentos',
};
const GROUPS = [{ label: 'Resumo' }, { label: 'Dia a dia' }, { label: 'Investimentos' }, { label: '' }];
const DESCRIPTIONS: Partial<Record<Tab, string>> = {
  overview: 'Tudo o que importa, num relance.',
  networth: 'O que você tem, o que deve e como isso evolui.',
  spending: 'Para onde o dinheiro foi, por categoria e por dia.',
  cost: 'Quanto custa o seu mês e quanto entra.',
  subs: 'Cobranças que se repetem todo mês.',
  cards: 'Faturas, limites e compras de cada cartão.',
  portfolio: 'Seus investimentos, classe por classe.',
  performance: 'Sua carteira contra o CDI e a inflação.',
  maturities: 'O que vence quando e quanto o FGC cobre em cada banco.',
  goals: 'Aonde você quer chegar e quanto já andou.',
  projection: 'Para onde o seu patrimônio pode ir.',
  radar: 'Renda fixa disponível hoje, da maior para a menor rentabilidade líquida.',
  suggestions: 'O que dá para melhorar agora.',
  settings: 'Bancos, contas, metas e orçamento.',
};
/** Abas fixas na barra de baixo do celular; o resto fica em "Mais". */
const MOBILE_MAIN: readonly Tab[] = ['overview', 'spending', 'cards', 'portfolio'];
const SHORT: Partial<Record<Tab, string>> = { overview: 'Início' };

const greeting = () => {
  const now = new Date();
  const h = now.getHours();
  const hello = h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
  return `${hello} · ${now.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}`;
};

const ago = (iso: string | null) => {
  if (!iso) return 'nunca';
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return 'agora';
  if (min < 60) return `há ${min} min`;
  if (min < 1440) return `há ${Math.round(min / 60)} h`;
  return new Date(iso).toLocaleDateString('pt-BR');
};

export function App() {
  const [tab, setTab] = useState<Tab>('overview');
  const [data, setData] = useState<Dashboard | null>(null);
  const [curve] = useValuation();
  const view = useMemo(() => (data ? valuedView(data, curve) : null), [data, curve]);
  const [error, setError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);

  const reload = useCallback(async () => {
    try {
      setData(await api.dashboard());
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    void reload();
    // A tela se atualiza sozinha a cada minuto (o servidor busca bancos e cotações em segundo plano).
    const t = setInterval(() => void reload(), 60_000);
    return () => clearInterval(t);
  }, [reload]);

  const syncNow = async () => {
    setSyncing(true);
    try {
      await api.sync();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSyncing(false);
      void reload();
    }
  };

  const current = TABS.find(([id]) => id === tab)!;
  const go = (id: Tab) => { setTab(id); setMoreOpen(false); window.scrollTo({ top: 0, behavior: 'smooth' }); };
  const syncLine = data ? `Bancos ${ago(data.lastSync.pluggy)} · Cotações ${ago(data.lastSync.quotes)}` : '';
  const navButton = ([id, label, Icon]: (typeof TABS)[number]) => (
    <button key={id} role="tab" aria-selected={tab === id} data-tab={id} onClick={() => go(id)}>
      <Icon size={18} strokeWidth={1.8} aria-hidden />
      <span>{label}</span>
      {id === 'suggestions' && data && data.suggestions.length > 0 && <span className="count">{data.suggestions.length}</span>}
    </button>
  );

  return (
    <div className="app">
      <SunDefs />
      <aside className="side">
        <div className="side-brand">
          <Logo size={36} />
          <div>
            <b>Organizador</b>
            <small>de finanças</small>
          </div>
        </div>
        <nav className="side-nav tabs" role="tablist" aria-label="Seções">
          {GROUPS.map((g) => (
            <div key={g.label} className="side-group">
              {g.label && <div className="side-label">{g.label}</div>}
              {TABS.filter(([id]) => (GROUP_OF[id] ?? '') === g.label).map(navButton)}
            </div>
          ))}
        </nav>
        <button className="side-sync" onClick={syncNow} disabled={syncing}>
          <RefreshCw size={16} strokeWidth={2} className={syncing ? 'spin' : ''} />
          <span>
            <b>{syncing ? 'Atualizando…' : 'Atualizar agora'}</b>
            {data && <small><span className={`dot ${data.lastSync.error ? 'warn' : ''}`} />{syncLine}</small>}
          </span>
        </button>
      </aside>

      <main className="main">
        <header className="page-head">
          <div className="page-title">
            <div className="eyebrow">{greeting()}</div>
            <h1>{current[1]}</h1>
            <p>{DESCRIPTIONS[tab]}</p>
          </div>
          <button className="btn sync-mobile" onClick={syncNow} disabled={syncing} aria-label="Atualizar agora">
            <RefreshCw size={16} strokeWidth={2} className={syncing ? 'spin' : ''} />
            <span>{syncing ? 'Atualizando…' : 'Atualizar'}</span>
          </button>
        </header>
        {data?.lastSync.error && (
          <div className="alert" role="status"><TriangleAlert size={16} /><span><b>A última atualização não terminou.</b> {data.lastSync.error}</span></div>
        )}
        {error && <div className="alert" role="alert"><TriangleAlert size={16} /><span>{error}</span></div>}

        {!data ? (
          <div className="loading"><RefreshCw size={16} className="spin" /> Carregando seus dados…</div>
        ) : (
          <div className="page" key={tab}>
            {tab === 'overview' && <Overview data={view!} goTo={go} />}
            {tab === 'spending' && <Spending data={data} reload={reload} />}
            {tab === 'cost' && <MonthlyCost data={view!} reload={reload} />}
            {tab === 'networth' && <NetWorthTab data={view!} />}
            {tab === 'subs' && <Subscriptions data={data} reload={reload} />}
            {tab === 'cards' && <Cards data={data} />}
            {tab === 'portfolio' && <Portfolio data={view!} />}
            {tab === 'performance' && <Performance data={view!} />}
            {tab === 'maturities' && <Maturities data={view!} />}
            {tab === 'radar' && <Radar />}
            {tab === 'goals' && <Goals data={view!} reload={reload} />}
            {tab === 'projection' && <Projection data={view!} />}
            {tab === 'suggestions' && <Suggestions data={data} />}
            {tab === 'settings' && <Settings data={data} reload={reload} />}
          </div>
        )}
      </main>

      <nav className="bottom-nav" aria-label="Seções">
        {TABS.filter(([id]) => MOBILE_MAIN.includes(id)).map(([id, label, Icon]) => (
          <button key={id} aria-current={tab === id ? 'page' : undefined} onClick={() => go(id)}>
            <Icon size={20} strokeWidth={1.8} aria-hidden /><span>{SHORT[id] ?? label}</span>
          </button>
        ))}
        <button aria-current={!MOBILE_MAIN.includes(tab) ? 'page' : undefined} aria-expanded={moreOpen} onClick={() => setMoreOpen(!moreOpen)}>
          <Menu size={20} strokeWidth={1.8} aria-hidden /><span>Mais</span>
        </button>
      </nav>
      {moreOpen && (
        <div className="sheet-backdrop" onClick={() => setMoreOpen(false)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-grab" />
            <div className="sheet-grid">
              {TABS.filter(([id]) => !MOBILE_MAIN.includes(id)).map(([id, label, Icon]) => (
                <button key={id} aria-current={tab === id ? 'page' : undefined} onClick={() => go(id)}>
                  <Icon size={22} strokeWidth={1.8} aria-hidden /><span>{label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
