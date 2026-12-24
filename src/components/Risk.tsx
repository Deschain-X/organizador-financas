import { useMemo, useState } from 'react';
import { ChevronDown, Droplets, Factory, Users } from 'lucide-react';
import type { Dashboard } from '../../shared/types';
import { concentration, type ShareRow } from '../../shared/concentration';
import { liquidityLadder } from '../../shared/liquidity';
import { brl, pct } from '../api';
import { Ic } from './Ic';
import { CreditByIssuer, CreditWatch } from './CreditScore';
import { GlobalValuationToggle } from './Valuation';

/** Linhas com barra proporcional; tocar abre o que está dentro de cada uma. */
function Shares({ rows, first = 8 }: { rows: ShareRow[]; first?: number }) {
  const [open, setOpen] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const max = Math.max(1, ...rows.map((r) => r.pct));
  return (
    <>
      <div className="share-list">
        {(all ? rows : rows.slice(0, first)).map((r) => (
          <div key={r.key} className="share-item">
            <button aria-expanded={open === r.key} onClick={() => setOpen(open === r.key ? null : r.key)}>
              <span className="sh-name"><b>{r.name}</b><small>{r.sector ? `${r.sector} · ` : ''}{r.count} {r.count === 1 ? 'aplicação' : 'aplicações'}</small></span>
              <span className="sh-num"><b>{pct(r.pct)}</b><small>{brl(r.value)}</small></span>
              <ChevronDown size={16} className="class-chev" />
              <span className="sh-bar"><i style={{ width: `${Math.max(1.5, (r.pct / max) * 100)}%` }} /></span>
            </button>
            {open === r.key && <p className="muted">{r.items.join(' · ')}</p>}
          </div>
        ))}
      </div>
      {rows.length > first && <button className="btn link" onClick={() => setAll(!all)}>{all ? 'Mostrar menos' : `Ver todos (${rows.length})`}</button>}
    </>
  );
}

/** De quem a carteira depende (devedor e setor), em quanto tempo vira dinheiro e o risco de cada produto. */
export function Risk({ data }: { data: Dashboard }) {
  const model = data.model!;
  const c = useMemo(() => concentration(model), [model]);
  const ladder = useMemo(() => liquidityLadder(model, data.netWorth.cash), [model, data.netWorth.cash]);
  const [step, setStep] = useState<string | null>(null);
  if (!model.positions.length) return <div className="notice">Quando a carteira aparecer, a concentração, a liquidez e o risco entram aqui.</div>;
  const total = ladder.reduce((s, r) => s + r.total, 0);

  return (
    <div className="stack">
      <div className="card">
        <div className="card-head">
          <h2><Ic icon={Droplets} size="sm" />Em quanto tempo vira dinheiro</h2>
          <GlobalValuationToggle />
        </div>
        <p className="muted" style={{ marginTop: 0 }}>Os {brl(total)} em conta e aplicados, pelo prazo de resgate ou vencimento. Toque num degrau para ver o que está nele.</p>
        <div className="ladder">
          {ladder.map((r, i) => (
            <button key={r.id} className="ladder-step" aria-expanded={step === r.id} style={{ '--c': `var(--class-${i + 1})` } as React.CSSProperties} onClick={() => setStep(step === r.id ? null : r.id)}>
              <b>{r.label}</b>
              <b>{brl(r.total)}</b>
              <span className="muted">{pct(r.pct)} · somando até aqui {brl(r.cumulative)}</span>
              <span className="sh-bar"><i style={{ width: `${Math.max(1, r.pct)}%` }} /></span>
            </button>
          ))}
        </div>
        {step && (
          <ul className="ladder-items">
            {ladder.find((r) => r.id === step)!.items.map((i) => <li key={i.id}><span><b>{i.name}</b><small className="muted">{i.why}</small></span><b>{brl(i.value)}</b></li>)}
            {ladder.find((r) => r.id === step)!.items.length === 0 && <li className="muted">Nada neste prazo.</li>}
          </ul>
        )}
        <p className="muted">Vender um título antes do vencimento pode ser possível, mas o preço depende do mercado; por isso ele conta no degrau do vencimento. Quando o banco não informa a liquidez, o prazo é o do vencimento ou da ficha do fundo.</p>
      </div>

      <div className="grid two">
        <div className="card">
          <h2><Ic icon={Users} tone="gold" size="sm" />De quem você depende</h2>
          <p className="muted" style={{ marginTop: 0 }}>Os 5 maiores devedores somam {pct(c.top5)} da carteira. Em CRI e CRA conta quem paga a dívida, não a securitizadora.</p>
          <Shares rows={c.debtors} />
        </div>
        <div className="card">
          <h2><Ic icon={Factory} tone="blue" size="sm" />Por setor</h2>
          <p className="muted" style={{ marginTop: 0 }}>Empresas do mesmo setor costumam sofrer juntas. Fundos entram no setor do fundo, sem abrir o que há dentro.</p>
          <Shares rows={c.sectors} />
        </div>
      </div>

      <CreditByIssuer model={model} />
      <CreditWatch />
    </div>
  );
}
