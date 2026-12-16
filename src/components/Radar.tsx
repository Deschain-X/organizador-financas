import { useEffect, useMemo, useState } from 'react';
import { RISK_SCALE, riskOf, toneOf } from './CreditScore';
import { BadgeCheck, Building2, CircleAlert, Landmark, Radar as RadarIcon, RefreshCw, Search, ShieldCheck, TrendingUp } from 'lucide-react';
import { api } from '../api';
import { GROUP_ORDER, KIND_ORDER, radarMetrics, type RadarGroup, type RadarItem, type RadarKind, type RadarMetrics } from '../../shared/radar';
import type { RadarPayload } from '../api';
import { Ic } from './Ic';

const todayIso = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
const pc = (v: number, d = 2) => `${v.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d })}%`;
const monthYear = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('pt-BR', { month: 'short', year: 'numeric' }).replace('. de ', '/').replace(' de ', '/');
const dateBr = (d?: string | null) => (d ? new Date(`${d.slice(0, 10)}T12:00:00`).toLocaleDateString('pt-BR') : '—');

type Basis = 'todos' | 'pos' | 'pre' | 'ipca';
type Term = 'todos' | 'curto' | 'medio' | 'longo';
const BASIS_LABEL: Record<Basis, string> = { todos: 'Todos', pos: 'Pós (CDI)', pre: 'Prefixado', ipca: 'IPCA+' };
const TERM_LABEL: Record<Term, string> = { todos: 'Qualquer prazo', curto: 'Até 2 anos', medio: '2 a 6 anos', longo: 'Mais de 6 anos' };
const GROUP_ICON: Record<RadarGroup, typeof Landmark> = { Tesouro: Landmark, Bancários: Building2, 'Crédito privado': TrendingUp };
// Data final completa (dd/mm/aaaa). Banco pelo Open Finance só informa a faixa de prazo: mostra a faixa e até quando ela vai.
const whenOf = (i: RadarItem) => (i.maturityLabel ? (/^mais de/i.test(i.maturityLabel) ? i.maturityLabel : `${i.maturityLabel} (até ${dateBr(i.maturity)})`) : dateBr(i.maturity));
const basisOf = (i: RadarItem): Basis => (i.basis === 'cdi_pct' || i.basis === 'cdi_plus' ? 'pos' : i.basis);

interface Row { item: RadarItem; m: RadarMetrics; owned: boolean }

/**
 * Radar de produtos de renda fixa, ordenado pela rentabilidade líquida estimada.
 * Mostra o que está disponível hoje e como cada taxa se compara na mesma régua; não recomenda nada.
 */
