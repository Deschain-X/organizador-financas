import { useState, type FormEvent } from 'react';
import type { Dashboard } from '../../shared/types';
import { foreignGain, investmentGain, maturityProjection, rateLabel } from '../../shared/history';
import { api, brl, dateBr, pct, usd } from '../api';

const pctSigned = (v: number) => `${v > 0 ? '+' : ''}${pct(v)}`;

export function Portfolio({ data }: { data: Dashboard }) {
  const rows = data.allocation;
  const total = data.netWorth.invested;
  const today = new Date().toLocaleDateString('sv-SE');
  const withOrig = data.investments.filter((i) => i.amountOriginal && i.amountOriginal > 0);
  const origSum = withOrig.reduce((s, i) => s + i.amountOriginal!, 0);
  const balWithOrig = withOrig.reduce((s, i) => s + i.balance, 0);
  const proj = new Map(data.investments.map((i) => [i.id, maturityProjection(i, today, data.rates)]));
  const fixedIncome = data.investments.filter((i) => i.assetClass === 'Renda fixa' || i.assetClass === 'Tesouro Direto');
  const projected = fixedIncome.filter((i) => proj.get(i.id));
  const fiToday = projected.reduce((s, i) => s + i.balance, 0);
  const fiGross = projected.reduce((s, i) => s + proj.get(i.id)!.gross, 0);
  const fiNet = projected.reduce((s, i) => s + proj.get(i.id)!.net, 0);
  // Bonds no exterior: em reais ao dólar de hoje, sem IR calculado.
  const bonds = data.investments.filter((i) => i.currency === 'USD' && proj.get(i.id));
  const bondsToday = bonds.reduce((s, i) => s + i.balance, 0);
  const bondsGross = bonds.reduce((s, i) => s + proj.get(i.id)!.gross, 0);
  const bondsUsd = (v: number) => (bonds[0]?.fxRate ? usd(v / bonds[0].fxRate, 0) : '');
  const missing = fixedIncome.length - projected.length;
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
        <h2>Alocação da carteira · {brl(total)}</h2>
        <div className="barlist">
          {rows.map((r) => (
            <div className="barrow" key={r.assetClass}>
              <span>{r.assetClass}</span>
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
        <div className="legend">
          <span><i style={{ background: 'var(--series-1)' }} />Atual</span>
          {hasTargets && <span><i className="tick" style={{ background: 'var(--text-primary)' }} />Meta</span>}
        </div>
        {!hasTargets && <p className="muted">Defina a alocação-alvo em Contas e ajustes para ver o que comprar a cada aporte.</p>}
      </div>

      {hasTargets && (
        <div className="card">
          <h2>Onde colocar o próximo aporte</h2>
          <form className="inline" onSubmit={simulate}>
            <label>Valor do aporte (R$)<input type="number" name="amount" min="1" step="any" required /></label>
            <button className="btn primary">Calcular</button>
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

      {(projected.length > 0 || bonds.length > 0) && (
        <div className="card">
          <h2>Renda fixa: vender hoje × manter até o vencimento</h2>
          <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
            <div className="tile">
              <div className="label">Valor de mercado hoje</div>
              <div className="value" style={{ fontSize: 22 }}>{brl(fiToday)}</div>
              <div className="sub">quanto recebe vendendo agora</div>
            </div>
            <div className="tile">
              <div className="label">No vencimento, líquido de IR</div>
              <div className="value" style={{ fontSize: 22 }}>{brl(fiNet)}</div>
              <div className="sub">bruto {brl(fiGross)}</div>
            </div>
            <div className="tile">
              <div className="label">A mais mantendo até o fim</div>
              <div className={`value ${fiNet - fiToday < 0 ? 'neg' : 'pos'}`} style={{ fontSize: 22 }}>{brl(fiNet - fiToday)}</div>
              <div className="sub">somando todos os vencimentos</div>
            </div>
          </div>
          {bonds.length > 0 && (
            <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, marginTop: 12 }}>
              <div className="tile">
                <div className="label">Bonds no exterior hoje</div>
                <div className="value" style={{ fontSize: 22 }}>{brl(bondsToday)}</div>
                <div className="sub">{bondsUsd(bondsToday)} · {bonds.length} bonds</div>
              </div>
              <div className="tile">
                <div className="label">No vencimento (estimativa, bruto)</div>
                <div className="value" style={{ fontSize: 22 }}>{brl(bondsGross)}</div>
                <div className="sub">{bondsUsd(bondsGross)}, ao dólar de hoje</div>
              </div>
              <div className="tile">
                <div className="label">A mais mantendo até o fim</div>
                <div className={`value ${bondsGross - bondsToday < 0 ? 'neg' : 'pos'}`} style={{ fontSize: 22 }}>{brl(bondsGross - bondsToday)}</div>
                <div className="sub">{bondsUsd(bondsGross - bondsToday)}</div>
              </div>
            </div>
          )}
          <p className="muted">
            {projected.length} títulos projetados com CDI de {pct(data.rates.cdi)} e IPCA de {pct(data.rates.ipca)} ao ano (mude em Contas e ajustes).
            {missing > 0 && ` ${missing} ${missing === 1 ? 'título ficou' : 'títulos ficaram'} de fora por não ter taxa ou vencimento informados.`}{' '}
            IR pela tabela regressiva; CRI, CRA, LCI e LCA são isentos. A projeção parte do valor aplicado na compra, pela taxa contratada, e não
            conta os juros que já caíram na sua conta. Quando o título já pagou juros ou amortizou parte do principal, ela parte do valor de hoje.
            {bonds.length > 0 &&
              ' Bonds no exterior: saldo de hoje crescendo pela rentabilidade anual mínima até o vencimento, em reais ao dólar de hoje e sem IR (no exterior são 15% sobre o ganho, Lei 14.754).'}
          </p>
        </div>
      )}

      <div className="card">
        <h2>Aplicações</h2>
        <div style={{ overflowX: 'auto' }}>
          <table>
            <thead>
              <tr>
                <th>Ativo</th>
                <th>Taxa</th>
                <th className="hide-sm">Compra · vencimento</th>
                <th className="num">Aplicado</th>
                <th className="num">Hoje (mercado)</th>
                <th className="num">Ganho</th>
                <th className="num">No vencimento</th>
                <th className="num hide-sm">% carteira</th>
              </tr>
            </thead>
            <tbody>
              {data.investments.map((i) => {
                const g = investmentGain(i, today);
                const p = proj.get(i.id);
                const fg = foreignGain(i);
                return (
                  <tr key={i.id}>
                    <td>
                      {i.code ? <b>{i.code}</b> : i.name}
                      <div className="muted">
                        {fg
                          ? `${i.code ? `${i.quantity?.toLocaleString('pt-BR', { maximumFractionDigits: 4 })} × ${usd(i.price ?? 0)} = ` : ''}${usd(fg.usdValue)} · dólar ${i.fxRate ? brl(i.fxRate, 2) : '—'} · `
                          : i.code && i.name !== i.code ? `${i.name} · ` : ''}
                        {i.assetClass} · {i.institution}
                      </div>
                    </td>
                    <td>{rateLabel(i) ?? <span className="muted">—</span>}</td>
                    <td className="hide-sm">
                      {i.purchaseDate ? dateBr(i.purchaseDate) : '—'}
                      {i.dueDate && <div className="muted">vence {dateBr(i.dueDate)}</div>}
                    </td>
                    <td className="num">{i.amountOriginal ? brl(i.amountOriginal) : '—'}</td>
                    <td className="num">{brl(i.balance)}</td>
                    <td className={`num ${g ? (g.gain < 0 ? 'neg' : 'pos') : fg?.usdPct != null ? (fg.usdPct < 0 ? 'neg' : 'pos') : ''}`}>
                      {fg && (fg.usdPct !== null || fg.fxPct !== null) ? (
                        <>
                          {fg.usdPct !== null ? `${pctSigned(fg.usdPct)} em US$` : ''}
                          <div className="muted">
                            {fg.usdGain !== null && `${fg.usdGain >= 0 ? '+' : ''}${usd(fg.usdGain, 0)}`}
                            {fg.fxPct !== null && ` · dólar ${pctSigned(fg.fxPct)}`}
                            {fg.brlPct !== null && ` · em R$ ${pctSigned(fg.brlPct)}`}
                          </div>
                        </>
                      ) : g ? (
                        <>
                          {pctSigned(g.totalPct)}
                          <div className="muted">{g.annualPct !== null ? `${pctSigned(g.annualPct)} a.a.` : brl(g.gain)}</div>
                        </>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="num">
                      {p ? (
                        <>
                          {brl(p.net)}
                          <div className="muted">
                            {p.foreign ? `estimativa, sem IR · ${i.fxRate ? usd(p.gross / i.fxRate, 0) : ''}` : p.exempt ? 'isento' : `bruto ${brl(p.gross)}`} · {p.gainVsToday >= 0 ? '+' : ''}{brl(p.gainVsToday)} vs hoje
                            {p.amortized && <div title="O valor de hoje está bem abaixo da curva: juros ou parte do principal já voltaram para a conta.">já pagou juros ou amortização: projetado do valor de hoje</div>}
                          </div>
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
                <th className="num">{projected.length > 0 ? brl(fiNet) : '—'}</th>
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
          <h2>Dívidas</h2>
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
