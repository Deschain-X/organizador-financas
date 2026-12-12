// Efeitos visuais: onda no clique dos botões, confete nos botões principais e números que "contam" até o valor.
import { useEffect, useRef, useState } from 'react';

const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const SPARKS = ['#cf9c18', '#e8c25a', '#1d4ed8', '#7d9ff0', '#0e2670'];

export function installClickEffects() {
  document.addEventListener('pointerdown', (e) => {
    if (reduced()) return;
    const el = (e.target as HTMLElement).closest<HTMLElement>('.btn, nav.tabs button, .chip');
    if (!el || (el as HTMLButtonElement).disabled) return;

    const r = el.getBoundingClientRect();
    const size = Math.max(r.width, r.height) * 2.2;
    const wave = document.createElement('span');
    wave.className = 'ripple';
    Object.assign(wave.style, { width: `${size}px`, height: `${size}px`, left: `${e.clientX - r.left - size / 2}px`, top: `${e.clientY - r.top - size / 2}px` });
    el.appendChild(wave);
    wave.addEventListener('animationend', () => wave.remove());

    if (el.classList.contains('primary')) {
      for (let i = 0; i < 7; i++) {
        const s = document.createElement('span');
        s.className = 'spark';
        s.style.background = SPARKS[i % SPARKS.length];
        const a = (Math.PI * 2 * i) / 7 + Math.random() * 0.5;
        const d = 34 + Math.random() * 26;
        s.style.left = `${e.clientX}px`;
        s.style.top = `${e.clientY}px`;
        s.style.setProperty('--dx', `${Math.cos(a) * d}px`);
        s.style.setProperty('--dy', `${Math.sin(a) * d}px`);
        s.style.setProperty('--rot', `${Math.round(Math.random() * 120 - 60)}deg`);
        document.body.appendChild(s);
        s.addEventListener('animationend', () => s.remove());
      }
    }
  });
}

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
