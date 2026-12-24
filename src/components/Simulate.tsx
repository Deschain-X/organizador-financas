import { useMemo, useState } from 'react';
import { Scale, Target, Zap } from 'lucide-react';
import type { Dashboard } from '../../shared/types';
import { concentration } from '../../shared/concentration';
import { shock } from '../../shared/shock';
import { maturityProjection } from '../../shared/history';
import { api, brl, pct, usd } from '../api';
import { navigate } from '../nav';
import { Ic } from './Ic';
import { CardTable, SaveForm } from './Kit';

const signed = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${brl(Math.abs(v))}`;
const num = (v: number) => `${v > 0 ? '+' : ''}${v.toLocaleString('pt-BR')}`;

export function Simulate({ data }: { data: Dashboard }) {
  if (!data.investments.length) return <div className="notice">Quando a carteira aparecer, os simuladores entram aqui.</div>;
  return (
    <div className="stack">
      <Shock data={data} />
      <HoldOrSell data={data} />
      <NextContribution data={data} />
    </div>
  );
}

function Shock({ data }: { data: Dashboard }) {
  const model = data.model!;
  const [rates, setRates] = useState(1);
  const [dollar, setDollar] = useState(-10);
  const [debtor, setDebtor] = useState('');
  const debtors = useMemo(() => concentration(model).debtors, [model]);
  const r = useMemo(() => shock(model, { rates, dollar, debtor: debtor || null }), [model, rates, dollar, debtor]);
  const diff = r.after - r.before;
  const who = debtors.find((d) => d.key === debtor);
  const range = (v: number, min: number, max: number) => ({ '--p': `${((v - min) / (max - min)) * 100}%` }) as React.CSSProperties;
  return (
    <div className="card">
      <h2><Ic icon={Zap} tone="gold" size="sm" />E se o cenário mudar?</h2>
      <p className="muted" style={{ marginTop: 0 }}>Mexa nos três controles e veja quanto a carteira valeria a mercado no dia seguinte. É uma conta, não uma previsão.</p>
      <div className="proj-controls">
        <label>
          <span>Juros de longo prazo <b>{num(rates)} {Math.abs(rates) === 1 ? 'ponto' : 'pontos'}</b></span>
          <input type="range" min={-3} max={3} step={0.5} value={rates} style={range(rates, -3, 3)} onChange={(e) => setRates(Number(e.target.value))} />
          <span className="muted">Muda o preço dos prefixados e dos IPCA+. CDI e Selic não mudam de preço.</span>
        </label>
        <label>
          <span>Dólar <b>{num(dollar)}%</b></span>
          <input type="range" min={-30} max={30} step={5} value={dollar} style={range(dollar, -30, 30)} onChange={(e) => setDollar(Number(e.target.value))} />
          <span className="muted">Só na conta internacional, em dólar.</span>
        </label>
        <label>
          <span>Um devedor deixa de pagar</span>
          <select value={debtor} onChange={(e) => setDebtor(e.target.value)}>
            <option value="">Nenhum</option>
            {debtors.map((d) => <option key={d.key} value={d.key}>{d.name} ({brl(d.value)})</option>)}
          </select>
          <span className="muted">Pior caso: perde tudo, menos o que o FGC devolve.</span>
        </label>
      </div>
      <div className="grid" aria-live="polite">
        <div className="mini-stat"><span className="label">Carteira hoje</span><b>{brl(r.before)}</b><span className="muted">a mercado</span></div>
        <div className="mini-stat"><span className="label">Depois do choque</span><b>{brl(r.after)}</b><span className={diff < 0 ? 'neg' : 'pos'}>{signed(diff)} ({num(Math.round((diff / Math.max(1, r.before)) * 1000) / 10)}%)</span></div>
        <div className="mini-stat">
          <span className="label">De onde vem</span>
          <span>Juros <b className="inline-b">{signed(r.rates)}</b></span>
          <span>Dólar <b className="inline-b">{signed(r.dollar)}</b></span>
          {who && <span>{who.name} <b className="inline-b">{signed(r.credit)}</b></span>}
        </div>
      </div>
      {who && r.fgcPays > 0 && <p className="muted">O FGC devolveria {brl(r.fgcPays)} (até R$ 250 mil por CPF em cada banco), em geral semanas depois.</p>}
      {r.items.length > 0 && (
        <details className="more">
          <summary>O que mais muda ({r.items.length})</summary>
          <CardTable>
            <thead><tr><th>Aplicação</th><th className="num">Efeito</th></tr></thead>
            <tbody>{[...r.items].sort((a, b) => Math.abs(b.effect) - Math.abs(a.effect)).slice(0, 12).map((i) => <tr key={i.id}><td>{i.name}</td><td className={`num ${i.effect < 0 ? 'neg' : 'pos'}`}>{signed(i.effect)}</td></tr>)}</tbody>
          </CardTable>
        </details>
      )}
      <p className="muted">Quem leva os prefixados e IPCA+ até o vencimento recebe a taxa contratada: a queda por juros só vira perda se vender antes. Fundos ficam de fora do choque de juros, porque o app não vê o que há dentro deles.</p>
    </div>
  );
}

/** Renda fixa e bonds: vender hoje contra manter até o vencimento. */
function HoldOrSell({ data }: { data: Dashboard }) {
  const model = data.model!;
  const rows = data.investments.map((i) => ({ i, p: maturityProjection(i, model.today, data.rates), today: model.byId.get(i.id)?.market ?? i.balance }));
  const fixed = rows.filter((r) => r.i.assetClass === 'Renda fixa' || r.i.assetClass === 'Tesouro Direto');
  const known = fixed.filter((r) => r.p && !model.byId.get(r.i.id)?.matured);
  const bonds = rows.filter((r) => r.i.currency === 'USD' && r.p);
  const sum = (l: typeof rows, f: (r: (typeof rows)[number]) => number) => l.reduce((s, r) => s + f(r), 0);
  const now = sum(known, (r) => r.today);
  const net = sum(known, (r) => r.p!.net);
  const gross = sum(known, (r) => r.p!.gross);
  const bNow = sum(bonds, (r) => r.today);
  const bEnd = sum(bonds, (r) => r.p!.gross);
  const fx = bonds[0]?.i.fxRate;
  const dollars = (v: number) => (fx ? usd(v / fx, 0) : '');
  const missing = fixed.length - known.length;
  if (!known.length && !bonds.length) return null;
  const tile = (label: string, value: string, sub: string) => <div className="mini-stat"><span className="label">{label}</span><b>{value}</b><span className="muted">{sub}</span></div>;
  return (
    <div className="card">
      <h2><Ic icon={Scale} tone="gold" size="sm" />Renda fixa: vender hoje ou manter até o vencimento</h2>
      <div className="grid">
        {tile('Valor de mercado hoje', brl(now), 'quanto recebe vendendo agora')}
        {tile('No vencimento, líquido de IR', brl(net), `bruto ${brl(gross)}`)}
        {tile('A mais mantendo até o fim', brl(net - now), 'somando todos os vencimentos')}
      </div>
      {bonds.length > 0 && (
        <div className="grid" style={{ marginTop: 12 }}>
          {tile('Bonds no exterior hoje', brl(bNow), `${dollars(bNow)} · ${bonds.length} bonds`)}
          {tile('No vencimento (estimativa, bruto)', brl(bEnd), `${dollars(bEnd)}, ao dólar de hoje`)}
          {tile('A mais mantendo até o fim', brl(bEnd - bNow), dollars(bEnd - bNow))}
        </div>
      )}
      <p className="muted">
        {known.length} títulos projetados com CDI de {pct(data.rates.cdi)} e IPCA de {pct(data.rates.ipca)} ao ano (<button className="btn link" onClick={() => navigate({ tab: 'settings', sub: 'metas' })}>mude em Ajustes</button>).
        {missing > 0 && ` ${missing} ${missing === 1 ? 'título ficou' : 'títulos ficaram'} de fora por já ter vencido ou não ter taxa ou vencimento informados.`}{' '}
        IR pela tabela regressiva. CRI, CRA, LCI e LCA emitidos até 31/12/2026 são isentos; os emitidos a partir de 2027 pagam 5% (Lei 15.588/2026).
        Quando o título já pagou juros ou amortizou parte do principal, a projeção parte do valor de hoje.
        {bonds.length > 0 && ' Bonds: saldo de hoje crescendo pela rentabilidade mínima, em reais ao dólar de hoje e sem o IR de 15% sobre o ganho (Lei 14.754).'}
      </p>
    </div>
  );
}

function NextContribution({ data }: { data: Dashboard }) {
  const [split, setSplit] = useState<Record<string, number> | null>(null);
  const hasTargets = data.allocation.some((r) => r.targetPct !== null);
  return (
    <div className="card">
      <h2><Ic icon={Target} size="sm" />Aporte pela sua meta de alocação</h2>
      {!hasTargets ? (
        <p className="muted">Com a alocação-alvo definida, o app divide um aporte entre as classes que estão abaixo dela. <button className="btn link" onClick={() => navigate({ tab: 'settings', sub: 'metas' })}>Definir a alocação-alvo</button></p>
      ) : (
        <>
          <SaveForm label="Calcular" save={async (v) => { setSplit(await api.contribution(Number(v.amount))); return 'Calculado.'; }}>
            <label>Valor do aporte (R$)<input type="number" name="amount" min="1" step="any" required /></label>
          </SaveForm>
          {split && (
            <table style={{ marginTop: 12 }}>
              <tbody>
                {Object.keys(split).length === 0
                  ? <tr><td className="muted">A carteira já está na meta.</td></tr>
                  : Object.entries(split).sort((a, b) => b[1] - a[1]).map(([c, v]) => <tr key={c}><td>{c}</td><td className="num">{brl(v)}</td></tr>)}
              </tbody>
            </table>
          )}
          <p className="muted">A conta só distribui o valor entre as classes abaixo dos percentuais que você definiu, sem vender nada.</p>
        </>
      )}
    </div>
  );
}
