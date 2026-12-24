import { useEffect, useMemo, useState } from 'react';
import { RISK_SCALE, riskOf, toneOf } from './CreditScore';
import { ArrowDown, ArrowUp, BadgeCheck, Building2, CalendarClock, CircleAlert, Landmark, Radar as RadarIcon, RefreshCw, Search, ShieldCheck, TrendingUp, X } from 'lucide-react';
import { api, brl } from '../api';
import type { Dashboard } from '../../shared/types';
import { fgcCoverage, maturityCalendar } from '../../shared/maturities';
import { fgcRoom, type FgcRoom } from '../../shared/fgc-room';
import { normalize } from '../../shared/categorize';
import { CardTable } from './Kit';
import { GROUP_ORDER, KIND_ORDER, radarMetrics, radarTax, taxNote, type RadarGroup, type RadarItem, type RadarKind, type RadarMetrics } from '../../shared/radar';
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

interface Row { item: RadarItem; m: RadarMetrics; owned: boolean; risk: number | null; fgc: FgcRoom | null }

type SortKey = 'net' | 'risk' | 'due' | 'room';
interface Filters { group: RadarGroup | 'todos'; kind: RadarKind | 'todos'; basis: Basis; term: Term; taxFree: boolean; hideRisky: boolean; where: string; sort: SortKey; asc: boolean }
const DEFAULTS: Filters = { group: 'todos', kind: 'todos', basis: 'todos', term: 'todos', taxFree: false, hideRisky: true, where: 'todos', sort: 'net', asc: false };
const KEY = 'radarFilters';
/** Filtros guardados no navegador; o que não existe mais volta ao padrão. */
function savedFilters(): Filters {
  try {
    const f = { ...DEFAULTS, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Filters>) };
    return {
      ...f,
      group: f.group === 'todos' || GROUP_ORDER.includes(f.group) ? f.group : 'todos',
      kind: f.kind === 'todos' || KIND_ORDER.includes(f.kind) ? f.kind : 'todos',
      basis: f.basis in BASIS_LABEL ? f.basis : 'todos',
      term: f.term in TERM_LABEL ? f.term : 'todos',
      sort: ['net', 'risk', 'due', 'room'].includes(f.sort) ? f.sort : 'net',
    };
  } catch {
    return DEFAULTS;
  }
}

/**
 * Radar de produtos de renda fixa, ordenado pela rentabilidade líquida estimada.
 * Mostra o que está disponível hoje e como cada taxa se compara na mesma régua; não recomenda nada.
 */
