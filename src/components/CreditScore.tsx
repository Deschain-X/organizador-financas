// Selo e ficha do score de risco de crédito. Só lê o que a base única (buildModel → credit-score) já calculou.
import type { Position } from '../../shared/model';
import type { CreditView } from '../../shared/credit-score';
import { CREDIT_METHOD } from '../../shared/credit-score';
import { brl, dateBr } from '../api';

const pctBr = (x: number) => `${(x * 100).toFixed(x < 0.01 ? 2 : 1).replace('.', ',')}%`;
export const toneOf = (v: number) => (v >= 80 ? 'ok' : v >= 60 ? 'mid' : v >= 45 ? 'warn' : 'bad');

export function CreditBadge({ p }: { p: Position }) {
  const c = p.credit;
  if (!c) return null;
  if (c.value === null) return <span className="credit-badge none" title={c.reason}>score ?</span>;
  return (
    <span className={`credit-badge ${toneOf(c.value)}`} title={`${c.issuerName}: ${c.label}. Chance de calote em 1 ano ≈ ${pctBr(c.pd)}.`}>
      score {c.value}
    </span>
  );
}

export function CreditSection({ p }: { p: Position }) {
  const c = p.credit;
  if (!c) return null;
  if (c.value === null)
    return (
      <section>
        <h4>Risco de crédito</h4>
        <p>Sem score: {c.reason}</p>
      </section>
    );
  const v = c as CreditView;
  return (
    <section>
      <h4>Risco de crédito · {v.issuerName}</h4>
      <div className="credit-head">
        <span className={`credit-score-big ${toneOf(v.value)}`}>{v.value}</span>
        <span>
          <b>{v.label}</b>
          <small>
            Chance de calote em 1 ano ≈ {pctBr(v.pd)}
            {v.pdToMaturity !== null && ` · até o vencimento ≈ ${pctBr(v.pdToMaturity)}`} · confiança {v.confidence}
          </small>
        </span>
      </div>
      <dl>
        <div><dt>Ratings</dt><dd>{v.ratingBasis}</dd></div>
        {v.marketBasis && <div><dt>O que o mercado cobra</dt><dd>{v.marketBasis}</dd></div>}
        {p.fgc && (
          <div>
            <dt>FGC neste banco</dt>
            <dd className={p.fgc.overLimit ? 'neg' : ''}>
              {brl(p.fgc.issuerTotal)} somados{p.fgc.overLimit ? `; ${brl(p.fgc.issuerTotal - 250_000)} acima do limite de R$ 250 mil` : ', dentro do limite de R$ 250 mil'}
            </dd>
          </div>
        )}
      </dl>
      {v.flags.length > 0 && <ul className="report-news">{v.flags.map((f) => <li key={f}>{f}</li>)}</ul>}
      {v.sources.length > 0 && (
        <p className="muted credit-sources">
          Fontes: {v.sources.map((s, k) => <span key={s.url}>{k > 0 && ' · '}<a href={s.url} target="_blank" rel="noreferrer">{s.title}</a></span>)}
        </p>
      )}
      <p className="muted">{CREDIT_METHOD.text} Pesquisa de {dateBr(v.asOf)}.</p>
    </section>
  );
}
