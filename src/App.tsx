import { useCallback, useEffect, useState } from 'react';
import type { Dashboard } from '../shared/types';
import { api } from './api';
import { Overview } from './components/Overview';
import { Spending } from './components/Spending';
import { Portfolio } from './components/Portfolio';
import { Cards } from './components/Cards';
import { Suggestions } from './components/Suggestions';
import { Settings } from './components/Settings';
import { Projection } from './components/Projection';
import { ChartPie, CreditCard, House, Lightbulb, RefreshCw, Settings2, ShoppingCart, Telescope } from 'lucide-react';
import { Logo } from './components/Logo';

const TABS = [
  ['overview', 'Visão geral', House],
  ['spending', 'Gastos', ShoppingCart],
  ['cards', 'Cartões', CreditCard],
  ['portfolio', 'Carteira', ChartPie],
  ['projection', 'Projeções', Telescope],
  ['suggestions', 'Sugestões', Lightbulb],
  ['settings', 'Contas e ajustes', Settings2],
] as const;
type Tab = (typeof TABS)[number][0];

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
  const [error, setError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);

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
            <h1>Organizador de finanças</h1>
            <div className="tagline">Seu dinheiro, seus planos, tudo num lugar só</div>
          </div>
        </div>
        <div className="sync">
          {data && (
            <span>
              <span className="dot" />
              Bancos: {ago(data.lastSync.pluggy)} · Cotações: {ago(data.lastSync.quotes)}
            </span>
          )}
          <button className="btn" onClick={syncNow} disabled={syncing}>
            <RefreshCw size={15} strokeWidth={2} className={syncing ? 'spin' : ''} />
            {syncing ? 'Atualizando…' : 'Atualizar agora'}
          </button>
        </div>
      </header>
      {data?.lastSync.error && <p className="error">Última atualização falhou: {data.lastSync.error}</p>}
      {error && <p className="error">{error}</p>}

      <nav className="tabs" role="tablist">
        {TABS.map(([id, label, Icon]) => (
          <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>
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
          {tab === 'overview' && <Overview data={data} goTo={setTab} />}
          {tab === 'spending' && <Spending data={data} reload={reload} />}
          {tab === 'cards' && <Cards data={data} />}
          {tab === 'portfolio' && <Portfolio data={data} />}
          {tab === 'projection' && <Projection data={data} />}
          {tab === 'suggestions' && <Suggestions data={data} />}
          {tab === 'settings' && <Settings data={data} reload={reload} />}
        </>
      )}
    </div>
  );
}
