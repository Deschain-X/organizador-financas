import { useMemo, useState } from 'react';
import { CalendarClock, CircleSlash, Repeat, RotateCcw } from 'lucide-react';
import type { Dashboard } from '../../shared/types';
import { accountLabel, detectSubscriptions } from '../../shared/subscriptions';
import { api, brl, dateBr } from '../api';
import { CatIcon } from '../categories';
import { Ic } from './Ic';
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
  const toggle = async (key: string, value: boolean) => {
    setBusy(key);
    try { await api.setSubscriptionCancelled(key, value); await reload(); } finally { setBusy(''); }
  };

  const table = (list: typeof subs, kind: 'ativa' | 'cancelada') => (
    <table>
      <thead><tr><th>Assinatura</th><th className="hide-sm">Onde</th><th className="num">Valor</th><th className="num hide-sm">12 meses</th><th>{kind === 'ativa' ? 'Próxima' : 'Última'}</th><th /></tr></thead>
      <tbody>
        {list.map((s) => (
          <tr key={s.key}>
            <td>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <CatIcon category={s.category} size={24} />
                <span>{s.name}<div className="muted small">{s.period}{s.period === 'anual' ? ` · ${brl(s.monthly)}/mês` : ''} · {s.charges} cobrança{s.charges > 1 ? 's' : ''}</div></span>
              </span>
            </td>
            <td className="hide-sm muted">{accountLabel(data.accounts, s.accountId)}</td>
            <td className="num">{brl(s.amount, 2)}</td>
            <td className="num hide-sm muted">{brl(s.paid12m)}</td>
            <td>{dateBr(kind === 'ativa' ? s.nextCharge : s.lastCharge)}</td>
            <td>
              {kind === 'ativa' ? (
                <button className="btn ghost" disabled={busy === s.key} title="Já cancelei" onClick={() => toggle(s.key, true)}><CircleSlash size={15} />Cancelei</button>
              ) : (
                <button className="btn ghost" disabled={busy === s.key} title="Voltar para ativas" onClick={() => toggle(s.key, false)}><RotateCcw size={15} /></button>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );

  return (
    <>
      <div className="grid">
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
          <div className="sub">{next30.length ? next30.map((s) => s.name).slice(0, 3).join(', ') : 'Nenhuma cobrança prevista'}</div>
        </div>
      </div>

      <div className="card">
        <h2><Ic icon={Repeat} size="sm" />Mensais</h2>
        {monthly.length ? table(monthly, 'ativa') : <p className="muted">Nenhuma assinatura mensal encontrada.</p>}
      </div>
      <div className="card">
        <h2><Ic icon={CalendarClock} tone="gold" size="sm" />Anuais</h2>
        <p className="muted">Cobradas uma vez por ano. A próxima data é uma estimativa: 12 meses depois da última cobrança. Cancele antes, se não usa.</p>
        {yearly.length ? table(yearly, 'ativa') : <p className="muted">Nenhuma assinatura anual encontrada.</p>}
      </div>
      {cancelled.length > 0 && (
        <div className="card">
          <h2><Ic icon={CircleSlash} tone="gold" size="sm" />Marcadas como canceladas</h2>
          <p className="muted">Saem do total. Se voltar a cobrar, a assinatura reaparece nas ativas.</p>
          {table(cancelled, 'cancelada')}
        </div>
      )}
      <p className="muted">Detectadas automaticamente: cobranças que se repetem todo mês com valor parecido, ou uma vez por ano em serviços conhecidos. Pix para pessoas e compras parceladas ficam de fora.</p>
    </>
  );
}
