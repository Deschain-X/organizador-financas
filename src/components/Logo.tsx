/** Marca do app: três moedas empilhadas em azul e dourado, no traço dos ícones. */
export function Logo({ size = 44 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 44 44" aria-hidden>
      <rect x="1" y="1" width="42" height="42" rx="12" fill="rgb(255 255 255 / 0.12)" stroke="rgb(255 255 255 / 0.3)" />
      <ellipse cx="22" cy="30" rx="11" ry="4" fill="none" stroke="#e8c25a" strokeWidth="2" />
      <path d="M11 25v5M33 25v5" stroke="#e8c25a" strokeWidth="2" strokeLinecap="round" />
      <ellipse cx="22" cy="25" rx="11" ry="4" fill="#cf9c18" stroke="#e8c25a" strokeWidth="2" />
      <ellipse cx="22" cy="17" rx="8" ry="3" fill="none" stroke="#fff" strokeWidth="2" />
      <path d="M14 13.5v3.5M30 13.5v3.5" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
      <ellipse cx="22" cy="13.5" rx="8" ry="3" fill="#1d4ed8" stroke="#fff" strokeWidth="2" />
    </svg>
  );
}