export function Radar({ data: app }: { data: Dashboard }) {
  const [data, setData] = useState<RadarPayload | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filters, setFilters] = useState<Filters>(savedFilters);
  const { group, kind, basis, term, taxFree, hideRisky, where, sort, asc } = filters;
  const set = (p: Partial<Filters>) => { setFilters((f) => ({ ...f, ...p })); setLimit(60); };
  useEffect(() => localStorage.setItem(KEY, JSON.stringify(filters)), [filters]);
  const [due, setDue] = useState('');
  const [q, setQ] = useState('');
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
  // O que vence na carteira em 12 meses: dá para ver as ofertas pensando nesse dinheiro, com o espaço no FGC já liberado.
  const maturing = useMemo(() => maturityCalendar(app.investments, today, app.rates).filter((i) => i.days <= 365), [app.investments, app.rates, today]);
  const chosen = maturing.find((i) => i.id === due);
  const amount = chosen ? chosen.atMaturity ?? chosen.value : null;
  const room = useMemo(() => fgcRoom(fgcCoverage(app.investments.filter((i) => i.id !== due), today, app.rates)), [app.investments, app.rates, today, due]);
  const rows: Row[] = useMemo(() => {
    if (!data) return [];
    const owned = new Set(data.owned);
    return data.items
      .filter((i) => i.maturity > today)
      .map((item) => ({ item, m: radarMetrics(item, data.cdi, data.ipca, today), owned: owned.has(item.id), risk: item.score ? riskOf(Math.round(item.score.value)) : null, fgc: room(item) }))
      .sort((a, b) => b.m.net - a.m.net);
  }, [data, today, room]);

  const filtered = useMemo(() => {
    const needle = normalize(q.trim());
    const list = rows.filter(({ item, m, owned }) =>
      (group === 'todos' || item.group === group) &&
      (kind === 'todos' || item.kind === kind) &&
      (basis === 'todos' || basisOf(item) === basis) &&
      (term === 'todos' || m.term === term) &&
      (!taxFree || (item.taxFree && radarTax(item, m.days, today) === 0)) &&
      (!hideRisky || !m.highSpread || owned) &&
      (where === 'todos' || item.distributor === where) &&
      (!needle || normalize(`${item.name} ${item.issuer} ${item.code ?? ''} ${item.distributor ?? ''}`).includes(needle)));
    // Sem o dado da coluna, a linha vai para o fim nos dois sentidos.
    const val = (r: Row) => (sort === 'net' ? r.m.net : sort === 'risk' ? r.risk : sort === 'due' ? r.m.days : r.fgc?.room ?? null);
    return list.sort((a, b) => {
      const x = val(a);
      const y = val(b);
      if (x === null || y === null) return x === y ? b.m.net - a.m.net : x === null ? 1 : -1;
      return (asc ? x - y : y - x) || b.m.net - a.m.net;
    });
  }, [rows, group, kind, basis, term, taxFree, hideRisky, q, where, sort, asc, today]);
  const distributors = useMemo(() => [...new Set(rows.map((r) => r.item.distributor).filter(Boolean) as string[])].sort((a, b) => a.localeCompare(b, 'pt-BR')), [rows]);

  const changed = q !== '' || (['group', 'kind', 'basis', 'term', 'taxFree', 'hideRisky', 'where'] as const).some((k) => filters[k] !== DEFAULTS[k]);
  const sortBy = (k: SortKey, first: boolean) => set(sort === k ? { asc: !asc } : { sort: k, asc: first });
  const Th = ({ k, first, children, num = true }: { k: SortKey; first: boolean; children: string; num?: boolean }) => (
    <th className={num ? 'num' : ''} aria-sort={sort === k ? (asc ? 'ascending' : 'descending') : undefined}>
      <button className="th-sort" onClick={() => sortBy(k, first)}>{children}{sort === k && (asc ? <ArrowUp size={13} /> : <ArrowDown size={13} />)}</button>
    </th>
  );
  const risky = rows.filter((r) => r.m.highSpread).length;
  const kindsHere = KIND_ORDER.filter((k) => rows.some((r) => r.item.kind === k && (group === 'todos' || r.item.group === group)));
  const bestOf = (g: RadarGroup) => rows.find((r) => r.item.group === g && !r.m.highSpread && (term === 'todos' || r.m.term === term));

  if (!data) {
    return <div className="card"><p className="muted">{error ? `Não deu para carregar o radar: ${error}` : 'Carregando o radar…'}</p>{error && <button className="btn" onClick={refresh} disabled={busy}><RefreshCw size={15} />Tentar de novo</button>}</div>;
  }

  return (
    <div className="stack radar">
      <div className="kpis">
        {GROUP_ORDER.map((g) => {
          const b = bestOf(g);
          const Icon = GROUP_ICON[g];
          return (
            <button key={g} className={`card tile radar-tile${group === g ? ' on' : ''}`} onClick={() => set({ group: group === g ? 'todos' : g, kind: 'todos' })}>
              <div className="label"><Ic icon={Icon} tone={g === 'Tesouro' ? 'navy' : g === 'Bancários' ? 'blue' : 'gold'} />Maior líquido · {g}</div>
              <div className="value">{b ? pc(b.m.net) : '—'}</div>
              <div className="sub">{b ? `${b.item.name} · ${b.item.rateText} · ${whenOf(b.item)}${b.item.distributor ? ` · ${b.item.distributor}` : ''}` : 'sem dados ainda'}</div>
            </button>
          );
        })}
        <div className="card tile">
          <div className="label"><Ic icon={RadarIcon} tone="muted" />Premissas</div>
          <div className="value">CDI {pc(data.cdi)}</div>
          <div className="sub">IPCA {pc(data.ipca)} ao ano · IR pela tabela regressiva até o vencimento{today >= '2027-01-01' ? '; LCI e LCA novas pagam 5%' : ''}</div>
        </div>
      </div>

      {maturing.length > 0 && (
        <div className="card">
          <h2><Ic icon={CalendarClock} tone="gold" size="sm" />Dinheiro que vai voltar para a conta</h2>
          <p className="muted" style={{ marginTop: 0 }}>Escolha um vencimento para ver, em cada oferta, se esse valor cabe no limite do FGC do banco.</p>
          <div className="chips">
            {maturing.slice(0, 8).map((i) => (
              <button key={i.id} className="chip" aria-pressed={due === i.id} onClick={() => setDue(due === i.id ? '' : i.id)}>{dateBr(i.dueDate)} · {i.issuer} · {brl(i.atMaturity ?? i.value)}</button>
            ))}
          </div>
        </div>
      )}

      <div className="card">
        <h2>
          <Ic icon={RadarIcon} /> Radar de produtos
          <span className="muted radar-updated">{data.updatedAt ? `atualizado em ${new Date(data.updatedAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}` : 'ainda não atualizado'}</span>
          <button className="btn" style={{ marginLeft: 'auto' }} onClick={refresh} disabled={busy}><RefreshCw size={15} /> {busy ? 'Buscando…' : 'Atualizar agora'}</button>
        </h2>
        {error && <p className="muted"><CircleAlert size={14} /> {error}</p>}

        <div className="radar-line">
          <label className="radar-search"><Search size={14} /><input value={q} onChange={(e) => { setQ(e.target.value); setLimit(60); }} placeholder="Emissor, código ou banco" aria-label="Buscar" /></label>
          <select value={kind !== 'todos' ? `k:${kind}` : group} aria-label="Tipo de produto" onChange={(e) => { const v = e.target.value; set(v.startsWith('k:') ? { kind: v.slice(2) as RadarKind, group: 'todos' } : { group: v as RadarGroup | 'todos', kind: 'todos' }); }}>
            <option value="todos">Todos os produtos</option>
            <optgroup label="Grupo">{GROUP_ORDER.map((g) => <option key={g} value={g}>{g}</option>)}</optgroup>
            <optgroup label="Tipo">{kindsHere.map((k) => <option key={k} value={`k:${k}`}>{k}</option>)}</optgroup>
          </select>
          <select value={basis} aria-label="Indexador" onChange={(e) => set({ basis: e.target.value as Basis })}>{(Object.keys(BASIS_LABEL) as Basis[]).map((b) => <option key={b} value={b}>{b === 'todos' ? 'Todas as taxas' : BASIS_LABEL[b]}</option>)}</select>
          <select value={term} aria-label="Prazo" onChange={(e) => set({ term: e.target.value as Term })}>{(Object.keys(TERM_LABEL) as Term[]).map((t) => <option key={t} value={t}>{TERM_LABEL[t]}</option>)}</select>
          {distributors.length > 0 && (
            <select value={where} onChange={(e) => set({ where: e.target.value })} aria-label="Onde comprar">
              <option value="todos">Em qualquer banco</option>
              {distributors.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
          )}
          <select className="only-sm" value={sort} aria-label="Ordenar" onChange={(e) => { const k = e.target.value as SortKey; set({ sort: k, asc: k === 'risk' || k === 'due' }); }}>
            <option value="net">Maior líquido</option>
            <option value="risk">Menor risco</option>
            <option value="due">Vence antes</option>
            <option value="room">Mais FGC livre</option>
          </select>
          <button className="chip" aria-pressed={taxFree} onClick={() => set({ taxFree: !taxFree })}><ShieldCheck size={14} />Só isentos</button>
          <button className="chip" aria-pressed={hideRisky} title={`Esconde ${risky} ofertas com taxa muito acima das parecidas`} onClick={() => set({ hideRisky: !hideRisky })}><CircleAlert size={14} />Sem taxa fora da curva</button>
          {changed && <button className="btn link" onClick={() => { set({ ...DEFAULTS, sort, asc }); setQ(''); }}><X size={14} />Limpar</button>}
        </div>
        <p className="muted" role="status">{filtered.length} {filtered.length === 1 ? 'oferta' : 'ofertas'}. <span className="hide-sm">Toque no nome de uma coluna para ordenar. </span>Líquido alto costuma vir com risco alto: veja os dois juntos.</p>

          <CardTable className="radar-table">
            <thead>
              <tr>
                <th>Produto</th>
                <th>Taxa</th>
                <Th k="due" first num={false}>Vencimento</Th>
                <Th k="net" first={false}>Líquido a.a.</Th>
                <Th k="risk" first>Risco do emissor</Th>
                <Th k="room" first={false}>Cabe no FGC</Th>
                <th className="num">% do CDI</th>
              </tr>
            </thead>
            <tbody>
              {filtered.slice(0, limit).map(({ item, m, owned, risk, fgc }) => (
                <tr key={item.id}>
                  <td>
                    <b>{item.name}</b>
                    <small className="radar-sub">
                      {item.kind}{taxNote(item, today) ? ` · ${taxNote(item, today)}` : ''}{item.distributor ? ` · via ${item.distributor}` : ''}{item.minInvestment ? ` · mín. R$ ${Math.ceil(item.minInvestment).toLocaleString('pt-BR')}` : ''}
                      {owned && <span className="badge radar-owned"><BadgeCheck size={12} /> na sua carteira</span>}
                      {m.highSpread && <span className="badge radar-risk"><CircleAlert size={12} /> spread muito alto</span>}
                    </small>
                  </td>
                  <td>{item.rateText}{item.rateRange && <small className="radar-sub">praticado: {item.rateRange}</small>}</td>
                  <td>{whenOf(item)}<small className="radar-sub">{item.maturityLabel ? 'faixa de prazo' : m.days < 730 ? `${Math.round(m.days / 30.44)} meses` : `${(m.days / 365).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} anos`}</small></td>
                  <td className="num"><b>{pc(m.net)}</b></td>
                  <td className="num">{risk === null ? <span className="muted">sem nota</span> : <span className={`badge credit-badge ${toneOf(100 - risk)}`} title={RISK_SCALE}>{risk}{item.score?.label ? ` · ${item.score.label.toLowerCase()}` : ''}</span>}</td>
                  <td className="num">
                    {fgc === null ? <span className="muted">sem FGC</span> : fgc.used === 0 ? brl(fgc.room) : <>{brl(fgc.room)}<small className="radar-sub">já tem {brl(fgc.used)}</small></>}
                    {fgc !== null && amount !== null && <small className={`radar-sub ${amount <= fgc.room ? '' : 'neg'}`}>{amount <= fgc.room ? `os ${brl(amount)} cabem` : `${brl(amount - fgc.room)} ficariam fora`}</small>}
                  </td>
                  <td className="num">{pc(m.pctCdi, 0)}</td>
                </tr>
              ))}
              {!filtered.length && <tr><td colSpan={7} className="muted">Nada com esses filtros.</td></tr>}
            </tbody>
          </CardTable>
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
          <li><b>% do CDI</b>: quanto um CDB com o IR cheio teria de pagar para empatar. LCI e LCA emitidas a partir de 01/01/2027 pagam 5% de IR (Lei 15.588/2026); debêntures incentivadas seguem isentas.</li>
          <li><b>Risco do emissor</b>: de 0 (mais seguro) a 100, sem contar o FGC. <b>Cabe no FGC</b>: quanto falta para R$ 250 mil no banco, pelo que a sua carteira tem hoje. Os juros futuros também contam para o limite, e o que você tem fora do app não aparece.</li>
          <li><b>Debêntures</b>: taxa indicativa da ANBIMA no mercado secundário do dia útil anterior. Nem toda debênture está à venda na XP, e a taxa da corretora costuma ser um pouco menor. Taxa alta costuma refletir risco de crédito alto. CRI e CRA ficam de fora porque a fonte pública da ANBIMA exige cadastro.</li>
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
