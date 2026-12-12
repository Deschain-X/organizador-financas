// Efeitos visuais: onda no clique dos botões e números que "contam" até o valor.
import { useEffect, useRef, useState } from 'react';

const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Mantido por compatibilidade: o efeito de onda no clique foi retirado (o André achou o brilho forte demais). */
export function installClickEffects() {}

/** Anima um número do valor anterior até o novo (começa do zero na primeira vez). */
export function useCountUp(target: number, ms = 900) {
  const [value, setValue] = useState(reduced() ? target : 0);
  const from = useRef(reduced() ? target : 0);
  useEffect(() => {
    if (reduced()) { setValue(target); return; }
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - start) / ms);
      const eased = 1 - Math.pow(1 - k, 3);
      const v = a + (target - a) * eased;
      setValue(v);
      from.current = v;
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return value;
}
