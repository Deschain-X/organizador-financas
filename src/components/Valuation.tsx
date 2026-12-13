import { useEffect, useState } from 'react';
import type { Dashboard } from '../../shared/types';
import { curveValue } from '../../shared/history';

// "A mercado" ou "Na curva": a escolha vale para o app todo (fica salva no navegador).
const KEY = 'valuation';
const EVENT = 'valuation-change';

export function useValuation(): [boolean, (curve: boolean) => void] {
  const [curve, setCurve] = useState(() => localStorage.getItem(KEY) === 'curva');
  useEffect(() => {
    const on = () => setCurve(localStorage.getItem(KEY) === 'curva');
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, []);
  const set = (c: boolean) => {
    localStorage.setItem(KEY, c ? 'curva' : 'mercado');
    window.dispatchEvent(new Event(EVENT));
  };
  return [curve, set];
}

/**
 * Os dados do app na forma escolhida. Na curva, cada aplicação vale pela taxa contratada e os totais,
 * a alocação, as projeções, o rendimento e a evolução mês a mês acompanham.
 */
export function valuedView(data: Dashboard, curve: boolean): Dashboard {
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
  const curved = data.investments.map((i) => (i.status === 'withdrawn' ? i : { ...i, balance: curveValue(i, today, data.rates) }));
  const delta = curved.reduce((s, i, k) => s + i.balance - data.investments[k].balance, 0);
  const valuation = { curve, delta, market: data.investments };
  if (!curve || Math.abs(delta) < 1) return { ...data, valuation };
  const byClass = new Map<string, number>();
  curved.forEach((i, k) => byClass.set(i.assetClass, (byClass.get(i.assetClass) ?? 0) + i.balance - data.investments[k].balance));
  const invested = data.netWorth.invested + delta;
  return {
    ...data,
    valuation,
    investments: curved,
    netWorth: { ...data.netWorth, invested, assets: data.netWorth.assets + delta, netWorth: data.netWorth.netWorth + delta },
    allocation: data.allocation.map((r) => {
      const value = r.value + (byClass.get(r.assetClass) ?? 0);
      const pct = invested > 0 ? (value / invested) * 100 : 0;
      return { ...r, value, pct, diff: r.targetPct !== null ? (r.targetPct / 100) * invested - value : r.diff };
    }),
    portfolioEarnings: data.portfolioEarningsCurve ?? data.portfolioEarnings,
    netWorthMonthly: data.netWorthMonthlyCurve?.length ? data.netWorthMonthlyCurve : data.netWorthMonthly,
  };
}

export function ValuationToggle({ curve, onChange, light }: { curve: boolean; onChange: (c: boolean) => void; light?: boolean }) {
  return (
    <div className={`period-toggle${light ? ' on-hero' : ''}`} role="group" aria-label="Como avaliar a renda fixa">
      <button aria-pressed={!curve} onClick={() => onChange(false)}>A mercado</button>
      <button aria-pressed={curve} onClick={() => onChange(true)}>Na curva</button>
    </div>
  );
}

/** Alternador já ligado à escolha salva. */
export function GlobalValuationToggle({ light }: { light?: boolean }) {
  const [curve, set] = useValuation();
  return <ValuationToggle curve={curve} onChange={set} light={light} />;
}

/**
 * Taxa ao ano olhando o valor de mercado: se o papel vale menos que na curva, quem fica com ele até o
 * vencimento ganha a taxa contratada mais a diferença (e vice-versa). Na curva, é a taxa contratada.
 */
export function rateAtValue(i: Dashboard['investments'][number], contracted: number, data: Dashboard): number {
  if (data.valuation?.curve || !i.dueDate || i.balance <= 0) return contracted;
  if (i.assetClass !== 'Renda fixa' && i.assetClass !== 'Tesouro Direto') return contracted;
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
  const years = (Date.parse(i.dueDate) - Date.parse(today)) / (365 * 86_400_000);
  if (years < 0.5) return contracted;
  const c = curveValue(i, today, data.rates);
  return ((1 + contracted / 100) * (c / i.balance) ** (1 / years) - 1) * 100;
}
