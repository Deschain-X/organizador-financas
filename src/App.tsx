import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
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
import { ChartPie, CreditCard, Gem, House, Lightbulb, Receipt, RefreshCw, Repeat, Settings2, ShoppingCart, Telescope } from 'lucide-react';
import { Logo } from './components/Logo';

const TABS = [
  ['overview', 'Visão geral', House],
  ['networth', 'Patrimônio', Gem],
  ['spending', 'Gastos', ShoppingCart],
  ['cost', 'Custo e ganhos', Receipt],
  ['subs', 'Assinaturas', Repeat],
  ['cards', 'Cartões', CreditCard],
  ['portfolio', 'Carteira', ChartPie],
  ['projection', 'Projeções', Telescope],
  ['suggestions', 'Sugestões', Lightbulb],
  ['settings', 'Ajustes', Settings2],
] as const;
type Tab = (typeof TABS)[number][0];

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
  const navRef = useRef<HTMLElement>(null);
  const [ind, setInd] = useState<CSSProperties>({ opacity: 0 });

  // Posiciona o destaque da aba ativa, que desliza de uma aba para outra.
  useLayoutEffect(() => {
    const place = () => {
      const el = navRef.current?.querySelector<HTMLElement>(`[data-tab="${tab}"]`);
      if (el) setInd({ width: el.offsetWidth, transform: `translateX(${el.offsetLeft}px)`, opacity: 1 });
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [tab, data?.suggestions.length]);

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

  return (
    <div className="layout">
      <header className="top">
        <div className="brand">
          <span className="logo" aria-hidden><Logo /></span>
          <div>
            <div className="tagline">{greeting()}</div>
            <h1>Organizador de finanças</h1>
          </div>
        </div>
        <div className="sync">
          <button className="sync-btn" onClick={syncNow} disabled={syncing}>
            <span className="sync-ico"><RefreshCw size={16} strokeWidth={2} className={syncing ? 'spin' : ''} /></span>
            <span className="sync-txt">
              <b>{syncing ? 'Atualizando…' : 'Atualizar agora'}</b>
              {data && (
                <small>
                  <span className={`dot ${data.lastSync.error ? 'warn' : ''}`} />
                  Bancos {ago(data.lastSync.pluggy)} · Cotações {ago(data.lastSync.quotes)}
                </small>
              )}
            </span>
          </button>
        </div>
      </header>
      {data?.lastSync.error && <p className="error">Última atualização falhou: {data.lastSync.error}</p>}
      {error && <p className="error">{error}</p>}

      <nav className="tabs" role="tablist" ref={navRef}>
        <span className="tab-ind" style={ind} aria-hidden />
        {TABS.map(([id, label, Icon]) => (
          <button key={id} role="tab" aria-selected={tab === id} data-tab={id} onClick={() => setTab(id)}>
            <span className="ico" aria-hidden><Icon size={16} strokeWidth={1.9} /></span>
            {label}
            {id === 'suggestions' && data && data.suggestions.length > 0 && <span className="count">{data.suggestions.length}</span>}
          </button>
        ))}
      </nav>

      {!data ? (
        <p className="muted" style={{ display: 'flex', gap: 8, alignItems: 'center' }}><RefreshCw size={15} className="spin" /> Carregando…</p>
      ) : (
        <>
          {tab === 'overview' && <Overview data={view!} goTo={setTab} />}
          {tab === 'spending' && <Spending data={data} reload={reload} />}
          {tab === 'cost' && <MonthlyCost data={view!} reload={reload} />}
          {tab === 'networth' && <NetWorthTab data={view!} />}
          {tab === 'subs' && <Subscriptions data={data} reload={reload} />}
          {tab === 'cards' && <Cards data={data} />}
          {tab === 'portfolio' && <Portfolio data={view!} />}
          {tab === 'projection' && <Projection data={view!} />}
          {tab === 'suggestions' && <Suggestions data={data} />}
          {tab === 'settings' && <Settings data={data} reload={reload} />}
        </>
      )}
    </div>
  );
}
