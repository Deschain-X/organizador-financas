// Selo e ficha do score de risco de crédito. Só lê o que a base única (buildModel → credit-score) já calculou.
import { CardTable } from './Kit';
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
export const RISK_SCALE = 'Risco do produto de 0 a 100, a mesma régua para tudo: quanto menor, mais seguro (0 = Tesouro; CDB, LCA e LCI dentro do FGC ≈ 5); quanto maior, mais arriscado (100 = calote).';
const toneRisk = (r: number) => toneOf(100 - r);

export function CreditBadge({ p }: { p: Position }) {
  const c = p.credit;
  if (!c) return null;
  if (c.value === null) return <span className="credit-badge none" title={c.reason}>risco ?</span>;
  const est = c.method === 'mercado';
  const r = p.risk ?? { risk: riskOf(c.value), issuerRisk: riskOf(c.value), covered: null };
  const fgcText = r.covered !== null ? ` Com FGC: ${r.covered >= 1 ? 'todo o valor coberto' : `${Math.round(r.covered * 100)}% coberto`}; o banco sozinho tem risco ${r.issuerRisk}.` : '';
  return (
    <span className={`credit-badge ${toneRisk(r.risk)}`} title={`${c.issuerName}: ${c.label}${est ? ' (estimado só pela taxa, emissor na fila de análise)' : ''}.${fgcText}`}>
      risco {r.risk}{est ? '*' : ''}{r.covered !== null ? ' · FGC' : ''}{p.inv.dueDate ? ` · até ${dateBr(p.inv.dueDate)}` : ''}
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
  const r = p.risk ?? { risk: riskOf(v.value), issuerRisk: riskOf(v.value), covered: null, pd: v.pd };
  return (
    <section>
      <h4>Risco do produto · {v.issuerName}{v.method === 'mercado' ? ' · estimado pela taxa' : ''}</h4>
      <div className="credit-head">
        <span className={`credit-score-big ${toneRisk(r.risk)}`}>{r.risk}</span>
        <span>
          <b>{r.covered !== null ? (r.covered >= 1 ? 'Coberto pelo FGC' : `FGC cobre ${Math.round(r.covered * 100)}% do que você tem neste banco`) : v.label}</b>
          <small>
            {r.covered !== null && `Banco sozinho: risco ${r.issuerRisk} (${v.label.toLowerCase()}). `}
            {p.inv.dueDate ? `Vence em ${dateBr(p.inv.dueDate)}. ` : ''}
            Chance de calote do {v.kind === 'banco' ? 'banco' : 'emissor'} em 1 ano ≈ {pctBr(v.pd)}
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

/** Régua única: todo produto de renda fixa e crédito da carteira lado a lado pelo risco do produto (FGC incluído). */
export function CreditByIssuer({ model }: { model: Model }) {
  type G = { name: string; kind: string; risk: number | null; issuerRisk: number | null; pdSum: number; label: string; est: boolean; total: number; n: number; covered: number | null; fgcTotal: number; reason?: string; dues: string[] };
  const groups = new Map<string, G>();
  for (const p of model.positions) {
    const c = p.credit;
    if (!c) continue;
    const v = c.value === null ? null : (c as CreditView);
    const fgc = !!p.fgc;
    const key = v ? `${v.issuerId}|${fgc ? 'fgc' : 'sem'}` : `?:${p.inv.name}`;
    const g = groups.get(key) ?? {
      name: v ? v.issuerName : p.inv.name,
      kind: !v ? '' : v.kind === 'soberano' ? 'Tesouro' : fgc ? 'Banco · com FGC' : v.kind === 'banco' ? 'Banco · sem FGC' : v.kind === 'fundo' ? 'Fundo de crédito' : v.kind === 'plataforma' ? 'Crowdfunding' : 'Empresa · sem FGC',
      risk: null, issuerRisk: v ? riskOf(v.value) : null, pdSum: 0, label: v ? v.label : 'sem nota', est: v?.method === 'mercado',
      total: 0, n: 0, covered: null, fgcTotal: 0, reason: v ? undefined : (c as { reason: string }).reason, dues: [],
    };
    g.total += p.value;
    g.n += 1;
    if (p.inv.dueDate) g.dues.push(p.inv.dueDate);
    if (p.risk) {
      g.pdSum += p.risk.pd * p.value;
      g.risk = Math.max(g.risk ?? 0, p.risk.risk);
      g.covered = p.risk.covered;
      g.fgcTotal = p.fgc?.issuerTotal ?? 0;
    }
    groups.set(key, g);
  }
  const list = [...groups.values()].sort((a, b) => (b.risk ?? -1) - (a.risk ?? -1) || b.total - a.total);
  if (!list.length) return null;
  const fgcAll = list.filter((g) => g.covered !== null).reduce((s, g) => s + Math.min(g.fgcTotal, 250_000), 0);
  return (
    <div className="card credit-issuers">
      <h2>Risco de cada produto, na mesma régua</h2>
      <p className="muted">Tudo o que você tem em renda fixa e crédito comparado entre si, do mais arriscado para o mais seguro. {RISK_SCALE} * = estimado só pela taxa. Atualiza sozinho a cada importação.</p>
      {fgcAll > 1_000_000 && <p className="neg">Você tem {brl(fgcAll)} cobertos pelo FGC somando todos os bancos: o FGC paga no máximo R$ 1 milhão por CPF a cada 4 anos se vários bancos quebrarem.</p>}
      <CardTable className="table">
        <thead>
          <tr><th>Risco</th><th>Produto / emissor</th><th>Vence</th><th className="num">Você tem</th><th className="hide-sm">Emissor sozinho</th></tr>
        </thead>
        <tbody>
          {list.map((g) => (
            <tr key={g.name + g.kind}>
              <td>
                {g.risk === null
                  ? <span className="credit-badge none" title={g.reason}>?</span>
                  : <span className={`credit-badge ${toneRisk(g.risk)}`}>{g.risk}{g.est ? '*' : ''}</span>}
              </td>
              <td>
                {g.name}
                <div className="muted">
                  {g.risk === null ? g.reason : g.kind}
                  {g.covered !== null && (g.covered >= 1 ? ' · todo o valor coberto' : ` · ${brl(g.fgcTotal - 250_000)} acima do limite do FGC`)}
                  {g.n > 1 ? ` · ${g.n} papéis` : ''}
                </div>
              </td>
              <td>{dueText(g.dues)}</td>
              <td className="num">{brl(g.total)}</td>
              <td className="hide-sm">{g.issuerRisk !== null && g.kind !== 'Tesouro' ? <>risco {g.issuerRisk} <small className="muted">({g.label.toLowerCase()})</small></> : '—'}</td>
            </tr>
          ))}
        </tbody>
      </CardTable>
    </div>
  );
}

/** Vencimento de um grupo: a data, ou do primeiro ao último quando há vários papéis. Sem data: fundo aberto ou o banco/plataforma não informou. */
function dueText(dues: string[]) {
  if (!dues.length) return <span className="muted">sem data</span>;
  const s = [...new Set(dues)].sort();
  if (s.length === 1) return dateBr(s[0]);
  return <>{dateBr(s[0])}<small className="muted"> a {dateBr(s[s.length - 1])}</small></>;
}
