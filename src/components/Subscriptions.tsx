import { useMemo, useState } from 'react';
import { CalendarClock, CircleSlash, Repeat, RotateCcw } from 'lucide-react';
import type { Dashboard } from '../../shared/types';
import { detectSubscriptions } from '../../shared/subscriptions';
import { api, brl, dateBr } from '../api';
import { CATEGORY_META } from '../categories';
import { brandOf } from '../../shared/brands';
import { AccountTag, BrandLogo } from './BrandLogo';
import { Ic } from './Ic';
import { notify } from './Kit';
import { Money } from './Money';

const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });

/** Assinaturas ativas, detectadas nos lançamentos dos cartões e contas. */
export function Subscriptions({ data, reload }: { data: Dashboard; reload: () => Promise<void> }) {
  const subs = useMemo(() => detectSubscriptions(data.recentTransactions, today(), data.cancelledSubs ?? {}), [data.recentTransactions, data.cancelledSubs]);
  const active = subs.filter((s) => !s.cancelled);
  const cancelled = subs.filter((s) => s.cancelled);
  const monthly = active.filter((s) => s.period === 'mensal');
  const yearly = active.filter((s) => s.period === 'anual');
  const perMonth = active.reduce((s, x) => s + x.monthly, 0);
  const next30 = active.filter((s) => s.nextCharge <= new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10));
  const [busy, setBusy] = useState('');
  const toggle = async (key: string, name: string, value: boolean) => {
    const set = async (v: boolean) => { await api.setSubscriptionCancelled(key, v); await reload(); };
    setBusy(key);
    try {
      await set(value);
      notify(value ? `${name}: marcada como cancelada.` : `${name}: de volta às ativas.`, { undo: () => set(!value) });
    } catch (e) {
      notify(`Não deu para salvar: ${(e as Error).message}`, { tone: 'error' });
    } finally {
      setBusy('');
    }
  };

  const list = (items: typeof subs, kind: 'ativa' | 'cancelada') => {
    const max = Math.max(...items.map((s) => s.monthly), 1);
    return (
      <div className="rows">
        {items.map((s) => {
          const brand = brandOf(s.name);
          const soon = kind === 'ativa' ? Math.round((Date.parse(s.nextCharge) - Date.parse(today())) / 86_400_000) : null;
          return (
            <div key={s.key} className={`row sub-row ${kind === 'cancelada' ? 'off' : ''}`} style={{ '--c': brand?.color && brand.color !== '#ffffff' ? brand.color : CATEGORY_META[s.category]?.color } as React.CSSProperties}>
              <BrandLogo text={s.name} category={s.category} size={44} />
              <div className="row-main">
                <b>{brand?.name ?? s.name}</b>
                <small>
                  {brand && brand.name.toLowerCase() !== s.name.toLowerCase() && <span className="raw" title="Como aparece no extrato">{s.name}</span>}
                  <span>{s.period}{s.period === 'anual' ? ` · ${brl(s.monthly)}/mês` : ''} · {s.charges} cobrança{s.charges > 1 ? 's' : ''}</span>
                </small>
                <span className="row-meter"><i style={{ width: `${Math.max(3, (s.monthly / max) * 100)}%` }} /></span>
              </div>
              <div className="row-col hide-sm"><AccountTag accounts={data.accounts} id={s.accountId} /></div>
              <div className="row-col sub-when">
                <small>{kind === 'ativa' ? 'Próxima' : 'Última'}</small>
                <span>{dateBr(kind === 'ativa' ? s.nextCharge : s.lastCharge)}</span>
                {soon !== null && soon >= 0 && soon <= 7 && <span className="delta warn">{soon === 0 ? 'hoje' : soon === 1 ? 'amanhã' : `em ${soon} dias`}</span>}
              </div>
              <div className="row-amt">
                <b>{brl(s.amount, 2)}</b>
                <small>{brl(s.paid12m)} em 12 meses</small>
              </div>
              {kind === 'ativa' ? (
                <button className="btn" disabled={busy === s.key} title="Use depois de cancelar no site do serviço" onClick={() => void toggle(s.key, brand?.name ?? s.name, true)}><CircleSlash size={15} />Marcar como cancelada</button>
              ) : (
                <button className="btn" disabled={busy === s.key} title="Voltar para ativas" onClick={() => void toggle(s.key, brand?.name ?? s.name, false)}><RotateCcw size={15} />Reativar</button>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div className="stack">
      <div className="kpis">
        <div className="card tile hero">
          <div className="label"><Ic icon={Repeat} />Assinaturas por mês</div>
          <div className="value"><Money value={perMonth} /></div>
          <div className="sub">{active.length} ativas · anuais divididas por 12</div>
        </div>
        <div className="card tile">
          <div className="label"><Ic icon={Repeat} tone="gold" />Por ano</div>
          <div className="value"><Money value={perMonth * 12} /></div>
          <div className="sub">{monthly.length} mensais e {yearly.length} anuais</div>
        </div>
        <div className="card tile">
          <div className="label"><Ic icon={CalendarClock} tone="blue" />Próximos 30 dias</div>
          <div className="value"><Money value={next30.reduce((s, x) => s + x.amount, 0)} /></div>
          <div className="sub">{next30.length ? next30.map((s) => brandOf(s.name)?.name ?? s.name).slice(0, 3).join(', ') : 'Nenhuma cobrança prevista'}</div>
        </div>
      </div>

      <div className="card">
        <h2><Ic icon={Repeat} size="sm" />Mensais</h2>
        {monthly.length ? list(monthly, 'ativa') : <p className="muted">Nenhuma assinatura mensal encontrada.</p>}
      </div>
      <div className="card">
        <h2><Ic icon={CalendarClock} tone="gold" size="sm" />Anuais</h2>
        <p className="muted">Cobradas uma vez por ano. A próxima data é uma estimativa: 12 meses depois da última cobrança.</p>
        {yearly.length ? list(yearly, 'ativa') : <p className="muted">Nenhuma assinatura anual encontrada.</p>}
      </div>
      {cancelled.length > 0 && (
        <div className="card">
          <h2><Ic icon={CircleSlash} tone="gold" size="sm" />Marcadas como canceladas</h2>
          <p className="muted">Marcar aqui não cancela no serviço: só tira do total. Se voltar a cobrar, a assinatura reaparece nas ativas.</p>
          {list(cancelled, 'cancelada')}
        </div>
      )}
      <p className="muted">Detectadas automaticamente: cobranças que se repetem todo mês com valor parecido, ou uma vez por ano em serviços conhecidos. Pix para pessoas e compras parceladas ficam de fora.</p>
    </div>
  );
}
