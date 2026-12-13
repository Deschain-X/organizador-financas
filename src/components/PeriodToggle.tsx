export type PeriodMode = 'mes' | 'ano';

/** Alternância Mês / Ano, usada em Gastos e Cartões. */
export function PeriodToggle({ value, onChange }: { value: PeriodMode; onChange: (m: PeriodMode) => void }) {
  return (
    <div className="period-toggle" role="group" aria-label="Período">
      <button aria-pressed={value === 'mes'} onClick={() => onChange('mes')}>Mês</button>
      <button aria-pressed={value === 'ano'} onClick={() => onChange('ano')}>Ano</button>
    </div>
  );
}
