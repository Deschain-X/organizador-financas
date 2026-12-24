import { useCallback, useEffect, useMemo, useState } from 'react';
import { useValuation, valuedView } from './components/Valuation';
import type { Dashboard } from '../shared/types';
import { api } from './api';
import { navigate, useRoute, type Tab } from './nav';
import { Subtabs, Toaster } from './components/Kit';
import { Overview } from './components/Overview';
import { Spending } from './components/Spending';
import { Portfolio } from './components/Portfolio';
import { Risk } from './components/Risk';
import { Simulate } from './components/Simulate';
import { Tax } from './components/Tax';
import { Cards } from './components/Cards';
import { Settings } from './components/Settings';
import { Projection } from './components/Projection';
import { MonthlyCost } from './components/MonthlyCost';
import { Subscriptions } from './components/Subscriptions';
import { NetWorthTab } from './components/NetWorthTab';
import { Maturities } from './components/Maturities';
import { Radar } from './components/Radar';
import { Performance } from './components/Performance';
import { Goals } from './components/Goals';
import { ChartPie, CreditCard, Gem, House, Menu, Radar as RadarIcon, RefreshCw, Settings2, ShoppingCart, Telescope, TriangleAlert } from 'lucide-react';
import { Logo } from './components/Logo';
import { SunDefs } from './components/Charts';
import { buildAlerts, visible } from '../shared/alerts';
import { todayBR } from './components/Valuation';

