import { useEffect, useState } from 'react';
import type { Dashboard } from '../../shared/types';
import { viewOf } from '../../shared/model';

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

/** Os dados do app no modo escolhido, todos derivados da base única (shared/model.ts). */
export function valuedView(data: Dashboard, curve: boolean): Dashboard {
  return viewOf(data, curve ? 'curva' : 'mercado', todayBR());
}

export const todayBR = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });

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

