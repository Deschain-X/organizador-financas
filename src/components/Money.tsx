import { brl } from '../api';
import { useCountUp } from '../fx';

/** Valor em reais que sobe animado até o número certo. */
export function Money({ value, digits = 0 }: { value: number; digits?: number }) {
  const v = useCountUp(value);
  return <>{brl(v, digits)}</>;
}
