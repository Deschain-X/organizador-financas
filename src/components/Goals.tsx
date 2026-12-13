import { useMemo, useState } from 'react';
import { Award, CalendarClock, Check, Flag, Gem, Landmark, Pencil, Plus, ShieldCheck, Target, Trash2, TrendingUp, X, type LucideIcon } from 'lucide-react';
import type { Dashboard, Goal } from '../../shared/types';
import { goalCurrent, goalProgress, type GoalProgress } from '../../shared/goals';
import { api, brl, monthLabel, pct } from '../api';
import { compact } from './Charts';
import { Ic } from './Ic';

type Kind = Goal['kind'];
const KIND: Record<Kind, { label: string; icon: LucideIcon; face: string; hint: string }> = {
  patrimonio: { label: 'Patrimônio', icon: Gem, face: 'linear-gradient(135deg, #071337 0%, #0e2670 55%, #2453d6 100%)', hint: 'Tudo o que você tem menos o que deve.' },
  investido: { label: 'Total investido', icon: TrendingUp, face: 'linear-gradient(135deg, #3a2a05 0%, #9c7108 50%, #e8c25a 100%)', hint: 'A soma de todas as aplicações.' },
  reserva: { label: 'Reserva', icon: ShieldCheck, face: 'linear-gradient(135deg, #1e2a55 0%, #3a5aa8 55%, #6b8ff0 100%)', hint: 'Dinheiro em conta mais as aplicações que você escolher.' },
  divida: { label: 'Quitar dívida', icon: Landmark, face: 'linear-gradient(135deg, #1b2236 0%, #3d4a6b 55%, #7a88ad 100%)', hint: 'Acompanha o saldo devedor até zerar.' },
};
const todayIso = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
const short = (v: number) => `R$ ${compact(v)}`;

/** Próximo número redondo acima do valor (1,7 mi vira 2 mi; 230 mil vira 250 mil). */
function nextRound(v: number): number {
  if (v <= 0) return 100_000;
  const steps = [1, 1.5, 2, 2.5, 3, 4, 5, 7.5, 10];
  const mag = 10 ** Math.floor(Math.log10(v));
  return (steps.find((s) => s * mag > v * 1.05) ?? 10) * mag;
}

interface Draft { id: string | null; kind: Kind; name: string; target: string; deadline: string; liabilityId: string; investmentIds: string[] }
const emptyDraft = (kind: Kind = 'patrimonio'): Draft => ({ id: null, kind, name: '', target: '', deadline: '', liabilityId: '', investmentIds: [] });

