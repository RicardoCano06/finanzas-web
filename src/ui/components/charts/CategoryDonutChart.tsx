import { useState } from 'react';
import type { CategoryBreakdownItem } from '../../../domain/analytics.ts';
import { formatPyg } from '../../../domain/currency.ts';
import { cn } from '../../cn.ts';

const SIZE = 240;
const CENTER = SIZE / 2;
const RADIUS = 86;
const STROKE = 26;
const CIRC = 2 * Math.PI * RADIUS;
const PALETTE = ['#10B981', '#F59E0B', '#F43F5E', '#60A5FA', '#A78BFA', '#34D399', '#FB923C', '#38BDF8'];

function deltaLabel(delta: number | null): string {
  if (delta === null) return 'nuevo';
  const rounded = Math.round(delta);
  return (rounded > 0 ? '+' : '') + rounded + '%';
}

/** Donut SVG interactivo con total al centro y ranking seleccionable con delta vs. período previo. */
export function CategoryDonutChart({ items, privacy, selectedCategoryId, onSelect }: {
  items: CategoryBreakdownItem[];
  privacy: boolean;
  selectedCategoryId: string | null;
  onSelect: (categoryId: string | null) => void;
}) {
  const [hovered, setHovered] = useState<number | null>(null);
  const total = items.reduce((sum, item) => sum + item.amount, 0);
  let offset = 0;

  if (items.length === 0) {
    return (
      <div className="grid gap-4 sm:grid-cols-[220px_1fr] sm:items-center">
        <svg viewBox={'0 0 ' + SIZE + ' ' + SIZE} className="mx-auto h-auto w-full max-w-[220px]" role="img" aria-label="Sin gastos en el período">
          <circle cx={CENTER} cy={CENTER} r={RADIUS} fill="none" stroke="#1F2937" strokeWidth={STROKE} />
          <text x={CENTER} y={CENTER} textAnchor="middle" fontSize={13} fill="#8A94A6">Sin gastos</text>
        </svg>
        <p className="text-sm text-[var(--ink-muted)]">No hay gastos registrados en este período.</p>
      </div>
    );
  }

  return (
    <div className="grid gap-4 sm:grid-cols-[220px_1fr] sm:items-start">
      <div className="relative mx-auto w-full max-w-[220px]">
        <svg viewBox={'0 0 ' + SIZE + ' ' + SIZE} className="h-auto w-full" role="img" aria-label={'Distribución por categoría. Total ' + formatPyg(total, privacy)}>
          <g transform="rotate(-90 120 120)">
            {items.map((item, index) => {
              const dash = (item.percentage / 100) * CIRC;
              const gap = dash > 4 ? 2.5 : 0;
              const segmentOffset = offset;
              offset += dash;
              const color = item.color && item.color !== '#000000' ? item.color : (PALETTE[index % PALETTE.length] ?? '#10B981');
              const selected = selectedCategoryId === (item.categoryId ?? '__none__');
              const dimmed = selectedCategoryId !== null && !selected;
              return (
                <circle
                  key={(item.categoryId ?? '__none__') + '-' + index}
                  cx={CENTER}
                  cy={CENTER}
                  r={RADIUS}
                  fill="none"
                  stroke={color}
                  strokeWidth={STROKE}
                  strokeDasharray={Math.max(0, dash - gap) + ' ' + CIRC}
                  strokeDashoffset={-segmentOffset}
                  opacity={dimmed ? 0.3 : hovered === null || hovered === index ? 1 : 0.55}
                  tabIndex={0}
                  role="img"
                  aria-label={item.name + ': ' + formatPyg(item.amount, privacy) + ', ' + item.percentage.toFixed(1) + ' por ciento'}
                  className="cursor-pointer outline-offset-4"
                  onMouseEnter={() => setHovered(index)}
                  onMouseLeave={() => setHovered(null)}
                  onFocus={() => setHovered(index)}
                  onBlur={() => setHovered(null)}
                  onClick={() => onSelect(selected ? null : (item.categoryId ?? '__none__'))}
                  onTouchStart={() => setHovered(index)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      onSelect(selected ? null : (item.categoryId ?? '__none__'));
                    }
                  }}
                />
              );
            })}
          </g>
          <text x={CENTER} y={CENTER - 4} textAnchor="middle" fontSize={13} fill="#9CA3AF">Total gastos</text>
          <text x={CENTER} y={CENTER + 16} textAnchor="middle" fontSize={15} fontWeight={600} fill="#F9FAFB" className="tabular">{formatPyg(total, privacy)}</text>
        </svg>
      </div>

      <ul className="flex max-h-[320px] flex-col gap-1 overflow-y-auto pr-1">
        {items.map((item, index) => {
          const key = item.categoryId ?? '__none__';
          const selected = selectedCategoryId === key;
          const color = item.color && item.color !== '#000000' ? item.color : (PALETTE[index % PALETTE.length] ?? '#10B981');
          return (
            <li key={key + '-' + index}>
              <button
                type="button"
                onClick={() => onSelect(selected ? null : key)}
                aria-pressed={selected}
                className={cn(
                  'flex w-full flex-col gap-1 rounded-lg border border-transparent px-2 py-1.5 text-left transition-colors hover:bg-[var(--surface-2)]',
                  selected ? 'border-[var(--emerald)]/50 bg-[var(--surface-2)]' : '',
                )}
              >
                <span className="flex items-center gap-2 text-sm">
                  <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: color }} aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate">{item.name}</span>
                  <span className="num shrink-0 text-[var(--ink-muted)]">{item.percentage.toFixed(1)}%</span>
                  <span className={cn('num shrink-0 text-[11px]', item.deltaPercentage === null ? 'text-[var(--ink-subtle)]' : item.deltaPercentage > 0 ? 'text-[var(--coral)]' : 'text-[var(--emerald)]')}>{deltaLabel(item.deltaPercentage)}</span>
                </span>
                <span className="flex items-center gap-2">
                  <span className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-[var(--bg)]">
                    <span className="block h-full rounded-full" style={{ width: item.percentage + '%', backgroundColor: color }} />
                  </span>
                  <span className="num shrink-0 text-xs text-[var(--ink-muted)]">{formatPyg(item.amount, privacy)}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