const TABS: readonly (readonly [Tab, string, typeof House, string])[] = [
  ['home', 'Início', House, 'Resumo'],
  ['networth', 'Patrimônio', Gem, 'Resumo'],
  ['spending', 'Gastos', ShoppingCart, 'Dia a dia'],
  ['cards', 'Cartões', CreditCard, 'Dia a dia'],
  ['portfolio', 'Carteira', ChartPie, 'Investimentos'],
  ['projection', 'Projeções', Telescope, 'Investimentos'],
  ['radar', 'Radar de produtos', RadarIcon, 'Investimentos'],
  ['settings', 'Ajustes', Settings2, ''],
];
const GROUPS = ['Resumo', 'Dia a dia', 'Investimentos', ''];
const DESCRIPTIONS: Record<string, string> = {
  home: 'O que pede atenção e como estão as suas contas.',
  networth: 'O que você tem, o que deve e como isso evolui.',
  'networth/mes-a-mes': 'Quanto o patrimônio mudou em cada mês e de onde veio.',
  'networth/dividas': 'Quanto falta pagar, parcela por parcela.',
  'networth/metas': 'Aonde você quer chegar e quanto já andou.',
  spending: 'Para onde o dinheiro foi, por categoria e por dia.',
  'spending/custo': 'Quanto custa o seu mês e quanto entra.',
  'spending/assinaturas': 'Cobranças que se repetem todo mês ou todo ano.',
  cards: 'Faturas, limites e parcelas que ainda vêm.',
  portfolio: 'Seus investimentos, classe por classe.',
  'portfolio/desempenho': 'Sua carteira contra o CDI e a inflação.',
  'portfolio/vencimentos': 'O que vence quando e quanto o FGC cobre em cada banco.',
  'portfolio/risco': 'De quem a carteira depende e em quanto tempo ela vira dinheiro.',
  'portfolio/simular': 'O que muda na carteira se o cenário mudar.',
  'portfolio/imposto': 'Os números do ano separados para a declaração.',
  projection: 'Para onde o seu patrimônio pode ir.',
  'projection/agenda': 'O que já se sabe que entra e sai nos próximos 12 meses.',
  'projection/aplicacoes': 'Quanto cada aplicação de hoje pode virar.',
  radar: 'Renda fixa disponível hoje, com rentabilidade líquida e risco lado a lado.',
  settings: 'Conexão com os bancos e importação de extratos.',
  'settings/metas': 'Alocação-alvo, orçamento por categoria e taxas das projeções.',
  'settings/cadastro': 'O que a conexão automática não traz.',
  'settings/copias': 'Uma cópia dos seus dados por dia, para voltar atrás se precisar.',
};
/** Abas fixas na barra de baixo do celular; o resto fica em "Mais". */
const MOBILE_MAIN: readonly Tab[] = ['home', 'spending', 'cards', 'portfolio'];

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
  const route = useRoute();
  const { tab, sub } = route;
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
  const go = (id: Tab) => { navigate({ tab: id }); setMoreOpen(false); };
  // Aba com subabas: a chave da descrição leva a subaba, quando ela tem texto próprio.
  const description = DESCRIPTIONS[`${tab}/${sub}`] ?? DESCRIPTIONS[tab];
  const pending = useMemo(() => (data ? visible(buildAlerts(data, todayBR()), data.dismissed, todayBR()).filter((a) => a.level !== 'saber').length : 0), [data]);
  useEffect(() => { document.title = `${current[1]} · Organizador de finanças`; }, [current]);
  const syncLine = data ? `Bancos ${ago(data.lastSync.pluggy)} · Cotações ${ago(data.lastSync.quotes)}` : '';
  const navButton = ([id, label, Icon]: (typeof TABS)[number]) => (
    <button key={id} role="tab" aria-selected={tab === id} data-tab={id} onClick={() => go(id)}>
      <Icon size={18} strokeWidth={1.8} aria-hidden />
      <span>{label}</span>
      {id === 'home' && pending > 0 && <span className="count" title="Avisos que pedem atenção">{pending}</span>}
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
            <div key={g} className="side-group">
              {g && <div className="side-label">{g}</div>}
              {TABS.filter((t) => t[3] === g).map(navButton)}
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
            <p>{description}</p>
          </div>
          <button className="btn sync-mobile" onClick={syncNow} disabled={syncing} aria-label="Atualizar agora">
            <RefreshCw size={16} strokeWidth={2} className={syncing ? 'spin' : ''} />
            <span>{syncing ? 'Atualizando…' : 'Atualizar'}</span>
          </button>
        </header>
        {data?.lastSync.error && (
          <div className="alert" role="status"><TriangleAlert size={16} /><span><b>A última atualização não terminou.</b> {data.lastSync.error}</span></div>
        )}
        {error && <div className="alert" role="alert"><TriangleAlert size={16} /><span>{data ? `Não deu para atualizar a tela: ${error}` : error}</span><button className="btn" onClick={() => void reload()}>Tentar de novo</button></div>}

        {!data ? (
          !error && <div className="loading"><RefreshCw size={16} className="spin" /> Carregando seus dados…</div>
        ) : (
          <>
          <Subtabs route={route} />
          <div className="page" key={`${tab}/${sub}`}>
            {tab === 'home' && <Overview data={view!} reload={reload} />}
            {tab === 'networth' && sub !== 'metas' && <NetWorthTab data={view!} sub={sub} />}
            {tab === 'networth' && sub === 'metas' && <Goals data={view!} reload={reload} />}
            {tab === 'spending' && sub === 'movimentacoes' && <Spending data={data} reload={reload} />}
            {tab === 'spending' && sub === 'custo' && <MonthlyCost data={view!} reload={reload} />}
            {tab === 'spending' && sub === 'assinaturas' && <Subscriptions data={data} reload={reload} />}
            {tab === 'cards' && <Cards data={data} />}
            {tab === 'portfolio' && sub === 'aplicacoes' && <Portfolio data={view!} />}
            {tab === 'portfolio' && sub === 'desempenho' && <Performance data={view!} />}
            {tab === 'portfolio' && sub === 'vencimentos' && <Maturities data={view!} />}
            {tab === 'portfolio' && sub === 'risco' && <Risk data={view!} />}
            {tab === 'portfolio' && sub === 'simular' && <Simulate data={view!} />}
            {tab === 'portfolio' && sub === 'imposto' && <Tax />}
            {tab === 'radar' && <Radar data={data} />}
            {tab === 'projection' && <Projection data={view!} sub={sub} />}
            {tab === 'settings' && <Settings data={data} reload={reload} sub={sub} />}
          </div>
          </>
        )}
      </main>

      <nav className="bottom-nav" aria-label="Seções">
        {TABS.filter(([id]) => MOBILE_MAIN.includes(id)).map(([id, label, Icon]) => (
          <button key={id} aria-current={tab === id ? 'page' : undefined} onClick={() => go(id)}>
            <Icon size={20} strokeWidth={1.8} aria-hidden /><span>{label}</span>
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
      <Toaster />
    </div>
  );
}
