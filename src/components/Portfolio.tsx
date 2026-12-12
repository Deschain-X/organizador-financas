import { useState, type FormEvent } from 'react';
import type { Dashboard } from '../../shared/types';
import { investmentGain, rateLabel } from '../../shared/history';
import { api, brl, dateBr, pct } from '../api';
import { AllocationDonut, CLASS_COLORS } from './Charts';
import { Money } from './Money';
import { Briefcase, Building2, ChartPie, Sparkles, Target } from 'lucide-react';
import { Ic } from './Ic';

const pctSigned = (v: number) => `${v > 0 ? '+' : ''}${pct(v)}`;

export function Portfolio({ data }: { data: Dashboard }) {
  const rows = data.allocation;
  const total = data.netWorth.invested;
  const today = new Date().toLocaleDateString('sv-SE');
  const withOrig = data.investments.filter((i) => i.amountOriginal && i.amountOriginal > 0);
  const origSum = withOrig.reduce((s, i) => s + i.amountOriginal!, 0);
  const balWithOrig = withOrig.reduce((s, i) => s + i.balance, 0);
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
              <tr>
                <th>Ativo</th>
                <th>Taxa</th>
                <th className="hide-sm">Compra · vencimento</th>
                <th className="num">Aplicado</th>
                <th className="num">Atual</th>
                <th className="num">Ganho</th>
                <th className="num hide-sm">% carteira</th>
              </tr>
            </thead>
            <tbody>
              {data.investments.map((i) => {
                const g = investmentGain(i, today);
                return (
                  <tr key={i.id}>
                    <td>
                      {i.code ? <b>{i.code}</b> : i.name}
                      <div className="muted">{i.code && i.name !== i.code ? `${i.name} · ` : ''}{i.assetClass} · {i.institution}</div>
                    </td>
                    <td>{rateLabel(i) ?? <span className="muted">—</span>}</td>
                    <td className="hide-sm">
                      {i.purchaseDate ? dateBr(i.purchaseDate) : '—'}
                      {i.dueDate && <div className="muted">vence {dateBr(i.dueDate)}</div>}
                    </td>
                    <td className="num">{i.amountOriginal ? brl(i.amountOriginal) : '—'}</td>
                    <td className="num">{brl(i.balance)}</td>
                    <td className={`num ${g ? (g.gain < 0 ? 'neg' : 'pos') : ''}`}>
                      {g ? (
                        <>
                          {pctSigned(g.totalPct)}
                          <div className="muted">{g.annualPct !== null ? `${pctSigned(g.annualPct)} a.a.` : brl(g.gain)}</div>
                        </>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="num hide-sm">{total > 0 ? pct((i.balance / total) * 100) : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <th colSpan={3}>Total{withOrig.length < data.investments.length && <span className="muted"> (aplicado e ganho só dos {withOrig.length} com valor de compra)</span>}</th>
                <th className="num">{brl(origSum)}</th>
                <th className="num">{brl(total)}</th>
                <th className={`num ${balWithOrig - origSum < 0 ? 'neg' : 'pos'}`}>{origSum > 0 ? pctSigned((balWithOrig / origSum - 1) * 100) : '—'}<div className="muted">{brl(balWithOrig - origSum)}</div></th>
                <th className="hide-sm" />
              </tr>
            </tfoot>
          </table>
        </div>
        <p className="muted">
          Ganho = valor atual contra o aplicado; "a.a." é o ganho convertido para o ano. Títulos que já pagaram juros ou amortizaram parte do valor
          (comum em CRI, CRA e debêntures) aparecem com ganho menor ou negativo, porque esse dinheiro já voltou para a conta.
        </p>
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
