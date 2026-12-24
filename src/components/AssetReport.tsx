import type { Model, Position } from '../../shared/model';
import { assetMetrics } from '../../shared/report';
import { instrumentNotes, issuerProfile } from '../../shared/asset-reports';
import { fundProfile } from '../../shared/funds';
import { brl, dateBr, pct } from '../api';
import { CreditSection } from './CreditScore';
import { taxTreatment } from '../../shared/tax';

const signed = (v: number) => `${v > 0 ? '+' : ''}${pct(v)}`;
const FGC_LIMIT = 250_000;

function period(days: number) {
  if (days < 60) return `${days} dias`;
  const y = Math.floor(days / 365);
  const m = Math.round((days % 365) / 30.4);
  return [y ? `${y} ${y === 1 ? 'ano' : 'anos'}` : '', m ? `${m} ${m === 1 ? 'mês' : 'meses'}` : ''].filter(Boolean).join(' e ');
}

export function AssetReport({ p, model, cdiIndex }: { p: Position; model: Model; cdiIndex: [string, number][] }) {
  const i = p.inv;
  const received = p.received;
  const curve = p.curve;
  const m = assetMetrics(p, model, cdiIndex);
  const prof = issuerProfile(i);
  const fund = fundProfile(i);
  const notes = instrumentNotes(i);

  const perf: [string, React.ReactNode][] = [];
  if (m.applied) perf.push(['Aplicado', <>{brl(m.applied)}{p.boughtOn && <small> {i.amountOriginal ? 'em' : 'custo médio; compra média em'} {dateBr(p.boughtOn)}</small>}</>]);
  perf.push(['Valor hoje (a mercado)', brl(m.market)]);
  if (m.taxEstimate > 1) perf.push(['Bruto, antes do IR', <>{brl(m.gross)}<small> IR estimado {brl(m.taxEstimate)}</small></>]);
  if (Math.abs(curve - m.market) > 10) perf.push(['Na curva (taxa contratada)', <>{brl(curve)}<small> {signed((curve / m.market - 1) * 100)} sobre o valor a mercado</small></>]);
  if (m.received) {
    if (m.received.interest > 0.5) perf.push(['Juros e rendimentos recebidos', <>{brl(m.received.interest)}<small>{m.received.complete ? 'desde a compra' : `desde ${dateBr(m.received.since!)} (início do extrato)`}</small></>]);
    if (m.received.amortization > 0.5) perf.push(['Amortizações recebidas', <>{brl(m.received.amortization)}<small>principal que já voltou; a corretora já abate do valor aplicado</small></>]);
  }
  if (m.gain !== null) {
    const label = p.gainEstimated ? `Ganho desde a compra (estimado pela taxa contratada${model.mode === 'curva' ? '' : ', ajustado pelo preço de hoje'})` : m.received ? `Ganho total (${model.mode === 'curva' ? 'na curva' : 'bruto a mercado'} + juros recebidos − aplicado)` : m.paysCoupons ? 'Valor de hoje × aplicado' : `Ganho bruto desde a compra (${model.mode === 'curva' ? 'na curva' : 'a mercado'})`;
    const note = p.gainEstimated ? 'o extrato começa em dez/2025: os juros pagos antes não aparecem, então o ganho sai da taxa' : m.paysCoupons ? (m.received ? 'pagamentos de antes do extrato não entram' : 'sem somar juros e amortizações já pagos') : null;
    perf.push([label, <><span className={m.gain < 0 ? 'neg' : 'pos'}>{brl(m.gain)} ({signed(m.totalPct!)})</span>{note && <small>{note}</small>}</>]);
  }
  if (m.heldDays !== null) perf.push(['Tempo aplicado', period(m.heldDays)]);
  if (m.annualPct !== null && !m.paysCoupons) perf.push(['Rentabilidade ao ano', signed(m.annualPct)]);
  if (m.cdiPct !== null && !m.cdiNote) perf.push(['CDI no mesmo período', <>{signed(m.cdiPct)}{m.atCdi && <small> a 100% do CDI seria {brl(m.atCdi)}</small>}</>]);
  if (m.pctOfCdi !== null) perf.push(['Contra o CDI', <b className={m.pctOfCdi < 100 ? 'neg' : 'pos'}>{pct(m.pctOfCdi)} do CDI</b>]);
  if (i.twelveMonthRate != null) perf.push(['Últimos 12 meses', signed(i.twelveMonthRate)]);
  if (i.dueDate && m.daysToMaturity !== null) perf.push(['Vencimento', <>{dateBr(i.dueDate)}<small> {m.daysToMaturity > 0 ? `faltam ${period(m.daysToMaturity)}` : 'vencido'}</small></>]);
  if (m.taxed !== null) perf.push(['IR', taxTreatment(i) === 'lei5' ? '5% na fonte (papel emitido a partir de 2027, Lei 15.588/2026)' : m.taxed ? 'tributado (tabela regressiva ou come-cotas)' : 'sem IR retido (isento ou já líquido)']);
  perf.push(['Peso na carteira', pct(m.portfolioPct)]);
  if (m.issuer && m.issuer.count > 1) perf.push([`Total em ${m.issuer.name}`, <>{brl(m.issuer.total)}<small> {m.issuer.count} papéis · {pct(m.issuer.pct)} da carteira</small></>]);
  if (m.issuer?.fgcTotal) {
    const over = m.issuer.fgcTotal - FGC_LIMIT;
    perf.push(['Coberto pelo FGC no emissor', over > 0
      ? <span className="neg">{brl(m.issuer.fgcTotal)} somados; {brl(over)} acima do limite de R$ 250 mil</span>
      : <>{brl(m.issuer.fgcTotal)} somados, dentro do limite de R$ 250 mil</>]);
  }

  return (
    <div className="asset-report">
      <section>
        <h4>Desempenho</h4>
        <dl>{perf.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        {m.cdiNote && <p className="muted">{m.cdiNote}</p>}
        {m.cdiPct === null && p.boughtOn && i.currency !== 'USD' && <p className="muted">A comparação com o CDI aparece depois da próxima atualização (série oficial do Banco Central).</p>}
        {i.currency === 'USD' && <p className="muted">Ativo em dólar: o ganho em reais inclui a variação do câmbio; não comparamos com o CDI.</p>}
      </section>

      {received.payments.length > 0 && (
        <section>
          <h4>Pagamentos na conta</h4>
          <ul className="report-news">
            {received.payments.slice(0, 8).map((x) => <li key={x.date + x.description}><b>{dateBr(x.date)}</b> {x.kind === 'juros' ? 'Juros/rendimento' : 'Amortização'} {brl(x.amount, 2)}</li>)}
            {received.payments.length > 8 && <li className="muted">e mais {received.payments.length - 8} pagamentos</li>}
          </ul>
        </section>
      )}

      <CreditSection p={p} />

      {(prof || fund) && (
        <section>
          <h4>{prof?.issuer ?? i.name}</h4>
          {prof && <p className="muted">{prof.kind} · {prof.sector}</p>}
          <p>{prof?.about ?? fund?.description}</p>
          {prof && prof.facts.length > 0 && <dl>{prof.facts.map((f) => <div key={f.label}><dt>{f.label}</dt><dd>{f.value}</dd></div>)}</dl>}
          {fund && <dl><div><dt>Liquidez</dt><dd>{fund.liquidity}</dd></div><div><dt>Risco (classificação do app)</dt><dd>{fund.risk}</dd></div></dl>}
        </section>
      )}

      {notes.length > 0 && (
        <section>
          <h4>O papel</h4>
          <dl>{notes.map((f) => <div key={f.label}><dt>{f.label}</dt><dd>{f.value}</dd></div>)}</dl>
        </section>
      )}

      {prof && (prof.news.length > 0 || prof.watch) && (
        <section>
          <h4>Notícias e pontos acompanhados</h4>
          <ul className="report-news">
            {prof.news.map((n) => <li key={n.date + n.text}><b>{n.date}</b> {n.text} <small className="muted">Fonte: {n.source}</small></li>)}
            {prof.watch?.map((w) => <li key={w}>{w}</li>)}
          </ul>
        </section>
      )}

      {!prof && !fund && notes.length === 0 && <p className="muted">Ainda não há ficha deste emissor. Os números acima vêm da sua conexão.</p>}
      <p className="muted report-foot">Informação, não recomendação. Ratings e notícias levantados em 12/12/2026; confira a data de cada item.</p>
    </div>
  );
}
