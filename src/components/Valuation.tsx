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

/** Quanto a carteira vale a mais (ou a menos) na curva do que a mercado. */
export function curveDelta(data: Dashboard) {
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
  return data.investments.filter((i) => i.status !== 'withdrawn').reduce((s, i) => s + curveValue(i, today, data.rates) - i.balance, 0);
}

export function ValuationToggle({ curve, onChange, light }: { curve: boolean; onChange: (c: boolean) => void; light?: boolean }) {
  return (
    <div className={`period-toggle${light ? ' on-hero' : ''}`} role="group" aria-label="Como avaliar a renda fixa">
      <button aria-pressed={!curve} onClick={() => onChange(false)}>A mercado</button>
      <button aria-pressed={curve} onClick={() => onChange(true)}>Na curva</button>
    </div>
  );
}
