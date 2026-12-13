/** Marca do app: anel em cinco fatias (azul, roxo, rosa, laranja e dourado), como uma carteira dividida, com brilho e sombra. */
export function Logo({ size = 42 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 42 42" aria-hidden>
      <defs>
      <radialGradient id="logobg" cx="30%" cy="22%" r="95%">
      <stop offset="0%" stopColor="#2c2a6e"/>
      <stop offset="55%" stopColor="#17173f"/>
      <stop offset="100%" stopColor="#0f0f2a"/>
      </radialGradient>
      <linearGradient id="logog0" gradientUnits="userSpaceOnUse" x1="22.138" y1="9.657" x2="31.187" y2="26.117">
      <stop offset="0%" stopColor="#7f8cf5"/>
      <stop offset="55%" stopColor="#4553d6"/>
      <stop offset="100%" stopColor="#4553d6"/>
      </linearGradient>
      <linearGradient id="logog1" gradientUnits="userSpaceOnUse" x1="29.967" y1="28.039" x2="16.533" y2="31.488">
      <stop offset="0%" stopColor="#b872e6"/>
      <stop offset="55%" stopColor="#8f3fc4"/>
      <stop offset="100%" stopColor="#8f3fc4"/>
      </linearGradient>
      <linearGradient id="logog2" gradientUnits="userSpaceOnUse" x1="14.538" y1="30.392" x2="9.608" y2="21.424">
      <stop offset="0%" stopColor="#f27db8"/>
      <stop offset="55%" stopColor="#d9408f"/>
      <stop offset="100%" stopColor="#d9408f"/>
      </linearGradient>
      <linearGradient id="logog3" gradientUnits="userSpaceOnUse" x1="9.751" y1="19.152" x2="13.412" y2="12.492">
      <stop offset="0%" stopColor="#ff9d6b"/>
      <stop offset="55%" stopColor="#f07a3a"/>
      <stop offset="100%" stopColor="#f07a3a"/>
      </linearGradient>
      <linearGradient id="logog4" gradientUnits="userSpaceOnUse" x1="15.253" y1="11.154" x2="19.862" y2="9.657">
      <stop offset="0%" stopColor="#ffcf5c"/>
      <stop offset="55%" stopColor="#f2a71b"/>
      <stop offset="100%" stopColor="#f2a71b"/>
      </linearGradient>
      </defs>
      <rect x="1" y="1" width="40" height="40" rx="10" fill="url(#logobg)"/>
      <rect x="1.5" y="1.5" width="39" height="39" rx="9.5" fill="none" stroke="#fff" strokeOpacity="0.2"/>
      <circle cx="21" cy="21" r="11.399999999999999" fill="none" stroke="#000" strokeOpacity="0.28" strokeWidth="6.4" transform="translate(0 0.9)"/>
      <path d="M23.940 6.699A14.6 14.6 0 0 1 34.650 26.181Q34.047 27.553 32.706 26.880L29.668 25.354Q28.328 24.681 28.875 23.286A8.2 8.2 0 0 0 23.289 13.126Q21.819 12.841 21.968 11.348L22.308 7.965Q22.458 6.473 23.940 6.699Z" fill="url(#logog0)"/>
      <path d="M23.672 7.818A13.45 13.45 0 0 1 33.562 25.807" fill="none" stroke="#fff" strokeOpacity="0.38" strokeWidth="0.7" strokeLinecap="round"/>
      <path d="M31.500 31.145A14.6 14.6 0 0 1 16.687 34.948Q15.279 34.432 15.867 33.052L17.199 29.924Q17.787 28.544 19.213 29.003A8.2 8.2 0 0 0 26.422 27.152Q27.450 26.063 28.630 26.989L31.305 29.088Q32.485 30.015 31.500 31.145Z" fill="url(#logog1)"/>
      <path d="M30.698 30.319A13.45 13.45 0 0 1 16.991 33.839" fill="none" stroke="#fff" strokeOpacity="0.38" strokeWidth="0.7" strokeLinecap="round"/>
      <path d="M11.534 32.116A14.6 14.6 0 0 1 6.543 23.036Q6.410 21.543 7.909 21.487L11.307 21.360Q12.806 21.305 12.998 22.790A8.2 8.2 0 0 0 15.201 26.797Q16.352 27.755 15.502 28.991L13.575 31.792Q12.724 33.028 11.534 32.116Z" fill="url(#logog2)"/>
      <path d="M12.308 31.264A13.45 13.45 0 0 1 7.676 22.839" fill="none" stroke="#fff" strokeOpacity="0.38" strokeWidth="0.7" strokeLinecap="round"/>
      <path d="M6.912 17.168A14.6 14.6 0 0 1 10.216 11.158Q11.282 10.104 12.280 11.224L14.544 13.761Q15.542 14.880 14.520 15.975A8.2 8.2 0 0 0 13.285 18.221Q12.908 19.671 11.428 19.428L8.073 18.876Q6.593 18.633 6.912 17.168Z" fill="url(#logog3)"/>
      <path d="M8.012 17.505A13.45 13.45 0 0 1 11.090 11.906" fill="none" stroke="#fff" strokeOpacity="0.38" strokeWidth="0.7" strokeLinecap="round"/>
      <path d="M14.972 7.702A14.6 14.6 0 0 1 18.060 6.699Q19.542 6.473 19.692 7.965L20.032 11.348Q20.181 12.841 18.711 13.126A8.2 8.2 0 0 0 18.224 13.284Q16.867 13.918 16.110 12.623L14.397 9.686Q13.640 8.391 14.972 7.702Z" fill="url(#logog4)"/>
      <path d="M15.414 8.765A13.45 13.45 0 0 1 18.328 7.818" fill="none" stroke="#fff" strokeOpacity="0.38" strokeWidth="0.7" strokeLinecap="round"/>
    </svg>
  );
}
