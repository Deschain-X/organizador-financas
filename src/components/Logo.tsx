/** Marca do app: barras que sobem num quadrado dourado, com um ponto de destaque. */
export function Logo({ size = 42 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 42 42" aria-hidden>
      <defs>
        <linearGradient id="logo-gold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#f0d27a" />
          <stop offset="55%" stopColor="#cf9c18" />
          <stop offset="100%" stopColor="#9c7108" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="40" height="40" rx="11" fill="url(#logo-gold)" />
      <rect x="1.5" y="1.5" width="39" height="39" rx="10.5" fill="none" stroke="rgb(255 255 255 / 0.45)" />
      <rect x="10" y="23" width="5.5" height="9" rx="1.6" fill="#071337" />
      <rect x="18.25" y="17" width="5.5" height="15" rx="1.6" fill="#071337" />
      <rect x="26.5" y="11" width="5.5" height="21" rx="1.6" fill="#0e2670" />
      <path d="M9 18.5 L17 13 L22 15.5 L31 8.5" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" opacity="0.9" />
      <circle cx="31" cy="8.5" r="2.2" fill="#fff" />
    </svg>
  );
}
