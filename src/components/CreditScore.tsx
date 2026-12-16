// Selo e ficha do score de risco de crédito. Só lê o que a base única (buildModel → credit-score) já calculou.
import type { Model, Position } from '../../shared/model';
import type { CreditView } from '../../shared/credit-score';
import { CREDIT_METHOD } from '../../shared/credit-score';
import { useEffect, useState } from 'react';
import { api, brl, dateBr } from '../api';
import type { CreditOverview } from '../../server/credit';

const pctBr = (x: number) => `${(x * 100).toFixed(x < 0.01 ? 2 : 1).replace('.', ',')}%`;
export const toneOf = (v: number) => (v >= 80 ? 'ok' : v >= 60 ? 'mid' : v >= 45 ? 'warn' : 'bad');
/** O que a tela mostra é o RISCO: 0 = mais seguro (Tesouro), 100 = mais arriscado (calote). É 100 menos a nota de solidez. */
export const riskOf = (score: number) => 100 - score;
export const RISK_SCALE = 'Risco de 0 a 100: quanto menor, mais seguro (0 = Tesouro); quanto maior, mais arriscado (100 = calote).';

export function CreditBadge({ p }: { p: Position }) {
  const c = p.credit;
  if (!c) return null;
  if (c.value === null) return <span className="credit-badge none" title={c.reason}>risco ?</span>;
  const est = c.method === 'mercado';
  return (
    <span className={`credit-badge ${toneOf(c.value)}`} title={`${c.issuerName}: ${c.label}${est ? ' (estimado só pela taxa, emissor na fila de análise)' : ''}. Chance de calote em 1 ano ≈ ${pctBr(c.pd)}.`}>
      risco {riskOf(c.value)}{est ? '*' : ''}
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
        <p>Sem nota de risco: {c.reason}</p>
      </section>
    );
  const v = c as CreditView;
  return (
    <section>
      <h4>Risco de crédito · {v.issuerName}{v.method === 'mercado' ? ' · estimado pela taxa' : ''}</h4>
      <div className="credit-head">
        <span className={`credit-score-big ${toneOf(v.value)}`}>{riskOf(v.value)}</span>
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
      <p className="muted">{RISK_SCALE} {CREDIT_METHOD.text} Pesquisa de {dateBr(v.asOf)}.</p>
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
    c.from === null ? `entrou com risco ${c.to === null ? '?' : riskOf(c.to)}` : c.to === null ? `risco ${riskOf(c.from)} → sem nota` : `risco ${riskOf(c.from)} → ${riskOf(c.to)}`;
  return (
    <div className="card credit-watch">
      <h3>Risco de crédito: mudanças e fila de análise</h3>
      <p className="muted">
        Roda sozinho a cada importação (radar de produtos e sincronização da carteira). Última rodada {dateBr(o.lastRun.date)}: {o.lastRun.researched} emissores com pesquisa,{' '}
        {o.lastRun.estimated} estimados pela taxa (marcados com *), {o.lastRun.queued} na fila de análise.
      </p>
      {o.changes.length > 0 ? (
        <ul className="credit-changes">
          {o.changes.slice(0, 12).map((c) => (
            <li key={c.key + c.date}>
              <span className={c.to !== null && c.from !== null && c.to < c.from ? 'neg' : 'pos'} title={c.to !== null && c.from !== null && c.to < c.from ? 'ficou mais arriscado' : 'ficou mais seguro'}>{arrow(c)}</span> {c.name}
              {c.inPortfolio && <b> · na carteira</b>} <small className="muted">({dateBr(c.date)}{c.method === 'mercado' ? ', estimado' : ''})</small>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">Nenhuma nota mudou nos últimos 30 dias.</p>
      )}
      {mine.length > 0 && (
        <p>
          <b>Na sua carteira sem pesquisa ainda:</b> {mine.map((q) => `${q.name}${q.estimate !== null ? ` (risco ${riskOf(q.estimate)}*)` : ''}`).join(' · ')}
        </p>
      )}
      <button className="btn link" onClick={() => setOpen(!open)}>{open ? 'Esconder a fila' : `Ver a fila de análise (${o.queue.length})`}</button>
      {open && (
        <ol className="credit-queue">
          {o.queue.slice(0, 60).map((q) => (
            <li key={q.key}>
              {q.name} <small className="muted">{q.offers > 0 ? `${q.offers} ofertas` : ''}{q.estimate !== null ? ` · risco estimado ${riskOf(q.estimate)}` : ' · sem taxa'} · desde {dateBr(q.firstSeen)}</small>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

/** Cada emissor de crédito privado da carteira com o score ao lado: o que André olha primeiro. */
export function CreditByIssuer({ model }: { model: Model }) {
  const groups = new Map<string, { name: string; value: number | null; label: string; est: boolean; pd: number | null; total: number; n: number; overFgc: boolean; reason?: string }>();
  for (const p of model.positions) {
    const c = p.credit;
    if (!c) continue;
    const key = c.value === null ? `?:${p.inv.name}` : c.issuerId;
    if (c.value !== null && c.issuerId === 'tesouro') continue;
    const g = groups.get(key) ?? (c.value === null
      ? { name: p.inv.name, value: null, label: 'sem nota', est: false, pd: null, total: 0, n: 0, overFgc: false, reason: c.reason }
      : { name: c.issuerName, value: c.value, label: c.label, est: c.method === 'mercado', pd: c.pd, total: 0, n: 0, overFgc: false });
    g.total += p.value;
    g.n += 1;
    g.overFgc ||= !!p.fgc?.overLimit;
    groups.set(key, g);
  }
  const list = [...groups.values()].sort((a, b) => (a.value ?? 999) - (b.value ?? 999) || b.total - a.total);
  if (!list.length) return null;
  return (
    <div className="card credit-issuers">
      <h2>Risco de crédito dos emissores</h2>
      <p className="muted">Cada empresa ou banco que te deve dinheiro na carteira, do mais arriscado para o mais seguro. {RISK_SCALE} Atualiza sozinho a cada importação. * = estimado só pela taxa.</p>
      <table className="table">
        <thead>
          <tr><th>Risco</th><th>Emissor</th><th className="num">Você tem</th><th className="hide-sm">Chance de calote em 1 ano</th></tr>
        </thead>
        <tbody>
          {list.map((g) => (
            <tr key={g.name}>
              <td>
                {g.value === null
                  ? <span className="credit-badge none" title={g.reason}>?</span>
                  : <span className={`credit-badge ${toneOf(g.value)}`}>{riskOf(g.value)}{g.est ? '*' : ''}</span>}
              </td>
              <td>
                {g.name}
                <div className="muted">{g.value === null ? g.reason : g.label}{g.n > 1 ? ` · ${g.n} papéis` : ''}{g.overFgc ? ' · acima do limite do FGC' : ''}</div>
              </td>
              <td className="num">{brl(g.total)}</td>
              <td className="hide-sm">{g.pd !== null ? pctBr(g.pd) : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
