import { Building2, ChartPie, CircleCheck, Circle, Award, Flame, Lock, ListChecks, PiggyBank, Receipt, ShieldCheck, type LucideIcon } from 'lucide-react';
import type { Dashboard } from '../../shared/types';
import { brl, monthLabel, pct } from '../api';
import { useCountUp } from '../fx';
import { Ic, type Tone } from './Ic';
import { goalProgress } from '../../shared/goals';
import { todayBR } from './Valuation';

interface Check { icon: LucideIcon; tone: Tone; title: string; done: boolean; detail: string }

const LEVELS = [
  { min: 0, name: 'Começando', hint: 'Cada item marcado deixa suas finanças mais tranquilas.' },
  { min: 34, name: 'No caminho', hint: 'Boa base. Faltam poucos hábitos para ficar redondo.' },
  { min: 67, name: 'Quase lá', hint: 'Falta pouco para tudo ficar em dia.' },
  { min: 100, name: 'Tudo em dia', hint: 'Todos os hábitos em dia. Agora é manter.' },
];

/** Hábitos de saúde financeira calculados com os dados que o app já tem. */
function checks(d: Dashboard): Check[] {
  const months = d.spending.monthly.filter((m) => m.income > 0 || m.expenses > 0);
  const last = months.length > 1 ? months[months.length - 2] : months[months.length - 1];
  const rate = last && last.income > 0 ? (last.income - last.expenses) / last.income : null;
  const over = d.spending.byCategory.filter((c) => c.budget !== null && c.total > c.budget);
  const fees = d.spending.byCategory.find((c) => c.category === 'Tarifas e juros')?.total ?? 0;
  const targeted = d.allocation.filter((a) => a.targetPct !== null);
  const offTarget = targeted.filter((a) => Math.abs(a.pct - (a.targetPct ?? 0)) > 5);
  const has = (kind: string) => d.suggestions.some((s) => s.kind === kind);
  return [
    {
      icon: ShieldCheck, tone: 'blue', title: 'Reserva de emergência', done: !has('reserva'),
      detail: has('reserva') ? 'Ainda abaixo de 6 meses de gastos.' : 'Cobre seus imprevistos.',
    },
    {
      icon: PiggyBank, tone: 'gold', title: 'Poupar 20% da renda', done: rate !== null && rate >= 0.2,
      detail: rate === null ? 'Aparece depois do primeiro mês.' : `Você guardou ${pct(rate * 100)} em ${monthLabel(last!.month)}.`,
    },
    {
      icon: ListChecks, tone: 'gold', title: 'Gastos no orçamento', done: over.length === 0,
      detail: over.length === 0 ? 'Nenhuma categoria estourou.' : `${over.map((c) => c.category).join(', ')} passou do previsto.`,
    },
    {
      icon: Receipt, tone: 'gold', title: 'Zero tarifas e juros', done: fees === 0,
      detail: fees === 0 ? 'Nenhum real perdido com o banco este mês.' : `${brl(fees)} em tarifas e juros este mês.`,
    },
    {
      icon: ChartPie, tone: 'blue', title: 'Carteira na meta', done: targeted.length > 0 && offTarget.length === 0,
      detail: targeted.length === 0 ? 'Defina a alocação-alvo em Ajustes.' : offTarget.length === 0 ? 'Todas as classes a até 5 pontos da meta.' : `${offTarget.length} classe(s) fora da meta.`,
    },
    {
      icon: Building2, tone: 'navy', title: 'Dívidas sob controle', done: !has('divida'),
      detail: has('divida') ? 'Há dívida mais cara que a renda fixa.' : 'Nenhuma dívida mais cara que seus investimentos.',
    },
  ];
}

