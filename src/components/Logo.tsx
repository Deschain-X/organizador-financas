/** Marca do app: anel de cinco fatias iguais (azul, roxo, rosa, laranja e dourado) sobre um céu de fim de tarde, com borda em degradê. */
export function Logo({ size = 42 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 42 42" aria-hidden>
      <defs>
      <linearGradient id="logobg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stopColor="#14143a"/>
      <stop offset="55%" stopColor="#2a1d63"/>
      <stop offset="100%" stopColor="#5a2488"/>
      </linearGradient>
      <radialGradient id="logoglow" cx="50%" cy="112%" r="75%">
      <stop offset="0%" stopColor="#f2a71b" stopOpacity="0.85"/>
      <stop offset="35%" stopColor="#f07a3a" stopOpacity="0.55"/>
      <stop offset="65%" stopColor="#d9408f" stopOpacity="0.3"/>
      <stop offset="100%" stopColor="#d9408f" stopOpacity="0"/>
      </radialGradient>
      <linearGradient id="logobd" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stopColor="#7f8cf5"/>
      <stop offset="35%" stopColor="#b872e6"/>
      <stop offset="60%" stopColor="#f27db8"/>
      <stop offset="82%" stopColor="#ff9d6b"/>
      <stop offset="100%" stopColor="#ffcf5c"/>
      </linearGradient>
      <linearGradient id="logosh" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stopColor="#fff" stopOpacity="0.22"/>
      <stop offset="45%" stopColor="#fff" stopOpacity="0"/>
      </linearGradient>
      <clipPath id="logocp">
      <rect x="1" y="1" width="40" height="40" rx="10"/>
      </clipPath>
      <linearGradient id="logog0" gradientUnits="userSpaceOnUse" x1="22.148" y1="9.557" x2="31.528" y2="16.372">
      <stop offset="0%" stopColor="#7f8cf5"/>
      <stop offset="55%" stopColor="#4553d6"/>
      <stop offset="100%" stopColor="#4553d6"/>
      </linearGradient>
      <linearGradient id="logog1" gradientUnits="userSpaceOnUse" x1="32.237" y1="18.556" x2="28.655" y2="29.582">
      <stop offset="0%" stopColor="#b872e6"/>
      <stop offset="55%" stopColor="#8f3fc4"/>
      <stop offset="100%" stopColor="#8f3fc4"/>
      </linearGradient>
      <linearGradient id="logog2" gradientUnits="userSpaceOnUse" x1="26.797" y1="30.932" x2="15.203" y2="30.932">
      <stop offset="0%" stopColor="#f27db8"/>
      <stop offset="55%" stopColor="#d9408f"/>
      <stop offset="100%" stopColor="#d9408f"/>
      </linearGradient>
      <linearGradient id="logog3" gradientUnits="userSpaceOnUse" x1="13.345" y1="29.582" x2="9.763" y2="18.556">
      <stop offset="0%" stopColor="#ff9d6b"/>
      <stop offset="55%" stopColor="#f07a3a"/>
      <stop offset="100%" stopColor="#f07a3a"/>
      </linearGradient>
      <linearGradient id="logog4" gradientUnits="userSpaceOnUse" x1="10.472" y1="16.372" x2="19.852" y2="9.557">
      <stop offset="0%" stopColor="#ffcf5c"/>
      <stop offset="55%" stopColor="#f2a71b"/>
      <stop offset="100%" stopColor="#f2a71b"/>
      </linearGradient>
      </defs>
      <rect x="1" y="1" width="40" height="40" rx="10" fill="url(#logobg)"/>
      <rect x="1" y="1" width="40" height="40" rx="10" fill="url(#logoglow)"/>
      <path d="M1 11a10 10 0 0 1 10-10h20a10 10 0 0 1 10 10v7c-12-4.5-28-4.5-40 0z" fill="url(#logosh)" clipPath="url(#logocp)"/>
      <rect x="1.6" y="1.6" width="38.8" height="38.8" rx="9.4" fill="none" stroke="url(#logobd)" strokeWidth="1.2" strokeOpacity="0.75"/>
      <circle cx="21" cy="21" r="11.5" fill="none" stroke="#000" strokeOpacity="0.3" strokeWidth="5.800000000000001" transform="translate(0 0.9)"/>
      <path d="M23.920 6.899A14.4 14.4 0 0 1 33.509 13.866Q34.183 15.205 32.809 15.809L30.246 16.936Q28.873 17.539 28.153 16.225A8.6 8.6 0 0 0 23.330 12.722Q21.859 12.443 22.008 10.950L22.288 8.164Q22.438 6.672 23.920 6.899Z" fill="url(#logog0)"/>
      <path d="M23.632 8.014A13.25 13.25 0 0 1 32.537 14.484" fill="none" stroke="#fff" strokeOpacity="0.38" strokeWidth="0.7" strokeLinecap="round"/>
      <path d="M35.313 19.419A14.4 14.4 0 0 1 31.650 30.692Q30.585 31.747 29.586 30.627L27.723 28.538Q26.724 27.418 27.751 26.327A8.6 8.6 0 0 0 29.593 20.658Q29.404 19.172 30.869 18.853L33.605 18.258Q35.071 17.940 35.313 19.419Z" fill="url(#logog1)"/>
      <path d="M34.164 19.491A13.25 13.25 0 0 1 30.763 29.959" fill="none" stroke="#fff" strokeOpacity="0.38" strokeWidth="0.7" strokeLinecap="round"/>
      <path d="M26.926 34.124A14.4 14.4 0 0 1 15.074 34.124Q13.741 33.437 14.497 32.141L15.909 29.723Q16.665 28.427 18.020 29.067A8.6 8.6 0 0 0 23.980 29.067Q25.335 28.427 26.091 29.723L27.503 32.141Q28.259 33.437 26.926 34.124Z" fill="url(#logog2)"/>
      <path d="M26.503 33.053A13.25 13.25 0 0 1 15.497 33.053" fill="none" stroke="#fff" strokeOpacity="0.38" strokeWidth="0.7" strokeLinecap="round"/>
      <path d="M10.350 30.692A14.4 14.4 0 0 1 6.687 19.419Q6.929 17.940 8.395 18.258L11.131 18.853Q12.596 19.172 12.407 20.658A8.6 8.6 0 0 0 14.249 26.327Q15.276 27.418 14.277 28.538L12.414 30.627Q11.415 31.747 10.350 30.692Z" fill="url(#logog3)"/>
      <path d="M11.237 29.959A13.25 13.25 0 0 1 7.836 19.491" fill="none" stroke="#fff" strokeOpacity="0.38" strokeWidth="0.7" strokeLinecap="round"/>
      <path d="M8.491 13.866A14.4 14.4 0 0 1 18.080 6.899Q19.562 6.672 19.712 8.164L19.992 10.950Q20.141 12.443 18.670 12.722A8.6 8.6 0 0 0 13.847 16.225Q13.127 17.539 11.754 16.936L9.191 15.809Q7.817 15.205 8.491 13.866Z" fill="url(#logog4)"/>
      <path d="M9.463 14.484A13.25 13.25 0 0 1 18.368 8.014" fill="none" stroke="#fff" strokeOpacity="0.38" strokeWidth="0.7" strokeLinecap="round"/>
    </svg>
  );
}
