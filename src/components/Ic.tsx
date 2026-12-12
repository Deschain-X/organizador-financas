import type { LucideIcon } from 'lucide-react';

export type Tone = 'blue' | 'gold' | 'teal' | 'coral' | 'violet' | 'navy' | 'green' | 'muted';

/** Ícone de traço dentro de um quadradinho colorido. A cor identifica a seção. */
export function Ic({ icon: I, tone = 'blue', size }: { icon: LucideIcon; tone?: Tone; size?: 'sm' | 'lg' }) {
  const px = size === 'sm' ? 15 : size === 'lg' ? 22 : 18;
  return (
    <span className={`ic ${tone} ${size ?? ''}`} aria-hidden>
      <I size={px} strokeWidth={1.8} />
    </span>
  );
}