/** Conquistas: marcos de patrimônio, meses no azul e metas batidas. Mostra as que já vieram e a próxima de cada tipo. */
function achievements(d: Dashboard, streak: number): { title: string; detail: string; done: boolean }[] {
  const nw = d.netWorth.netWorth;
  const money = [50_000, 100_000, 250_000, 500_000, 1_000_000, 1_500_000, 2_000_000, 3_000_000, 5_000_000, 10_000_000];
  const name = (v: number) => (v >= 1_000_000 ? `${(v / 1_000_000).toLocaleString('pt-BR')} ${v < 2_000_000 ? 'milhão' : 'milhões'}` : `${v / 1000} mil`);
  const reached = money.filter((m) => nw >= m).slice(-2);
  const next = money.find((m) => nw < m);
  const months = [3, 6, 12];
  const run = months.filter((m) => streak >= m).slice(-1);
  const nextRun = months.find((m) => streak < m);
  const goals = (d.goals ?? []).filter((g) => goalProgress(g, d, todayBR()).done);
  return [
    ...reached.map((m) => ({ title: `Patrimônio de R$ ${name(m)}`, detail: 'Conquistado', done: true })),
    ...run.map((m) => ({ title: `${m} meses no azul`, detail: 'Conquistado', done: true })),
    ...goals.slice(0, 2).map((g) => ({ title: g.name, detail: 'Meta batida', done: true })),
    ...(next ? [{ title: `Patrimônio de R$ ${name(next)}`, detail: `Faltam ${brl(next - nw)}`, done: false }] : []),
    ...(nextRun ? [{ title: `${nextRun} meses no azul`, detail: `Faltam ${nextRun - streak}`, done: false }] : []),
  ];
}

function Ring({ value }: { value: number }) {
  const v = useCountUp(value, 1100);
  const r = 46;
  const c = 2 * Math.PI * r;
  return (
    <div className="ring">
      <svg viewBox="0 0 110 110" width="128" height="128" aria-hidden>
        <defs>
          <linearGradient id="ring-grad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="var(--blue-500)" />
            <stop offset="35%" stopColor="var(--purple-500)" />
            <stop offset="65%" stopColor="var(--pink-500)" />
            <stop offset="100%" stopColor="var(--yellow-500)" />
          </linearGradient>
        </defs>
        <circle cx="55" cy="55" r={r} fill="none" stroke="var(--grid)" strokeWidth="10" />
        <circle
          cx="55" cy="55" r={r} fill="none" stroke="url(#ring-grad)" strokeWidth="10" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - v / 100)} transform="rotate(-90 55 55)"
        />
      </svg>
      <div className="ring-center"><b>{Math.round(v)}</b><span>de 100</span></div>
    </div>
  );
}

export function Journey({ data }: { data: Dashboard }) {
  const list = checks(data);
  const done = list.filter((c) => c.done).length;
  const score = Math.round((done / list.length) * 100);
  const level = [...LEVELS].reverse().find((l) => score >= l.min)!;

  // Sequência de meses fechados com sobra (renda maior que gastos), contando do mais recente.
  const closed = data.spending.monthly.filter((m) => m.income > 0 || m.expenses > 0).slice(0, -1);
  let streak = 0;
  for (let i = closed.length - 1; i >= 0 && closed[i].income > closed[i].expenses; i--) streak++;
  const lastSix = closed.slice(-6);

  return (
    <div className="card journey">
      <div className="journey-head">
        <Ring value={score} />
        <div className="journey-level">
          <div className="muted">Saúde financeira</div>
          <div className="lvl">{level.name}</div>
          <div className="muted">{done} de {list.length} hábitos em dia. {level.hint}</div>
          <div className="streak">
            <Ic icon={Flame} tone="gold" size="sm" />
            <div>
              <div><b>{streak} {streak === 1 ? 'mês seguido' : 'meses seguidos'}</b> fechando no azul</div>
              <span className="months" aria-hidden>
                {lastSix.map((m) => (
                  <i key={m.month} className={m.income > m.expenses ? 'on' : ''} title={monthLabel(m.month)} />
                ))}
              </span>
            </div>
          </div>
        </div>
      </div>
      <div className="checks">
        {list.map((c) => (
          <div key={c.title} className={`check ${c.done ? 'done' : ''}`}>
            <Ic icon={c.icon} tone={c.done ? c.tone : 'muted'} size="sm" />
            <div>
              <div className="t">{c.title}</div>
              <div className="d">{c.detail}</div>
            </div>
            <span className="state" aria-label={c.done ? 'Em dia' : 'Pendente'}>
              {c.done ? <CircleCheck size={18} strokeWidth={2} /> : <Circle size={18} strokeWidth={1.8} />}
            </span>
          </div>
        ))}
      </div>
      <div className="trophies" aria-label="Conquistas">
        {achievements(data, streak).map((a) => (
          <div key={a.title} className={`trophy ${a.done ? 'done' : ''}`}>
            {a.done ? <Award size={18} strokeWidth={1.8} aria-hidden /> : <Lock size={16} strokeWidth={1.8} aria-hidden />}
            <span><b>{a.title}</b><small>{a.detail}</small></span>
          </div>
        ))}
      </div>
    </div>
  );
}
