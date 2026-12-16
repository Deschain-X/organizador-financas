// Selo e ficha do score de risco de crédito. Só lê o que a base única (buildModel → credit-score) já calculou.
import type { Position } from '../../shared/model';
import type { CreditView } from '../../shared/credit-score';
import { CREDIT_METHOD } from '../../shared/credit-score';
import { useEffect, useState } from 'react';
import { api, brl, dateBr } from '../api';
import type { CreditOverview } from '../../server/credit';

const pctBr = (x: number) => `${(x * 100).toFixed(x < 0.01 ? 2 : 1).replace('.', ',')}%`;
export const toneOf = (v: number) => (v >= 80 ? 'ok' : v >= 60 ? 'mid' : v >= 45 ? 'warn' : 'bad');

export function CreditBadge({ p }: { p: Position }) {
  const c = p.credit;
  if (!c) return null;
  if (c.value === null) return <span className="credit-badge none" title={c.reason}>score ?</span>;
  const est = c.method === 'mercado';
  return (
    <span className={`credit-badge ${toneOf(c.value)}`} title={`${c.issuerName}: ${c.label}${est ? ' (estimado só pela taxa, emissor na fila de análise)' : ''}. Chance de calote em 1 ano ≈ ${pctBr(c.pd)}.`}>
      score {c.value}{est ? '*' : ''}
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
      <h4>Risco de crédito · {v.issuerName}{v.method === 'mercado' ? ' · estimado pela taxa' : ''}</h4>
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

/** Painel da máquina do score: o que mudou desde as últimas importações e quem ainda espera pesquisa. */
export function CreditWatch() {
  const [o, setO] = useState<CreditOverview | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    api.credit().then(setO).catch(() => setO(null));
  }, []);
  if (!o?.lastRun) return null;
  const mine = o.queue.filter((q) => q.inPortfolio);
  const arrow = (c: CreditOverview['changes'][number]) =>
    c.from === null ? `entrou com ${c.to ?? '?'}` : c.to === null ? `${c.from} → sem nota` : `${c.from} → ${c.to}`;
  return (
    <div className="card credit-watch">
      <h3>Score de crédito: mudanças e fila de análise</h3>
      <p className="muted">
        Roda sozinho a cada importação (radar de produtos e sincronização da carteira). Última rodada {dateBr(o.lastRun.date)}: {o.lastRun.researched} emissores com pesquisa,{' '}
        {o.lastRun.estimated} estimados pela taxa (marcados com *), {o.lastRun.queued} na fila de análise.
      </p>
      {o.changes.length > 0 ? (
        <ul className="credit-changes">
          {o.changes.slice(0, 12).map((c) => (
            <li key={c.key + c.date}>
              <span className={c.to !== null && c.from !== null && c.to < c.from ? 'neg' : 'pos'}>{arrow(c)}</span> {c.name}
              {c.inPortfolio && <b> · na carteira</b>} <small className="muted">({dateBr(c.date)}{c.method === 'mercado' ? ', estimado' : ''})</small>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">Nenhuma nota mudou nos últimos 30 dias.</p>
      )}
      {mine.length > 0 && (
        <p>
          <b>Na sua carteira sem pesquisa ainda:</b> {mine.map((q) => `${q.name}${q.estimate !== null ? ` (${q.estimate}*)` : ''}`).join(' · ')}
        </p>
      )}
      <button className="btn link" onClick={() => setOpen(!open)}>{open ? 'Esconder a fila' : `Ver a fila de análise (${o.queue.length})`}</button>
      {open && (
        <ol className="credit-queue">
          {o.queue.slice(0, 60).map((q) => (
            <li key={q.key}>
              {q.name} <small className="muted">{q.offers > 0 ? `${q.offers} ofertas` : ''}{q.estimate !== null ? ` · estimado ${q.estimate}` : ' · sem taxa'} · desde {dateBr(q.firstSeen)}</small>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