function GoalCard({ goal, p, onEdit, onRemove }: { goal: Goal; p: GoalProgress; onEdit: () => void; onRemove: () => void }) {
  const [confirm, setConfirm] = useState(false);
  const k = KIND[goal.kind];
  const debt = goal.kind === 'divida';
  const status = p.done
    ? { cls: 'done', text: 'Meta batida' }
    : p.onTrack === true
      ? { cls: 'ok', text: 'No ritmo para o prazo' }
      : p.onTrack === false
        ? { cls: 'late', text: p.monthsLeft !== null && p.monthsLeft < 0 ? 'Prazo vencido' : 'Abaixo do ritmo do prazo' }
        : null;
  return (
    <div className={`goal ${p.done ? 'done' : ''}`} style={{ '--face': k.face } as React.CSSProperties}>
      <div className="goal-face">
        <div className="goal-top">
          <span className="gp-ic"><k.icon size={16} strokeWidth={2.1} aria-hidden /></span>
          <small>{k.label}{goal.deadline && ` · até ${monthLabel(goal.deadline)}`}</small>
          {status && <span className={`goal-status ${status.cls}`}>{status.text}</span>}
        </div>
        <b className="goal-name">{goal.name}</b>
        <div className="goal-num">
          <span className="goal-pct">{pct(Math.floor(p.pct * 10) / 10)}</span>
          <span className="goal-of">{debt ? `faltam ${brl(p.remaining)} de ${brl(goal.startValue)}` : `${brl(p.current)} de ${brl(goal.target)}`}</span>
        </div>
        <div className="goal-track" role="img" aria-label={`${pct(p.pct)} da meta`}>
          <i style={{ width: `${Math.max(1.5, p.pct)}%` }} />
          {[25, 50, 75].map((m) => <em key={m} className={p.pct >= m ? 'hit' : ''} style={{ left: `${m}%` }} />)}
        </div>
        <div className="goal-marks">
          {[25, 50, 75, 100].map((m) => (
            <span key={m} className={p.milestones.includes(m) ? 'hit' : ''}>{p.milestones.includes(m) ? <Check size={11} strokeWidth={3} /> : null}{m}%</span>
          ))}
        </div>
      </div>
      <div className="goal-body">
        <div className="goal-facts">
          {!p.done && <div><small>{debt ? 'Ainda deve' : 'Falta'}</small><b>{brl(p.remaining)}</b></div>}
          {p.pace !== null && <div><small>Ritmo atual</small><b className={p.pace < 0 ? 'neg' : ''}>{p.pace >= 0 ? '' : '−'}{brl(Math.abs(p.pace))}/mês</b></div>}
          {!p.done && p.eta && <div><small>Nesse ritmo, chega em</small><b>{monthLabel(p.eta)}</b></div>}
          {!p.done && p.neededPerMonth !== null && p.monthsLeft !== null && p.monthsLeft >= 0 && <div><small>Para cumprir o prazo</small><b>{brl(p.neededPerMonth)}/mês</b></div>}
          {p.done && <div><small>Concluída</small><b>{debt ? 'Dívida zerada' : `${brl(p.current)} alcançados`}</b></div>}
        </div>
        {!p.done && p.pace !== null && p.pace <= 0 && <p className="muted">Nos últimos meses o valor não avançou, então ainda não dá para prever quando chega.</p>}
        <div className="goal-actions">
          <button className="btn" onClick={onEdit}><Pencil size={14} />Editar</button>
          {confirm ? (
            <>
              <button className="btn danger" onClick={onRemove}><Trash2 size={14} />Excluir mesmo</button>
              <button className="btn" onClick={() => setConfirm(false)}><X size={14} />Manter</button>
            </>
          ) : (
            <button className="btn" onClick={() => setConfirm(true)}><Trash2 size={14} />Excluir</button>
          )}
        </div>
      </div>
    </div>
  );
}