export function Radar() {
  const [data, setData] = useState<RadarPayload | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [group, setGroup] = useState<RadarGroup | 'todos'>('todos');
  const [kind, setKind] = useState<RadarKind | 'todos'>('todos');
  const [basis, setBasis] = useState<Basis>('todos');
  const [term, setTerm] = useState<Term>('todos');
  const [taxFree, setTaxFree] = useState(false);
  const [hideRisky, setHideRisky] = useState(true);
  const [q, setQ] = useState('');
  const [where, setWhere] = useState('todos');
  const [limit, setLimit] = useState(60);

  const refresh = async () => {
    setBusy(true);
    setError(null);
    try {
      setData(await api.refreshRadar());
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    api.radar().then((r) => {
      setData(r);
      if (!r.updatedAt) void refresh();
    }).catch((e) => setError((e as Error).message));
  }, []);

  const today = todayIso();
  const rows: Row[] = useMemo(() => {
    if (!data) return [];
    const owned = new Set(data.owned);
    return data.items
      .filter((i) => i.maturity > today)
      .map((item) => ({ item, m: radarMetrics(item, data.cdi, data.ipca, today), owned: owned.has(item.id) }))
      .sort((a, b) => b.m.net - a.m.net);
  }, [data, today]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rows.filter(({ item, m, owned }) =>
      (group === 'todos' || item.group === group) &&
      (kind === 'todos' || item.kind === kind) &&
      (basis === 'todos' || basisOf(item) === basis) &&
      (term === 'todos' || m.term === term) &&
      (!taxFree || item.taxFree) &&
      (!hideRisky || !m.highSpread || owned) &&
      (where === 'todos' || item.distributor === where) &&
      (!needle || `${item.name} ${item.issuer} ${item.code ?? ''} ${item.distributor ?? ''}`.toLowerCase().includes(needle)));
  }, [rows, group, kind, basis, term, taxFree, hideRisky, q, where]);
  const distributors = useMemo(() => [...new Set(rows.map((r) => r.item.distributor).filter(Boolean) as string[])].sort((a, b) => a.localeCompare(b, 'pt-BR')), [rows]);

  const risky = rows.filter((r) => r.m.highSpread).length;
  const kindsHere = KIND_ORDER.filter((k) => rows.some((r) => r.item.kind === k && (group === 'todos' || r.item.group === group)));
  const bestOf = (g: RadarGroup) => rows.find((r) => r.item.group === g && !r.m.highSpread && (term === 'todos' || r.m.term === term));

  if (!data) {
    return <div className="card"><p className="muted">{error ? `Não deu para carregar o radar: ${error}` : 'Carregando o radar…'}</p></div>;
  }

  return (
    <div className="stack radar">
      <div className="kpis">
        {GROUP_ORDER.map((g) => {
          const b = bestOf(g);
          const Icon = GROUP_ICON[g];
          return (
            <button key={g} className={`card tile radar-tile${group === g ? ' on' : ''}`} onClick={() => { setGroup(group === g ? 'todos' : g); setKind('todos'); }}>
              <div className="label"><Ic icon={Icon} tone={g === 'Tesouro' ? 'navy' : g === 'Bancários' ? 'blue' : 'gold'} />Maior líquido · {g}</div>
              <div className="value">{b ? pc(b.m.net) : '—'}</div>
              <div className="sub">{b ? `${b.item.name} · ${b.item.rateText} · ${whenOf(b.item)}${b.item.distributor ? ` · ${b.item.distributor}` : ''}` : 'sem dados ainda'}</div>
            </button>
          );
        })}
        <div className="card tile">
          <div className="label"><Ic icon={RadarIcon} tone="muted" />Premissas</div>
          <div className="value">CDI {pc(data.cdi)}</div>
          <div className="sub">IPCA {pc(data.ipca)} ao ano · IR pela tabela regressiva até o vencimento</div>
        </div>
      </div>

      <div className="card">
        <h2>
          <Ic icon={RadarIcon} /> Radar de produtos
          <span className="muted radar-updated">{data.updatedAt ? `atualizado em ${new Date(data.updatedAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}` : 'ainda não atualizado'}</span>
          <button className="btn" style={{ marginLeft: 'auto' }} onClick={refresh} disabled={busy}><RefreshCw size={15} /> {busy ? 'Buscando…' : 'Atualizar agora'}</button>
        </h2>
        {error && <p className="muted"><CircleAlert size={14} /> {error}</p>}

        <div className="radar-filters">
          <div className="chips">
            {(['todos', ...GROUP_ORDER] as const).map((g) => (
              <button key={g} className="chip" aria-pressed={group === g} onClick={() => { setGroup(g); setKind('todos'); }}>{g === 'todos' ? 'Tudo' : g}</button>
            ))}
          </div>
          <div className="chips">
            <button className="chip" aria-pressed={kind === 'todos'} onClick={() => setKind('todos')}>Todos os tipos</button>
            {kindsHere.map((k) => <button key={k} className="chip" aria-pressed={kind === k} onClick={() => setKind(k)}>{k}</button>)}
          </div>
          <div className="chips">
            {(Object.keys(BASIS_LABEL) as Basis[]).map((b) => <button key={b} className="chip" aria-pressed={basis === b} onClick={() => setBasis(b)}>{BASIS_LABEL[b]}</button>)}
            <span className="radar-sep" />
            {(Object.keys(TERM_LABEL) as Term[]).map((t) => <button key={t} className="chip" aria-pressed={term === t} onClick={() => setTerm(t)}>{TERM_LABEL[t]}</button>)}
          </div>
          <div className="chips">
            <button className="chip" aria-pressed={taxFree} onClick={() => setTaxFree(!taxFree)}><ShieldCheck size={14} /> Só isentos de IR</button>
            <button className="chip" aria-pressed={hideRisky} onClick={() => setHideRisky(!hideRisky)}><CircleAlert size={14} /> Esconder spread muito alto ({risky})</button>
            {distributors.length > 0 && (
              <select className="radar-where" value={where} onChange={(e) => setWhere(e.target.value)} aria-label="Onde comprar">
                <option value="todos">Onde comprar: todos</option>
                {distributors.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            )}
            <label className="radar-search"><Search size={14} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Emissor, código ou banco" /></label>
          </div>
        </div>

        <div className="table-scroll">
          <table className="radar-table">
            <thead>
              <tr>
                <th className="num">#</th>
                <th>Produto</th>
                <th>Taxa</th>
                <th>Vencimento</th>
                <th className="num">Líquido a.a.</th>
                <th className="num hide-sm">Bruto equiv.</th>
                <th className="num hide-sm">% do CDI</th>
              </tr>
            </thead>
            <tbody>
              {filtered.slice(0, limit).map(({ item, m, owned }, k) => (
                <tr key={item.id}>
                  <td className="num muted">{k + 1}</td>
                  <td>
                    <b>{item.name}</b>
                    <small className="radar-sub">
                      {item.kind}{item.taxFree ? ' · isento de IR' : ''}{item.distributor ? ` · via ${item.distributor}` : ''}{item.minInvestment ? ` · mín. R$ ${Math.ceil(item.minInvestment).toLocaleString('pt-BR')}` : ''}
                      {owned && <span className="badge radar-owned"><BadgeCheck size={12} /> na sua carteira</span>}
                      {item.score && <span className={`badge credit-badge ${toneOf(item.score.value)}`} title={RISK_SCALE}>risco {riskOf(Math.round(item.score.value))}{item.score.label ? ` · ${item.score.label}` : ''}</span>}
                      {m.highSpread && <span className="badge radar-risk"><CircleAlert size={12} /> spread muito alto</span>}
                    </small>
                  </td>
                  <td>{item.rateText}{item.rateRange && <small className="radar-sub">praticado: {item.rateRange}</small>}</td>
                  <td>{whenOf(item)}<small className="radar-sub">{item.maturityLabel ? 'faixa de prazo' : m.days < 730 ? `${Math.round(m.days / 30.44)} meses` : `${(m.days / 365).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} anos`}</small></td>
                  <td className="num"><b>{pc(m.net)}</b></td>
                  <td className="num hide-sm">{pc(m.grossEquivalent)}</td>
                  <td className="num hide-sm">{pc(m.pctCdi, 0)}</td>
                </tr>
              ))}
              {!filtered.length && <tr><td colSpan={7} className="muted">Nada com esses filtros.</td></tr>}
            </tbody>
          </table>
        </div>
        {filtered.length > limit && <button className="btn link" onClick={() => setLimit(limit + 100)}>Mostrar mais ({filtered.length - limit})</button>}
      </div>

      {data.highlights.length > 0 && (
        <div className="card">
          <h2><Ic icon={Building2} /> Prateleira bancária da XP hoje</h2>
          <ul className="radar-highlights">{data.highlights.map((h) => <li key={h}>{h}</li>)}</ul>
          <p className="muted">Resumo das maiores taxas de CDB, LCI e LCA que a XP publica no "Renda Fixa Hoje". A lista completa da prateleira só aparece com login na XP.</p>
        </div>
      )}

      <div className="card">
        <h2><Ic icon={CircleAlert} /> Como ler</h2>
        <ul className="radar-highlights">
          <li><b>Líquido a.a.</b>: rentabilidade estimada por ano levando até o vencimento, já sem IR (tabela regressiva pelo prazo) e, no Tesouro, sem a custódia da B3 de 0,20%. Pós-fixados usam o CDI atual e IPCA+ usa o IPCA acima; se os dois mudarem, o resultado muda.</li>
          <li><b>Bruto equiv.</b> e <b>% do CDI</b>: quanto um CDB tributado teria de pagar para empatar. Só difere do bruto nos isentos (LCI, LCA, debêntures incentivadas).</li>
          <li><b>Debêntures</b>: taxa indicativa da ANBIMA no mercado secundário do dia útil anterior. Nem toda debênture está à venda na XP, e a taxa da corretora costuma ser um pouco menor. Não há rating aqui: taxa alta costuma refletir risco de crédito alto. CRI e CRA ficam de fora porque a fonte pública da ANBIMA exige cadastro.</li>
          <li><b>Open Finance</b>: CDB, LCI, LCA e RDB que cada banco ou corretora publica nos dados abertos do Open Finance Brasil, com a taxa mais praticada nas emissões recentes e a faixa de todas. A fonte só informa a faixa de prazo (até 1 ano, 1 a 3 anos, mais de 3 anos), então o líquido usa o fim da faixa e é aproximado. Taxas promocionais (ex.: 200% do CDI para cliente novo, com limite de valor) aparecem como spread muito alto. Em cooperativas (Sicoob, Sicredi, Unicred) só associados compram. A oferta do dia no app da instituição pode ser diferente.</li>
          <li><b>Sem FGC</b>: debêntures e Tesouro não têm FGC (o Tesouro tem a garantia do governo). CDB, LCI e LCA têm FGC até R$ 250 mil por instituição.</li>
        </ul>
        <div className="radar-sources">
          {data.sources.map((s) => (
            <span key={s.name} className={`badge ${s.ok ? 'radar-ok' : 'radar-risk'}`} title={s.error ?? s.url}>
              {s.ok ? <BadgeCheck size={12} /> : <CircleAlert size={12} />} {s.name}: {s.ok ? `${s.count} itens · ${dateBr(s.asOf)}` : `falhou (${s.error})`}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
