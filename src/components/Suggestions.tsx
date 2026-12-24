import { useState, type ReactNode } from 'react';
import { ArrowRight, BellRing, Building2, ChartPie, Check, CircleAlert, Clock, Info, Lightbulb, ShieldCheck, ShoppingCart } from 'lucide-react';
import type { Dashboard, NavTarget } from '../../shared/types';
import { buildAlerts, visible } from '../../shared/alerts';
import { api } from '../api';
import { navigate } from '../nav';
import { Ic } from './Ic';
import { notify } from './Kit';
import { todayBR } from './Valuation';

interface Item { key: string; title: string; detail: string; target: NavTarget; tag: ReactNode }

/** Item clicável com "Feito" e "Adiar"; os dois têm desfazer. */
function ActionItem({ item, reload }: { item: Item; reload: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const mark = async (status: 'feito' | 'adiado') => {
    setBusy(true);
    try {
      await api.dismiss(item.key, status);
      await reload();
      notify(status === 'feito' ? 'Marcado como feito.' : 'Adiado por 7 dias.', { undo: async () => { await api.dismiss(item.key, null); await reload(); } });
    } catch (e) {
      notify(`Não deu para salvar: ${(e as Error).message}`, { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <li className="act">
      <button className="act-main" onClick={() => navigate(item.target)}>
        {item.tag}
        <span><b>{item.title}</b><small>{item.detail}</small></span>
        <ArrowRight size={16} aria-hidden />
      </button>
      <span className="act-btns">
        <button className="btn sm" disabled={busy} onClick={() => void mark('feito')}><Check size={14} />Feito</button>
        <button className="btn sm" disabled={busy} onClick={() => void mark('adiado')}><Clock size={14} />Adiar</button>
      </span>
    </li>
  );
}

const LEVEL = {
  agora: { label: 'Agora', cls: 'p1', icon: CircleAlert },
  logo: { label: 'Em breve', cls: 'p2', icon: Clock },
  saber: { label: 'Para saber', cls: 'p3', icon: Info },
} as const;

/** "O que pede atenção": vencimentos, faturas, FGC, orçamento e avisos de atualização. */
export function Attention({ data, reload }: { data: Dashboard; reload: () => Promise<void> }) {
  const today = todayBR();
  const items = visible(buildAlerts(data, today), data.dismissed, today);
  const [all, setAll] = useState(false);
  return (
    <div className="card attention">
      <h2><Ic icon={BellRing} tone="gold" size="sm" />O que pede atenção</h2>
      {items.length === 0 ? (
        <p className="muted" style={{ margin: 0 }}>Nada pendente: nenhuma fatura ou vencimento próximo, e nada fora dos limites que você definiu.</p>
      ) : (
        <ul className="act-list">
          {(all ? items : items.slice(0, 4)).map((a) => {
            const L = LEVEL[a.level];
            return <ActionItem key={a.key} reload={reload} item={{ ...a, tag: <span className={`badge ${L.cls}`}><L.icon size={12} strokeWidth={2.2} />{L.label}</span> }} />;
          })}
        </ul>
      )}
      {items.length > 4 && <button className="btn link" onClick={() => setAll(!all)}>{all ? 'Mostrar menos' : `Ver mais ${items.length - 4}`}</button>}
    </div>
  );
}

const KIND = {
  gasto: { label: 'Gastos', icon: ShoppingCart, tone: 'gold' },
  carteira: { label: 'Carteira', icon: ChartPie, tone: 'gold' },
  reserva: { label: 'Reserva', icon: ShieldCheck, tone: 'blue' },
  divida: { label: 'Dívidas', icon: Building2, tone: 'navy' },
} as const;
const KIND_ORDER = ['reserva', 'divida', 'gasto', 'carteira'] as const;

/** Pontos para olhar, por assunto. Informam; não dizem o que comprar ou vender. */
export function Suggestions({ data, reload }: { data: Dashboard; reload: () => Promise<void> }) {
  const today = todayBR();
  const [open, setOpen] = useState<string[]>([]);
  // O orçamento estourado já aparece em "O que pede atenção".
  const items = visible(data.suggestions, data.dismissed, today).filter((s) => !s.key.startsWith('orcamento:'));
  const hidden = data.suggestions.filter((s) => (data.dismissed?.[s.key]?.until ?? '') > today).length;
  if (!items.length && !hidden) return null;
  return (
    <div className="card">
      <h2><Ic icon={Lightbulb} tone="gold" size="sm" />Pontos para olhar</h2>
      {items.length === 0 && <p className="muted">Tudo marcado como feito ou adiado.</p>}
      {KIND_ORDER.map((k) => {
        const list = items.filter((s) => s.kind === k);
        if (!list.length) return null;
        const K = KIND[k];
        return (
          <div key={k} className="sugg-group">
            <h3 className="sub-h"><Ic icon={K.icon} tone={K.tone} size="sm" />{K.label}</h3>
            <ul className="act-list">{(open.includes(k) ? list : list.slice(0, 3)).map((s) => <ActionItem key={s.key} reload={reload} item={{ ...s, tag: null }} />)}</ul>
            {list.length > 3 && <button className="btn link" onClick={() => setOpen(open.includes(k) ? open.filter((x) => x !== k) : [...open, k])}>{open.includes(k) ? 'Mostrar menos' : `Ver mais ${list.length - 3}`}</button>}
          </div>
        );
      })}
      <p className="muted" style={{ marginBottom: 0 }}>Calculado com os seus próprios dados e regras gerais. É informação, não recomendação de investimento.{hidden > 0 && ` ${hidden} ${hidden === 1 ? 'ponto está' : 'pontos estão'} como feito ou adiado.`}</p>
    </div>
  );
}
