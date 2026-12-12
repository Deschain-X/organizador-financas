import { useMemo, useState, type FormEvent } from 'react';
import { CATEGORIES, NON_SPENDING, type Dashboard } from '../../shared/types';
import { api, brl, dateBr, monthLabel } from '../api';
import { PenLine, Receipt, ShoppingCart } from 'lucide-react';
import { Ic } from './Ic';

export function Spending({ data, reload }: { data: Dashboard; reload: () => Promise<void> }) {
  const rows = data.spending.byCategory;
  const max = Math.max(1, ...rows.flatMap((r) => [r.total, r.average3m, r.budget ?? 0]));
  const [filter, setFilter] = useState('');
  const [cat, setCat] = useState('');
  const [limit, setLimit] = useState(60);
  const accountName = useMemo(() => new Map(data.accounts.map((a) => [a.id, `${a.institution} ${a.name}`.trim()])), [data.accounts]);

  const txs = data.recentTransactions.filter(
    (t) => (!cat || t.category === cat) && (!filter || t.description.toLowerCase().includes(filter.toLowerCase())),
  );

  const add = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const kind = f.get('kind');
    const value = Math.abs(Number(f.get('amount')));
    await api.addTransaction({
      date: f.get('date'),
      description: f.get('description'),
      amount: kind === 'saida' ? -value : value,
      category: f.get('category') || undefined,
    });
    e.currentTarget.reset();
    await reload();
  };

  return (
    <div className="stack">
      <div className="card">
        <h2><Ic icon={ShoppingCart} tone="coral" size="sm" />Gastos por categoria em {monthLabel(data.month)}</h2>
        {rows.length === 0 ? (
          <p className="muted">Sem gastos registrados neste mês.</p>
        ) : (
          <>
            <div className="barlist">
              {rows.map((r) => {
                const over = r.budget !== null && r.total > r.budget;
                return (
                  <div className="barrow" key={r.category} title={`Média 3 meses: ${brl(r.average3m)}${r.budget ? ` · Orçamento: ${brl(r.budget)}` : ''}`}>
                    <span>{r.category}</span>
                    <div className="bartrack">
                      <div className={`barfill ${over ? 'over' : ''}`} style={{ width: `${(r.total / max) * 100}%` }} />
                      {r.average3m > 0 && <div className="barmark avg" style={{ left: `${(r.average3m / max) * 100}%` }} />}
                      {r.budget !== null && <div className="barmark" style={{ left: `${(r.budget / max) * 100}%` }} />}
                    </div>
                    <span className="num" style={{ fontVariantNumeric: 'tabular-nums' }}>
                      {brl(r.total)}
                      {over && <span className="neg"> ▲</span>}
                    </span>
                  </div>
                );
              })}
            </div>
            <div className="legend">
              <span><i style={{ background: 'var(--series-1)' }} />Gasto no mês</span>
              <span><i style={{ background: 'var(--critical)' }} />Acima do orçamento</span>
              <span><i className="tick" style={{ background: 'var(--yellow-600)' }} />Média dos 3 meses anteriores</span>
              <span><i className="tick" style={{ background: 'var(--text-primary)' }} />Orçamento</span>
            </div>
          </>
        )}
      </div>

      <div className="card">
        <h2><Ic icon={PenLine} size="sm" />Lançar gasto ou entrada</h2>
        <form className="inline" onSubmit={add}>
          <label>Data<input type="date" name="date" required defaultValue={new Date().toISOString().slice(0, 10)} /></label>
          <label style={{ flex: 1, minWidth: 160 }}>Descrição<input name="description" required placeholder="Ex.: Padaria" /></label>
          <label>Tipo
            <select name="kind"><option value="saida">Saída</option><option value="entrada">Entrada</option></select>
          </label>
          <label>Valor (R$)<input type="number" name="amount" step="0.01" min="0" required /></label>
          <label>Categoria
            <select name="category"><option value="">Automática</option>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select>
          </label>
          <button className="btn primary">Adicionar</button>
        </form>
      </div>

      <div className="card">
        <h2><Ic icon={Receipt} tone="teal" size="sm" />Movimentações</h2>
        <form className="inline" onSubmit={(e) => e.preventDefault()} style={{ marginBottom: 8 }}>
          <input placeholder="Buscar" value={filter} onChange={(e) => setFilter(e.target.value)} />
          <select value={cat} onChange={(e) => setCat(e.target.value)}>
            <option value="">Todas as categorias</option>
            {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </form>
        <div style={{ overflowX: 'auto' }}>
          <table>
            <thead>
              <tr><th>Data</th><th>Descrição</th><th className="hide-sm">Conta</th><th>Categoria</th><th className="num">Valor</th><th /></tr>
            </thead>
            <tbody>
              {txs.slice(0, limit).map((t) => (
                <tr key={t.id} style={{ opacity: NON_SPENDING.has(t.category) ? 0.65 : 1 }}>
                  <td>{dateBr(t.date)}</td>
                  <td>{t.description}</td>
                  <td className="hide-sm muted">{accountName.get(t.accountId) ?? (t.source === 'manual' ? 'Manual' : 'Importado')}</td>
                  <td>
                    <select
                      value={t.category}
                      aria-label="Categoria"
                      onChange={async (e) => {
                        await api.setCategory(t.id, e.target.value);
                        await reload();
                      }}
                    >
                      {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
                    </select>
                  </td>
                  <td className={`num ${t.amount < 0 ? '' : 'pos'}`}>{brl(t.amount, 2)}</td>
                  <td>
                    {t.source !== 'pluggy' && (
                      <button className="btn link" aria-label="Excluir" onClick={async () => { await api.remove('transactions', t.id); await reload(); }}>✕</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {txs.length > limit && (
          <button className="btn link" onClick={() => setLimit(limit + 100)}>
            Mostrar mais ({txs.length - limit} restantes)
          </button>
        )}
      </div>
    </div>
  );
}
