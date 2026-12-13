/** Marca do app: o sol do fim de tarde (laranja, rosa e dourado) no céu azul-arroxeado, com a linha do patrimônio subindo. */
export function Logo({ size = 42 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 42 42" aria-hidden>
      <defs>
        <linearGradient id="logo-night" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#1a1b4b" />
          <stop offset="100%" stopColor="#3a2476" />
        </linearGradient>
        <linearGradient id="logo-sun" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#f2a71b" />
          <stop offset="45%" stopColor="#f07a3a" />
          <stop offset="100%" stopColor="#d9408f" />
        </linearGradient>
        <clipPath id="logo-clip"><rect x="1" y="1" width="40" height="40" rx="10" /></clipPath>
      </defs>
      <rect x="1" y="1" width="40" height="40" rx="10" fill="url(#logo-night)" />
      <g clipPath="url(#logo-clip)">
        <circle cx="21" cy="24" r="12.5" fill="url(#logo-sun)" />
        <rect x="0" y="23.2" width="42" height="1.6" fill="#2a1f5e" />
        <rect x="0" y="27.4" width="42" height="2.1" fill="#31226a" />
        <rect x="0" y="32" width="42" height="2.8" fill="#382372" />
        <rect x="0" y="36.4" width="42" height="6" fill="#3a2476" />
        <path d="M7 31.5 L15.5 23 L21 27.5 L33 14.5" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="33" cy="14.5" r="2.6" fill="#fff" />
      </g>
      <rect x="1.5" y="1.5" width="39" height="39" rx="9.5" fill="none" stroke="rgb(255 255 255 / 0.28)" />
    </svg>
  );
}
