import { useEffect, useMemo, useState } from 'react';
import { GlobalValuationToggle } from './Valuation';
import { Award, Briefcase, ChartArea, CircleCheck, Coins, Gauge, Gem, Lock, Medal, Repeat, Shield, Sparkles, Square, SquareCheck, Sun, Telescope, Trophy, Zap } from 'lucide-react';
import { Ic, type Tone } from './Ic';
import type { Dashboard } from '../../shared/types';
import { brl, pct } from '../api';
import { ProjectionChart, type ProjectionPoint } from './Charts';
import { Money } from './Money';
import { PortfolioGrowth } from './PortfolioGrowth';
import { Agenda } from './Agenda';
import { growthWithReinvestment } from '../../shared/history';

const SPREAD = 3; // faixa pessimista/otimista: taxa escolhida menos/mais 3 pontos
const MAX_YEARS = 50;
const THIS_YEAR = new Date().getFullYear();
const PRESETS = [
  { label: 'Conservador', rate: 8, icon: Shield },
  { label: 'Moderado', rate: 11, icon: Gauge },
  { label: 'Arrojado', rate: 14, icon: Zap },
];

/**
 * Saldo ano a ano, com aporte mensal. rateAt dá a taxa de cada ano: a carteira de hoje rende a taxa dela até os títulos
 * vencerem e, daí em diante, o CDI projetado.
 */
function simulate(start: number, monthly: number, rateAt: (year: number) => number, years: number) {
  const out = [{ total: start, contributed: start }];
  let total = start;
  let contributed = start;
  for (let y = 1; y <= years; y++) {
    const r = Math.pow(1 + rateAt(y) / 100, 1 / 12) - 1;
    for (let m = 0; m < 12; m++) {
      total = total * (1 + r) + monthly;
      contributed += monthly;
    }
    out.push({ total, contributed });
  }
  return out;
}

export function Projection({ data, sub }: { data: Dashboard; sub: string }) {
  if (sub === 'agenda') return <Agenda data={data} />;
  if (sub === 'aplicacoes') return <PerAsset data={data} />;
  return <Future data={data} />;
}

/** Cada aplicação de hoje pela própria taxa, sem aportes novos. */
function PerAsset({ data }: { data: Dashboard }) {
  const [years, setYears] = useState(10);
  const [real, setReal] = useState(true);
  if (!data.investments.length) return <div className="notice">Quando a carteira aparecer, a projeção de cada aplicação entra aqui.</div>;
  return (
    <div className="stack">
      <div className="chips">
        {[5, 10, 20, 30].map((y) => <button type="button" key={y} className="chip" aria-pressed={years === y} onClick={() => setYears(y)}>{y} anos</button>)}
        <button type="button" className="chip" aria-pressed={real} onClick={() => setReal(!real)}>{real ? <SquareCheck size={15} strokeWidth={2} /> : <Square size={15} strokeWidth={2} />} Em dinheiro de hoje</button>
      </div>
      <PortfolioGrowth data={data} years={years} inflation={real ? data.rates.ipca : null} />
    </div>
  );
}

