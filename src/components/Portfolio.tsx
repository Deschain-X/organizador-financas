import { useState, type FormEvent } from 'react';
import type { Dashboard } from '../../shared/types';
import { api, brl, pct } from '../api';
import { AllocationDonut, CLASS_COLORS } from './Charts';
import { Money } from './Money';
import { Briefcase, Building2, ChartPie, Sparkles, Target } from 'lucide-react';
import { Ic } from './Ic';

export function Portfolio({ data }: { data: Dashboard }) {
  const rows = data.allocation;
  const total = data.netWorth.invested;
  const max = Math.max(1, ...rows.flatMap((r) => [r.pct, r.targetPct ?? 0]));
  const hasTargets = rows.some((r) => r.targetPct !== null);
  const [split, setSplit] = useState<Record<string, number> | null>(null);
  const [error, setError] = useState<string | null>(null);

  const simulate = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    try {
      setSplit(await api.contribution(Number(new FormData(e.currentTarget).get('amount'))));
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  if (data.investments.length === 0) {
    return <div className="notice">Nenhum investimento ainda. Eles chegam pela conexão com a XP e o Nubank, ou podem ser cadastrados em Contas e ajustes.</div>;
  }

  return (
    <div className="stack">
      <div className="card">
        <h2><Ic icon={ChartPie} tone="gold" size="sm" />Alocação da carteira · <Money value={total} /></h2>
        <div className="donut-wrap">
        <AllocationDonut rows={rows} total={total} />
        <div className="barlist">
          {rows.map((r) => (
            <div className="barrow" key={r.assetClass}>
              <span><i className="dotc" style={{ background: CLASS_COLORS[rows.filter((x) => x.value > 0).indexOf(r) % CLASS_COLORS.length] ?? 'var(--neutral)' }} />{r.assetClass}</span>
              <div className="bartrack">
                <div className="barfill" style={{ width: `${(r.pct / max) * 100}%` }} />
                {r.targetPct !== null && <div className="barmark" style={{ left: `${(r.targetPct / max) * 100}%` }} />}
              </div>
              <span style={{ fontVariantNumeric: 'tabular-nums' }}>
                {pct(r.pct)}
                {r.targetPct !== null && <span className="muted"> / meta {pct(r.targetPct)}</span>}
              </span>
            </div>
          ))}
        </div>
        </div>
        <div className="legend">
          <span><i style={{ background: 'var(--series-1)' }} />Atual</span>
          {hasTargets && <span><i className="tick" style={{ background: 'var(--text-primary)' }} />Meta</span>}
        </div>
        {!hasTargets && <p className="muted">Defina a alocação-alvo em Contas e ajustes para ver o que comprar a cada aporte.</p>}
      </div>

      {hasTargets && (
        <div className="card">
          <h2><Ic icon={Target} size="sm" />Onde colocar o próximo aporte</h2>
          <form className="inline" onSubmit={simulate}>
            <label>Valor do aporte (R$)<input type="number" name="amount" min="1" step="any" required /></label>
            <button className="btn primary"><Sparkles size={15} strokeWidth={2} />Calcular</button>
          </form>
          {error && <p className="error">{error}</p>}
          {split && (
            <table style={{ marginTop: 12 }}>
              <tbody>
                {Object.entries(split).length === 0 ? (
                  <tr><td className="muted">A carteira já está na meta. Divida o aporte pelos percentuais-alvo.</td></tr>
                ) : (
                  Object.entries(split).sort((a, b) => b[1] - a[1]).map(([c, v]) => (
                    <tr key={c}><td>{c}</td><td className="num">{brl(v)}</td></tr>
                  ))
                )}
              </tbody>
            </table>
          )}
          <p className="muted">O cálculo só aplica nas classes abaixo da meta, sem vender nada (evita IR e custos).</p>
        </div>
      )}

      <div className="card">
        <h2><Ic icon={Briefcase} tone="teal" size="sm" />Aplicações</h2>
        <div style={{ overflowX: 'auto' }}>
          <table>
            <thead>
              <tr><th>Ativo</th><th>Classe</th><th className="hide-sm">Instituição</th><th className="num hide-sm">Qtd.</th><th className="num hide-sm">Preço</th><th className="num">Saldo</th><th className="num">% carteira</th></tr>
            </thead>
            <tbody>
              {data.investments.map((i) => (
                <tr key={i.id}>
                  <td>{i.code ? <b>{i.code}</b> : i.name}{i.code && i.name !== i.code && <div className="muted">{i.name}</div>}</td>
                  <td>{i.assetClass}</td>
                  <td className="hide-sm">{i.institution}</td>
                  <td className="num hide-sm">{i.quantity?.toLocaleString('pt-BR') ?? '—'}</td>
                  <td className="num hide-sm">{i.price ? brl(i.price, 2) : '—'}</td>
                  <td className="num">{brl(i.balance)}</td>
                  <td className="num">{total > 0 ? pct((i.balance / total) * 100) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {data.liabilities.length > 0 && (
        <div className="card">
          <h2><Ic icon={Building2} tone="coral" size="sm" />Dívidas</h2>
          <table>
            <thead><tr><th>Contrato</th><th className="num">Saldo devedor</th><th className="num hide-sm">Parcela</th><th className="num hide-sm">Parcelas restantes</th><th className="num">Taxa ao ano</th></tr></thead>
            <tbody>
              {data.liabilities.map((l) => (
                <tr key={l.id}>
                  <td>{l.name}<div className="muted">{l.institution}</div></td>
                  <td className="num">{brl(l.outstanding)}</td>
                  <td className="num hide-sm">{l.installment ? brl(l.installment, 2) : '—'}</td>
                  <td className="num hide-sm">{l.remainingInstallments ?? '—'}</td>
                  <td className="num">{l.annualRate !== null ? pct(l.annualRate) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
