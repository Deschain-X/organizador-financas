/** Marca do app: barras que sobem num quadrado em degradê de pôr do sol (azul, roxo, rosa, laranja e dourado), com um ponto de destaque. */
export function Logo({ size = 42 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 42 42" aria-hidden>
      <defs>
        <linearGradient id="logo-gold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#4553d6" />
          <stop offset="30%" stopColor="#8f3fc4" />
          <stop offset="55%" stopColor="#d9408f" />
          <stop offset="80%" stopColor="#f07a3a" />
          <stop offset="100%" stopColor="#f2a71b" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="40" height="40" rx="8" fill="url(#logo-gold)" />
      <rect x="1.5" y="1.5" width="39" height="39" rx="7.5" fill="none" stroke="rgb(255 255 255 / 0.45)" />
      <rect x="10" y="23" width="5.5" height="9" rx="1.6" fill="#fff" opacity="0.92" />
      <rect x="18.25" y="17" width="5.5" height="15" rx="1.6" fill="#fff" opacity="0.92" />
      <rect x="26.5" y="11" width="5.5" height="21" rx="1.6" fill="#fff" />
      <path d="M9 18.5 L17 13 L22 15.5 L31 8.5" fill="none" stroke="#121230" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" opacity="0.85" />
      <circle cx="31" cy="8.5" r="2.2" fill="#121230" />
    </svg>
  );
}