function Future({ data }: { data: Dashboard }) {
  const inflation = data.rates.ipca;
  const realRate = (nominal: number, real: boolean) => (real ? ((1 + nominal / 100) / (1 + inflation / 100) - 1) * 100 : nominal);
  // Parte do patrimônio líquido de hoje (mesmo número do placar), sem os bens (imóvel, carro) e sem os financiamentos
  // deles: só o dinheiro que rende, já descontada a fatura do cartão.
  const loans = data.liabilities.reduce((s, l) => s + l.outstanding, 0);
  const start = Math.max(0, data.netWorth.netWorth - data.netWorth.property + loans);
  const recent = data.spending.monthly.filter((m) => m.income > 0 || m.expenses > 0).slice(-4, -1);
  const avgLeft = recent.length ? recent.reduce((t, m) => t + m.income - m.expenses, 0) / recent.length : 0;
  const avgExpenses = recent.length ? recent.reduce((t, m) => t + m.expenses, 0) / recent.length : data.spending.expenses;
  const suggestedMonthly = Math.max(0, Math.round(avgLeft / 100) * 100);

  const [monthly, setMonthly] = useState(suggestedMonthly || 1000);
  // Taxa média ponderada da carteira, pelas taxas contratadas (CDI e IPCA projetados) e pela rentabilidade de 12 meses dos fundos.
  // Mesma taxa da aba Carteira: vem da base única (taxa contratada na curva; a mercado, a que o preço de hoje dá até o vencimento).
  const known = (data.model?.positions ?? []).map((p) => ({ b: p.value, r: p.expectedRate })).filter((x) => x.r !== null);
  const knownSum = known.reduce((s, x) => s + x.b, 0);
  const carteiraRate = knownSum > 0 ? Math.round((known.reduce((s, x) => s + x.b * x.r!, 0) / knownSum) * 10) / 10 : null;
  const [rate, setRate] = useState(carteiraRate ?? 11);
  // Ao trocar entre a mercado e na curva, a taxa da carteira muda; o controle acompanha.
  useEffect(() => { if (carteiraRate !== null) setRate(carteiraRate); }, [carteiraRate]);
  const [years, setYears] = useState(20);
  const [real, setReal] = useState(true);
  // Quanto a carteira de hoje rende em cada ano, em relação à taxa de agora: cai (ou sobe) conforme os títulos vencem e viram CDI.
  const drift = useMemo(() => {
    const model = data.model;
    const list = (model?.positions ?? []).filter((p) => p.expectedRate !== null && p.value > 0);
    const at = (y: number) => list.reduce((s, p) => {
      const left = p.inv.dueDate && model ? Math.max(0, (Date.parse(p.inv.dueDate) - Date.parse(model.today)) / (365 * 86_400_000)) : null;
      return s + p.value * growthWithReinvestment(p.expectedRate!, left, y, data.rates.cdi);
    }, 0);
    const base = Array.from({ length: MAX_YEARS + 1 }, (_, y) => at(y));
    return Array.from({ length: MAX_YEARS + 1 }, (_, y) => (y > 0 && base[y - 1] > 0 && carteiraRate !== null ? (base[y] / base[y - 1] - 1) * 100 - carteiraRate : 0));
  }, [data.model, data.rates.cdi, carteiraRate]);
  const maxMonthly = Math.max(100_000, Math.ceil((suggestedMonthly * 3) / 10_000) * 10_000, Math.ceil(monthly / 10_000) * 10_000);

  const { points, full } = useMemo(() => {
    // Só a taxa "da carteira" segue os vencimentos; uma taxa escolhida à mão vale para todos os anos.
    const nominal = (y: number, extra = 0) => rate + extra + (rate === carteiraRate ? drift[y] : 0);
    const run = (extra: number, ys: number) => simulate(start, monthly, (y) => realRate(nominal(y, extra), real), ys);
    const base = run(0, MAX_YEARS);
    const low = run(-SPREAD, years);
    const high = run(SPREAD, years);
    const points: ProjectionPoint[] = base.slice(0, years + 1).map((b, y) => ({
      year: y,
      label: String(THIS_YEAR + y),
      contributed: Math.round(b.contributed),
      growth: Math.round(Math.max(0, b.total - b.contributed)),
      total: Math.round(b.total),
      low: Math.round(low[y].total),
      high: Math.round(high[y].total),
    }));
    return { points, full: base };
    // realRate só depende da inflação.
  }, [start, monthly, rate, years, real, inflation, drift, carteiraRate]);

  const end = points[points.length - 1];
  const yearOf = (pred: (p: { total: number; contributed: number }, i: number) => boolean) => {
    const i = full.findIndex(pred);
    return i < 0 ? null : i;
  };
  const monthlyRealRate = Math.pow(1 + realRate(rate === carteiraRate ? rate + drift[Math.min(years, MAX_YEARS)] : rate, true) / 100, 1 / 12) - 1;
  const freedom = avgExpenses > 0 && monthlyRealRate > 0 ? avgExpenses / monthlyRealRate : null;
  const milestones = [
    { icon: Medal, tone: 'blue' as Tone, title: 'Primeiros R$ 100 mil', target: 100_000, freedom: false },
    { icon: Award, tone: 'blue' as Tone, title: 'R$ 500 mil', target: 500_000, freedom: false },
    { icon: Gem, tone: 'gold' as Tone, title: 'O primeiro milhão', target: 1_000_000, freedom: false },
    ...(freedom ? [{ icon: Sun, tone: 'navy' as Tone, title: 'Rendimento paga seus gastos', target: freedom, freedom: true }] : []),
  ].map((m) => ({ ...m, year: start >= m.target ? 0 : yearOf((p) => p.total >= m.target) }));
  // Ano em que o rendimento do ano passa a ser maior que tudo o que você aporta no ano.
  const crossover = yearOf((p, i) => i > 0 && p.total - full[i - 1].total - monthly * 12 > monthly * 12);
  const goal = milestones.filter((m) => m.year !== null && m.year > 0 && m.year <= years).at(-1)?.target ?? null;
  const multiplier = end.contributed > 0 ? end.total / end.contributed : 1;

  return (
    <div className="stack">
      <div className="kpis">
        <div className="card tile hero">
          <div className="label"><Ic icon={Telescope} />Em {THIS_YEAR + years} você pode ter</div>
          <div className="value"><Money value={end.total} /></div>
          <div className="sub">Entre <b>{brl(end.low)}</b> e <b>{brl(end.high)}</b>, com 3 pontos a menos ou a mais de rendimento</div>
          <div className="sub">{real ? 'Em dinheiro de hoje, já descontada a inflação' : 'Em valores da época, sem descontar a inflação'}</div>
        </div>
        <div className="card tile">
          <div className="label"><Ic icon={Coins} tone="gold" />Você terá colocado</div>
          <div className="value"><Money value={end.contributed} /></div>
          <div className="sub">Começando de {brl(start)} e somando {brl(monthly)} por mês</div>
        </div>
        <div className="card tile">
          <div className="label"><Ic icon={Sparkles} tone="gold" />Os juros terão feito</div>
          <div className="value pos"><Money value={end.growth} /></div>
          <div className="sub">Cada real seu vira {multiplier.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} reais</div>
        </div>
      </div>

      <div className="card">
        <div className="card-head">
          <h2><Ic icon={ChartArea} tone="navy" size="sm" />Para onde seu dinheiro vai</h2>
          <GlobalValuationToggle />
        </div>
        <p className="muted" style={{ marginTop: -4 }}>
          Começa de {brl(start)} {(data.model?.mode === 'curva') ? 'com a renda fixa na curva (taxa contratada)' : 'a mercado (o que você receberia vendendo hoje)'}
          {carteiraRate !== null && `; a carteira rende ${pct(carteiraRate)} ao ano ${(data.model?.mode === 'curva') ? 'pelas taxas contratadas' : 'pelo preço de mercado até o vencimento'}`}.
        </p>
        <div className="proj-controls">
          <label>
            <span>
              Quanto você guarda por mês{' '}
              <input
                className="money-input" type="number" min={0} step={500} value={monthly} aria-label="Valor guardado por mês"
                onChange={(e) => setMonthly(Math.max(0, Number(e.target.value) || 0))}
              />
            </span>
            <input
              aria-label="Quanto você guarda por mês" type="range" min={0} max={maxMonthly} step={500} value={monthly}
              style={{ '--p': `${(monthly / maxMonthly) * 100}%` } as React.CSSProperties}
              onChange={(e) => setMonthly(Number(e.target.value))}
            />
            {suggestedMonthly > 0 && (
              <span className="muted">
                Sua sobra média nos últimos meses foi {brl(suggestedMonthly)}.{' '}
                {monthly !== suggestedMonthly && <button type="button" className="btn link" onClick={() => setMonthly(suggestedMonthly)}>Usar esse valor</button>}
              </span>
            )}
          </label>
          <label>
            <span>Rendimento ao ano <b>{pct(rate)}</b></span>
            <input
              aria-label="Rendimento ao ano" type="range" min={2} max={20} step={0.1} value={rate}
              style={{ '--p': `${((rate - 2) / 18) * 100}%` } as React.CSSProperties}
              onChange={(e) => setRate(Number(e.target.value))}
            />
            <span className="chips">
              {carteiraRate !== null && (
                <button type="button" className="chip" aria-pressed={rate === carteiraRate} onClick={() => setRate(carteiraRate)}><Briefcase size={14} strokeWidth={2} />Sua carteira</button>
              )}
              {PRESETS.map((p) => (
                <button type="button" key={p.rate} className="chip" aria-pressed={rate === p.rate} onClick={() => setRate(p.rate)}><p.icon size={14} strokeWidth={2} />{p.label}</button>
              ))}
            </span>
          </label>
          <label>
            <span>Horizonte <b>{years} anos</b></span>
            <span className="chips">
              {[5, 10, 20, 30].map((y) => (
                <button type="button" key={y} className="chip" aria-pressed={years === y} onClick={() => setYears(y)}>{y} anos</button>
              ))}
            </span>
            <span className="chips">
              <button type="button" className="chip" aria-pressed={real} onClick={() => setReal(!real)}>
                {real ? <SquareCheck size={15} strokeWidth={2} /> : <Square size={15} strokeWidth={2} />} Em dinheiro de hoje
              </button>
            </span>
          </label>
        </div>
        <ProjectionChart points={points} goal={goal} />
        <div className="legend">
          <span><i style={{ background: 'var(--series-1)' }} />Projeção</span>
          <span><i style={{ background: 'var(--series-1)', opacity: 0.35 }} />Faixa entre {pct(rate - SPREAD)} e {pct(rate + SPREAD)} ao ano</span>
          <span><i style={{ background: 'var(--series-2)' }} />O que você colocou</span>
        </div>
        {crossover !== null && crossover <= MAX_YEARS && (
          <p className="notice" style={{ marginTop: 14, marginBottom: 0 }}>
            <Ic icon={Repeat} tone="gold" size="sm" />
            <span>Em <b>{THIS_YEAR + crossover}</b>, os rendimentos de um ano passam a ser maiores do que tudo o que você guarda no ano. A partir daí, seu dinheiro
            trabalha mais do que você.</span>
          </p>
        )}
      </div>

      <div className="card">
        <h2><Ic icon={Trophy} tone="gold" size="sm" />Conquistas pelo caminho</h2>
        <div className="milestones">
          {milestones.map((m) => (
            <div key={m.title} className={`milestone ${m.year === null ? 'locked' : ''}`}>
              {m.year === null ? <Ic icon={Lock} tone="muted" /> : <Ic icon={m.year === 0 ? CircleCheck : m.icon} tone={m.year === 0 ? 'gold' : m.tone} />}
              <div className="t">{m.title}{m.freedom && ` (${brl(m.target)})`}</div>
              <div className="v">
                {m.year === 0 ? 'Já conquistado' : m.year === null ? `Mais de ${MAX_YEARS} anos` : `Em ${THIS_YEAR + m.year} · ${m.year} ${m.year === 1 ? 'ano' : 'anos'}`}
              </div>
            </div>
          ))}
        </div>
        <p className="muted" style={{ marginBottom: 0 }}>
          Projeção simples: parte do que você tem hoje em contas e investimentos ({brl(start)}), soma o aporte todo mês e aplica a taxa escolhida com juros
          compostos. {carteiraRate !== null && rate === carteiraRate && `Conforme os títulos vencem, o rendimento passa para o CDI projetado (${pct(data.rates.cdi)}). `}{real && `Descontamos ${pct(inflation)} de inflação ao ano para os valores ficarem comparáveis com hoje. `}
          A meta do rendimento considera viver de uma retirada igual ao rendimento real, para gastos de {brl(avgExpenses)} por mês. Não é promessa de rentabilidade.
        </p>
      </div>
    </div>
  );
}
