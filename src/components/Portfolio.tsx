import { useMemo, useState, type FormEvent } from 'react';
import { brandOf } from '../../shared/brands';
import { BrandMark } from './BrandLogo';
import type { Dashboard } from '../../shared/types';
import { fundProfile } from '../../shared/funds';
import { foreignGain, maturityProjection, rateLabel } from '../../shared/history';
import { api, brl, dateBr, pct, usd } from '../api';
import { AllocationStrip, classColor } from './Charts';
import { Money } from './Money';
import { Briefcase, Building2, ChartPie, ChevronDown, FileText, Sparkles, Target, Scale } from 'lucide-react';
import { Ic } from './Ic';
import { AssetReport } from './AssetReport';
import { CreditByIssuer, CreditWatch } from './CreditScore';
import { CreditBadge } from './CreditScore';
import { otherModeTotal } from '../../shared/model';
import { GlobalValuationToggle } from './Valuation';

const pctSigned = (v: number) => `${v > 0 ? '+' : ''}${pct(v)}`;

export function Portfolio({ data }: { data: Dashboard }) {
  const rows = data.allocation;
  const total = data.netWorth.invested;
  const today = new Date().toLocaleDateString('sv-SE');
  // Tudo vem da base única (shared/model.ts): valor no modo, custo, pagamentos recebidos, ganho e taxa esperada.
  const model = data.model!;
  const pos = (i: { id: string }) => model.byId.get(i.id);
  const gainOf = (i: { id: string }) => {
    const p = pos(i);
    return p && p.gain !== null ? { gain: p.gain, totalPct: p.gainPct!, annualPct: p.annualPct } : null;
  };
  const receivedSince = model.statementSince;
  const withOrig = model.positions.filter((p) => p.cost !== null);
  const origSum = withOrig.reduce((s, p) => s + p.cost!, 0);
  const balWithOrig = withOrig.reduce((s, p) => s + p.grossValue + p.received.interest, 0);
  const curveMode = model.mode === 'curva';
  const mkt = (i: { id: string; balance: number }) => pos(i)?.market ?? i.balance;
  const proj = new Map(data.investments.map((i) => [i.id, maturityProjection(i, today, data.rates)]));
  const fixedIncome = data.investments.filter((i) => i.assetClass === 'Renda fixa' || i.assetClass === 'Tesouro Direto');
  const projected = fixedIncome.filter((i) => proj.get(i.id));
  const fiToday = projected.reduce((s, i) => s + mkt(i), 0);
  const fiGross = projected.reduce((s, i) => s + proj.get(i.id)!.gross, 0);
  const fiNet = projected.reduce((s, i) => s + proj.get(i.id)!.net, 0);
  // Bonds no exterior: em reais ao dólar de hoje, sem IR calculado.
  const bonds = data.investments.filter((i) => i.currency === 'USD' && proj.get(i.id));
  const bondsToday = bonds.reduce((s, i) => s + mkt(i), 0);
  const bondsGross = bonds.reduce((s, i) => s + proj.get(i.id)!.gross, 0);
  const bondsUsd = (v: number) => (bonds[0]?.fxRate ? usd(v / bonds[0].fxRate, 0) : '');
  const missing = fixedIncome.length - projected.length;
  const max = Math.max(1, ...rows.flatMap((r) => [r.pct, r.targetPct ?? 0]));
  const hasTargets = rows.some((r) => r.targetPct !== null);
  const [openClass, setOpenClass] = useState<string | null>(null);
  const [classFilter, setClassFilter] = useState<string>('');
  const [report, setReport] = useState<string | null>(null);
  const [groupMode, setGroupMode] = useState<'tipo' | 'indexador'>('tipo');

  const expectedRate = (i: { id: string }) => pos(i)?.expectedRate ?? null;
  const weighted = (list: typeof data.investments) => {
    const known = list.filter((i) => expectedRate(i) !== null);
    const sum = known.reduce((s, i) => s + i.balance, 0);
    return { rate: sum > 0 ? known.reduce((s, i) => s + i.balance * expectedRate(i)!, 0) / sum : null, sum };
  };
  const classRate = (c: string) => weighted(data.investments.filter((i) => i.assetClass === c)).rate;
  const { rate: carteiraRate, sum: knownSum } = weighted(data.investments);
  const knownShare = total > 0 ? (knownSum / total) * 100 : 0;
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
      <div className="card alloc">
        <div className="alloc-head">
          <div style={{ flex: 1 }}>
            <h2 style={{ marginBottom: 4 }}><Ic icon={ChartPie} tone="gold" size="sm" />Sua carteira</h2>
            <div className="alloc-total"><Money value={total} /></div>
            {Math.abs(model.curveDelta) > 10 && <div className="muted">{curveMode ? `na curva; a mercado ${brl(otherModeTotal(model, total))}` : `a mercado; na curva ${brl(otherModeTotal(model, total))}`}</div>}
            <div className="muted">
              {carteiraRate !== null
                ? <>Rende cerca de <b className="pos">{pct(carteiraRate)} ao ano</b> {curveMode ? 'pelas taxas contratadas' : 'pelo valor de mercado até o vencimento'} ({pct(knownShare)} da carteira com taxa conhecida)</>
                : 'As taxas dos títulos aparecem quando o banco informa'}
            </div>
          </div>
          <GlobalValuationToggle />
        </div>
        <AllocationStrip rows={rows} />
        <div className="classes">
          {rows.map((r) => {
            const color = classColor(rows.filter((x) => x.value > 0).indexOf(r));
            const assets = data.investments.filter((i) => i.assetClass === r.assetClass).sort((x, y) => y.balance - x.balance);
            const open = openClass === r.assetClass;
            const cr = classRate(r.assetClass);
            const diff = r.targetPct !== null ? r.pct - r.targetPct : null;
            return (
              <div key={r.assetClass} className={`class ${open ? 'open' : ''}`} style={{ '--c': color } as React.CSSProperties}>
                <button className="class-head" onClick={() => setOpenClass(open ? null : r.assetClass)} aria-expanded={open}>
                  <span className="class-dot" />
                  <span className="class-name">
                    <b>{r.assetClass}</b>
                    <small>{assets.length} {assets.length === 1 ? 'ativo' : 'ativos'}{cr !== null && ` · rende ${pct(cr)} a.a.`}</small>
                  </span>
                  <span className="class-bar">
                    <i style={{ width: `${(r.pct / max) * 100}%` }} />
                    {r.targetPct !== null && <em style={{ left: `${(r.targetPct / max) * 100}%` }} title={`Meta ${pct(r.targetPct)}`} />}
                  </span>
                  <span className="class-num">
                    <b>{brl(r.value)}</b>
                    <small>
                      {pct(r.pct)}
                      {diff !== null && <span className={Math.abs(diff) <= 2 ? '' : diff > 0 ? 'neg' : 'pos'}> · meta {pct(r.targetPct!)}</span>}
                    </small>
                  </span>
                  <ChevronDown size={18} className="class-chev" />
                </button>
                {open && (
                  <div className="class-body">
                    {(() => {
                      const renderAsset = (i: (typeof assets)[number]) => {
                      const er = expectedRate(i);
                      const g = gainOf(i);
                      return (
                        <div key={i.id} className="asset">
                          <span className="asset-name">
                            <b>{i.code ?? i.name}</b>
                            <small>{i.code && i.name !== i.code ? `${i.name} · ` : ''}{i.institution}{i.dueDate ? ` · vence ${dateBr(i.dueDate)}` : ''}</small>
                            {pos(i) && <CreditBadge p={pos(i)!} />}
                            {fundProfile(i) && <small className="fund-desc">{fundProfile(i)!.description} Risco {fundProfile(i)!.risk}; {fundProfile(i)!.liquidity}.</small>}
                          </span>
                          <span className="asset-rate">
                            {rateLabel(i) ? <span className="rate-pill">{rateLabel(i)}</span> : fundProfile(i) ? <span className="rate-pill none" title={fundProfile(i)!.basis}>estimada: {fundProfile(i)!.basis}</span> : <span className="rate-pill none">{i.code ? 'renda variável' : 'taxa não informada'}</span>}
                            {er !== null && <small>≈ {pct(er)} ao ano</small>}
                          </span>
                          <span className="asset-num">
                            <b>{brl(i.balance)}</b>
                            <small className={g ? (g.gain < 0 ? 'neg' : 'pos') : ''}>
                              {g ? `${pctSigned(g.totalPct)} desde a compra${pos(i)?.gainEstimated ? ' (estimado pela taxa)' : ''}` : `${pct((i.balance / Math.max(1, r.value)) * 100)} da classe`}
                            </small>
                            {(() => {
                              const p = pos(i);
                              if (!p || Math.abs(p.curve - p.market) <= 10) return null;
                              return <small className="muted">{curveMode ? `a mercado ${brl(p.market)}` : `na curva ${brl(p.curve)}`}</small>;
                            })()}
                            <button className="report-btn" onClick={() => setReport(report === i.id ? null : i.id)} aria-expanded={report === i.id}>
                              <FileText size={13} strokeWidth={2} />{report === i.id ? 'Fechar relatório' : 'Relatório'}
                            </button>
                          </span>
                          {report === i.id && pos(i) && <AssetReport p={pos(i)!} model={model} cdiIndex={data.cdiIndex ?? []} />}
                        </div>
                      );
};
                      // Grupos dentro da classe, lidos da base única (tipo ou indexador de cada aplicação).
                      const byIndexer = r.assetClass === 'Tesouro Direto' || (r.assetClass === 'Renda fixa' && groupMode === 'indexador');
                      const keyOf = (i: (typeof assets)[number]) => (byIndexer ? pos(i)?.indexer : pos(i)?.subclass) ?? null;
                      const keys = [...new Set(assets.map(keyOf))];
                      const canIndex = r.assetClass === 'Renda fixa';
                      if (keys.length <= 1 && !canIndex) return assets.map(renderAsset);
                      // Maiores grupos primeiro.
                      const total = (k: string | null) => assets.filter((i) => keyOf(i) === k).reduce((t, i) => t + i.balance, 0);
                      keys.sort((x, y) => total(y) - total(x));
                      return (
                        <>
                          {canIndex && (
                            <div className="sub-toggle period-toggle" role="group" aria-label="Agrupar a renda fixa">
                              <button aria-pressed={!byIndexer} onClick={() => setGroupMode('tipo')}>Por tipo</button>
                              <button aria-pressed={byIndexer} onClick={() => setGroupMode('indexador')}>Por indexador</button>
                            </div>
                          )}
                          {keys.map((k) => {
                            const list = assets.filter((i) => keyOf(i) === k);
                            const sum = list.reduce((t, i) => t + i.balance, 0);
                            const w = weighted(list);
                            return (
                              <div key={k ?? 'outros'} className="sub-group">
                                <div className="sub-head">
                                  <b>{k ?? 'Outros'}</b>
                                  <small>{list.length} {list.length === 1 ? 'ativo' : 'ativos'}{w.rate !== null && ` · ≈ ${pct(w.rate)} a.a.`}</small>
                                  <span className="sub-num"><b>{brl(sum)}</b><small>{pct((sum / Math.max(1, r.value)) * 100)} da classe</small></span>
                                </div>
                                {list.map(renderAsset)}
                              </div>
                            );
                          })}
                        </>
                      );
                    })()}
                  </div>
                )}
              </div>
            );
          })}
        </div>
        {!hasTargets && <p className="muted">Defina a alocação-alvo em Contas e ajustes para ver o que comprar a cada aporte.</p>}
      </div>

      <CreditByIssuer model={model} />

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

      {(projected.length > 0 || bonds.length > 0) && (
        <div className="card">
          <h2><Ic icon={Scale} tone="gold" size="sm" />Renda fixa: vender hoje × manter até o vencimento</h2>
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
        <h2><Ic icon={Briefcase} tone="blue" size="sm" />Aplicações</h2>
        <div className="chips" style={{ marginBottom: 10 }}>
          <button className="chip" aria-pressed={!classFilter} onClick={() => setClassFilter('')}>Todas · {data.investments.length}</button>
          {rows.filter((r) => r.value > 0).map((r, idx) => (
            <button key={r.assetClass} className="chip" aria-pressed={classFilter === r.assetClass} onClick={() => setClassFilter(classFilter === r.assetClass ? '' : r.assetClass)}>
              <i className="dotc" style={{ background: classColor(idx), marginRight: 0 }} />{r.assetClass} · {data.investments.filter((i) => i.assetClass === r.assetClass).length}
            </button>
          ))}
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table className="apps-table">
            <thead>
              <tr>
                <th>Ativo</th>
                <th>Taxa</th>
                <th className="hide-sm">Compra · vencimento</th>
                <th className="num">Aplicado</th>
                <th className="num">Hoje ({curveMode ? 'na curva' : 'mercado'})</th>
                <th className="num">Ganho</th>
                <th className="num">No vencimento</th>
              </tr>
            </thead>
            <tbody>
              {data.investments.filter((i) => !classFilter || i.assetClass === classFilter).map((i) => {
                const g = gainOf(i);
                const p = proj.get(i.id);
                const fg = foreignGain(i);
                return (
                  <tr key={i.id}>
                    <td>
                      <span className="acct-tag big">{brandOf(i.name) && <BrandMark brand={brandOf(i.name)!} size={24} />}{i.code ? <b>{i.code}</b> : i.name}</span>
                      <div className="muted">
                        {fg
                          ? `${i.code ? `${i.quantity?.toLocaleString('pt-BR', { maximumFractionDigits: 4 })} × ${usd(i.price ?? 0)} = ` : ''}${usd(fg.usdValue)} · dólar ${i.fxRate ? brl(i.fxRate, 2) : '—'} · `
                          : i.code && i.name !== i.code ? `${i.name} · ` : ''}
                        {i.institution}
                      </div>
                      <span className="class-tag" style={{ '--c': classColor(rows.filter((x) => x.value > 0).findIndex((x) => x.assetClass === i.assetClass)) } as React.CSSProperties}>{i.assetClass}</span>
                    </td>
                    <td>
                      {rateLabel(i) ? <span className="rate-pill">{rateLabel(i)}</span> : <span className="muted">—</span>}
                      {expectedRate(i) !== null && <div className="muted">≈ {pct(expectedRate(i)!)} a.a.</div>}
                    </td>
                    <td className="hide-sm">
                      {pos(i)?.boughtOn ? dateBr(pos(i)!.boughtOn!) : '—'}
                      {i.dueDate && <div className="muted">vence {dateBr(i.dueDate)}</div>}
                    </td>
                    <td className="num">{pos(i)?.cost ? brl(pos(i)!.cost!) : '—'}{!i.amountOriginal && pos(i)?.cost ? <div className="muted">custo médio</div> : null}</td>
                    <td className="num">{brl(i.balance)}{total > 0 && <div className="muted">{pct((i.balance / total) * 100)} da carteira</div>}</td>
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
                          {pctSigned(g.totalPct)}{pos(i)?.gainEstimated && <span className="muted" title="Paga juros e foi comprado antes do início do extrato: o ganho é estimado pela taxa contratada."> est.</span>}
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
                            {p.amortized && <div title="O valor de hoje está bem abaixo da curva: juros ou parte do principal já voltaram para a conta. A projeção parte do valor de hoje.">já pagou juros ou amortizou</div>}
                          </div>
                        </>
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <th colSpan={3}>Total{withOrig.length < model.positions.length && <span className="muted"> (aplicado e ganho só dos {withOrig.length} com valor de compra)</span>}</th>
                <th className="num">{brl(origSum)}</th>
                <th className="num">{brl(total)}</th>
                <th className={`num ${balWithOrig - origSum < 0 ? 'neg' : 'pos'}`}>{origSum > 0 ? pctSigned((balWithOrig / origSum - 1) * 100) : '—'}<div className="muted">{brl(balWithOrig - origSum)}</div></th>
                <th className="num">{projected.length > 0 ? brl(fiNet) : '—'}</th>
              </tr>
            </tfoot>
          </table>
        </div>
        <p className="muted">
          Ganho = valor atual antes do IR + juros e rendimentos que já caíram na conta − aplicado (amortizações já saem do aplicado); "a.a." é o ganho convertido para o ano.
          {receivedSince && ` O extrato começa em ${dateBr(receivedSince)}: pagamentos anteriores não entram, então títulos mais antigos que pagam juros ainda aparecem com ganho menor.`}
        </p>
      </div>

      {data.liabilities.length > 0 && (
        <div className="card">
          <h2><Ic icon={Building2} tone="gold" size="sm" />Dívidas</h2>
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
      <CreditWatch />
    </div>
  );
}
