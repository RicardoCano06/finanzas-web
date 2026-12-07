import { useMemo } from 'react';
import { CalendarDays, ChevronDown } from 'lucide-react';
import { addMonths, normalizeMonth } from '../../domain/ledger.ts';
import { formatMonthYearPY, todayAsuncionIso } from '../../domain/formatters.ts';
import { cn } from '../cn.ts';

/**
 * Selector de mes con texto siempre en es-PY.
 * El <select> es el control real y ocupa toda la superficie táctil;
 * el texto visible evita que el navegador muestre "December" según el SO.
 */
export function MonthPicker({ month, onChange, className }: {
  month: string;
  onChange: (month: string) => void;
  className?: string;
}) {
  const options = useMemo(() => {
    const anchor = todayAsuncionIso().slice(0, 7);
    const values = new Set<string>();
    for (let offset = -48; offset <= 18; offset++) values.add(addMonths(anchor, offset));
    values.add(normalizeMonth(month));
    return [...values].sort();
  }, [month]);

  return (
    <div className={cn('relative inline-flex min-h-11 items-center gap-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-[var(--ink-primary)] focus-within:border-[var(--border-strong)] focus-within:ring-2 focus-within:ring-[var(--focus-ring)] focus-within:ring-offset-2 focus-within:ring-offset-[var(--bg-canvas)]', className)}>
      <CalendarDays size={16} aria-hidden="true" />
      <span aria-hidden="true" className="num whitespace-nowrap text-sm">{formatMonthYearPY(normalizeMonth(month))}</span>
      <ChevronDown size={14} aria-hidden="true" className="text-[var(--ink-muted)]" />
      <select
        aria-label="Seleccionar mes"
        name="month"
        lang="es-PY"
        value={normalizeMonth(month)}
        onChange={(event) => onChange(event.target.value)}
        className="absolute inset-0 h-full min-h-11 w-full cursor-pointer appearance-none opacity-0"
      >
        {options.map((value) => (
          <option key={value} value={value}>{formatMonthYearPY(value)}</option>
        ))}
      </select>
    </div>
  );
}