/** Metas com progresso: quanto já andou, em que ritmo e quando chega. */
export function Goals({ data, reload }: { data: Dashboard; reload: () => Promise<void> }) {
  const today = todayIso();
  const goals = data.goals ?? [];
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const progress = useMemo(() => goals.map((g) => ({ goal: g, p: goalProgress(g, data, today) })), [goals, data, today]);
  const doneCount = progress.filter((x) => x.p.done).length;
  const marks = progress.reduce((s, x) => s + x.p.milestones.length, 0);
  const avg = progress.length ? progress.reduce((s, x) => s + x.p.pct, 0) / progress.length : 0;
  const closest = [...progress].filter((x) => !x.p.done).sort((a, b) => b.p.pct - a.p.pct)[0];

  const closed = data.spending.monthly.slice(0, -1).filter((m) => m.expenses > 0).slice(-3);
  const monthlyCost = closed.length ? closed.reduce((s, m) => s + m.expenses, 0) / closed.length : 0;
  const liquid = data.investments.filter((i) => i.status !== 'withdrawn' && i.balance > 0);

  type Idea = { kind: Kind; name: string; target: number; sub: string; liabilityId?: string };
  const ideas = ([
    { kind: 'patrimonio', name: `Patrimônio de ${short(nextRound(data.netWorth.netWorth))}`, target: nextRound(data.netWorth.netWorth), sub: `hoje ${brl(data.netWorth.netWorth)}` },
    { kind: 'investido', name: `${short(nextRound(data.netWorth.invested))} investidos`, target: nextRound(data.netWorth.invested), sub: `hoje ${brl(data.netWorth.invested)}` },
    ...(monthlyCost > 0 ? [{ kind: 'reserva' as Kind, name: 'Reserva de 12 meses de gastos', target: Math.round((monthlyCost * 12) / 1000) * 1000, sub: `seu mês custa cerca de ${brl(monthlyCost)}` }] : []),
    ...data.liabilities.slice(0, 1).map((l) => ({ kind: 'divida' as Kind, name: `Quitar ${l.name}`, target: 0, sub: `saldo devedor ${brl(l.outstanding)}`, liabilityId: l.id })),
  ] as Idea[]).filter((i) => !goals.some((g) => g.kind === i.kind && (i.kind === 'divida' || i.kind === 'reserva' || g.target === i.target)));

  const save = async (list: Goal[]) => {
    setBusy(true);
    setError(null);
    try {
      await api.saveGoals(list);
      await reload();
      setDraft(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const submit = () => {
    if (!draft) return;
    const target = Number(draft.target.replace(/\./g, '').replace(',', '.'));
    if (!draft.name.trim()) return setError('Dê um nome para a meta.');
    if (draft.kind !== 'divida' && !(target > 0)) return setError('Informe o valor que você quer alcançar.');
    if (draft.kind === 'divida' && data.liabilities.length === 0) return setError('Cadastre a dívida em Ajustes para acompanhar a quitação.');
    const base = { kind: draft.kind, liabilityId: draft.liabilityId || null, investmentIds: draft.investmentIds };
    const existing = goals.find((g) => g.id === draft.id);
    // Mudou o que a meta acompanha: o ponto de partida recomeça de hoje.
    const sameBasis = existing && existing.kind === draft.kind && (existing.liabilityId ?? '') === draft.liabilityId && (existing.investmentIds ?? []).join() === draft.investmentIds.join();
    const goal: Goal = {
      id: existing?.id ?? `m${Date.now()}`,
      name: draft.name.trim(),
      ...base,
      target: draft.kind === 'divida' ? 0 : target,
      deadline: draft.deadline || null,
      startValue: sameBasis ? existing.startValue : goalCurrent(base, data),
      startDate: sameBasis ? existing.startDate : today,
    };
    void save(existing ? goals.map((g) => (g.id === existing.id ? goal : g)) : [...goals, goal]);
  };

  const edit = (g: Goal) => { setError(null); setDraft({ id: g.id, kind: g.kind, name: g.name, target: g.target ? String(g.target) : '', deadline: g.deadline ?? '', liabilityId: g.liabilityId ?? '', investmentIds: g.investmentIds ?? [] }); };
  const fromIdea = (i: Idea) => { setError(null); setDraft({ ...emptyDraft(i.kind), name: i.name, target: i.target ? String(i.target) : '', liabilityId: i.liabilityId ?? '' }); };
  const preview = draft && draft.kind !== 'divida' ? goalCurrent({ kind: draft.kind, liabilityId: draft.liabilityId, investmentIds: draft.investmentIds }, data) : null;

  return (
    <div className="stack">
      {goals.length > 0 && (
        <div className="kpis">
          <div className="card tile hero">
            <div className="label"><Ic icon={Target} />Suas metas</div>
            <div className="value">{doneCount} de {goals.length} {doneCount === 1 ? 'batida' : 'batidas'}</div>
            <div className="sub">progresso médio de {pct(avg)}</div>
          </div>
          <div className="card tile">
            <div className="label"><Ic icon={Award} tone="gold" />Marcos alcançados</div>
            <div className="value">{marks} de {goals.length * 4}</div>
            <div className="sub">cada meta tem marcos em 25, 50, 75 e 100%</div>
          </div>
          <div className="card tile">
            <div className="label"><Ic icon={Flag} tone="blue" />Mais perto de bater</div>
            <div className="value">{closest ? pct(closest.p.pct) : '—'}</div>
            <div className="sub">{closest ? `${closest.goal.name} · falta ${brl(closest.p.remaining)}` : 'Todas as metas batidas'}</div>
          </div>
        </div>
      )}

      {progress.length > 0 && (
        <div className="goals">
          {progress.map(({ goal, p }) => (
            <GoalCard key={goal.id} goal={goal} p={p} onEdit={() => edit(goal)} onRemove={() => void save(goals.filter((g) => g.id !== goal.id))} />
          ))}
        </div>
      )}

      {!draft && (
        <div className="card">
          <div className="card-head">
            <h2><Ic icon={Target} tone="gold" size="sm" />{goals.length ? 'Nova meta' : 'Comece por uma meta'}</h2>
            <button className="btn primary" onClick={() => { setError(null); setDraft(emptyDraft()); }}><Plus size={15} />Criar do zero</button>
          </div>
          <p className="muted">{ideas.length === 0 ? 'Crie uma meta com o valor e o prazo que quiser.' : goals.length ? 'Ideias a partir dos seus números de hoje. Toque em uma para ajustar e salvar.' : 'Escolha um destino e o app mostra quanto já andou, em que ritmo e quando chega. Estas ideias saem dos seus números de hoje.'}</p>
          <div className="goal-ideas">
            {ideas.map((i) => {
              const k = KIND[i.kind];
              return (
                <button key={i.name} className="group-pill" style={{ '--face': k.face } as React.CSSProperties} onClick={() => fromIdea(i)}>
                  <span className="gp-top"><small>{k.label}</small><span className="gp-ic"><k.icon size={15} strokeWidth={2.1} aria-hidden /></span></span>
                  <b>{i.name}</b>
                  <em>{i.sub}</em>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {draft && (
        <div className="card">
          <h2><Ic icon={draft.id ? Pencil : Plus} tone="gold" size="sm" />{draft.id ? 'Editar meta' : 'Nova meta'}</h2>
          <div className="goal-form">
            <div className="gf-field wide">
              <span className="gf-label">O que acompanhar</span>
              <div className="chips">
                {(Object.keys(KIND) as Kind[]).map((kd) => {
                  const K = KIND[kd].icon;
                  return <button key={kd} type="button" className="chip" aria-pressed={draft.kind === kd} onClick={() => setDraft({ ...draft, kind: kd })}><K size={14} />{KIND[kd].label}</button>;
                })}
              </div>
              <small className="muted">{KIND[draft.kind].hint}</small>
            </div>
            <label className="gf-field">
              <span className="gf-label">Nome</span>
              <input value={draft.name} maxLength={60} placeholder="Ex.: Primeiro R$ 2 milhões" onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
            </label>
            {draft.kind !== 'divida' && (
              <label className="gf-field">
                <span className="gf-label">Valor que quer alcançar (R$)</span>
                <input inputMode="decimal" value={draft.target} placeholder="2000000" onChange={(e) => setDraft({ ...draft, target: e.target.value.replace(/[^\d.,]/g, '') })} />
                {preview !== null && <small className="muted">Hoje: {brl(preview)}</small>}
              </label>
            )}
            {draft.kind === 'divida' && (
              <label className="gf-field">
                <span className="gf-label">Qual dívida</span>
                {data.liabilities.length ? (
                  <select value={draft.liabilityId} onChange={(e) => setDraft({ ...draft, liabilityId: e.target.value })}>
                    <option value="">Todas as dívidas ({brl(data.liabilities.reduce((s, l) => s + l.outstanding, 0))})</option>
                    {data.liabilities.map((l) => <option key={l.id} value={l.id}>{l.institution} · {l.name} ({brl(l.outstanding)})</option>)}
                  </select>
                ) : (
                  <small className="muted">Nenhuma dívida cadastrada. Lance o financiamento em Ajustes para acompanhar a quitação aqui.</small>
                )}
              </label>
            )}
            <label className="gf-field">
              <span className="gf-label"><CalendarClock size={13} /> Prazo (opcional)</span>
              <input type="month" value={draft.deadline} min={today.slice(0, 7)} onChange={(e) => setDraft({ ...draft, deadline: e.target.value })} />
            </label>
            {draft.kind === 'reserva' && (
              <div className="gf-field wide">
                <span className="gf-label">Aplicações que contam como reserva (além do dinheiro em conta, {brl(data.netWorth.cash)})</span>
                <div className="gf-checks">
                  {liquid.map((i) => (
                    <label key={i.id} className={draft.investmentIds.includes(i.id) ? 'on' : ''}>
                      <input type="checkbox" checked={draft.investmentIds.includes(i.id)}
                        onChange={(e) => setDraft({ ...draft, investmentIds: e.target.checked ? [...draft.investmentIds, i.id] : draft.investmentIds.filter((x) => x !== i.id) })} />
                      <span>{i.name}</span><b>{brl(i.balance)}</b>
                    </label>
                  ))}
                </div>
              </div>
            )}
          </div>
          {error && <p className="error" role="alert">{error}</p>}
          <div className="goal-actions">
            <button className="btn primary" disabled={busy} onClick={submit}><Check size={15} />{busy ? 'Salvando…' : 'Salvar meta'}</button>
            <button className="btn" disabled={busy} onClick={() => { setDraft(null); setError(null); }}><X size={14} />Cancelar</button>
          </div>
        </div>
      )}

      <p className="muted">O progresso conta a partir do valor no dia em que a meta foi criada. O ritmo de patrimônio e de total investido é a média dos últimos três meses; o da dívida vem do número de parcelas que faltam.</p>
    </div>
  );
}
