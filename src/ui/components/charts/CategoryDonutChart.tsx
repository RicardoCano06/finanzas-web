import { useState, type CSSProperties } from 'react';
import type { CategoryBreakdownItem } from '../../../domain/analytics.ts';
import { formatGuarani, formatPercent } from '../../../domain/formatters.ts';
import { useCountUp } from '../../useCountUp.ts';
import { cn } from '../../cn.ts';

const SIZE = 200;
const CENTER = SIZE / 2;
const RADIUS = 64;
const STROKE = 22;
const CIRC = 2 * Math.PI * RADIUS;
const PALETTE = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)', 'var(--chart-5)', 'var(--chart-6)'];

function deltaLabel(delta: number | null): string {
  return delta === null ? 'nuevo' : formatPercent(delta, { signed: true });
}

/** Donut acotado + leyenda HTML: el SVG solo dibuja el anillo y el total central. */
export function CategoryDonutChart({ items, privacy, selectedCategoryId, onSelect }: {
  items: CategoryBreakdownItem[];
  privacy: boolean;
  selectedCategoryId: string | null;
  onSelect: (categoryId: string | null) => void;
}) {
  const [hovered, setHovered] = useState<number | null>(null);
  const total = items.reduce((sum, item) => sum + item.amount, 0);
  const countedTotal = useCountUp(total, { skip: privacy });
  let offset = 0;
  const segmentsKey = items.map((item) => (item.categoryId ?? '__none__') + ':' + Math.round(item.amount)).join('|');

  if (items.length === 0) {
    return (
      <div className="flex flex-col gap-4 md:flex-row md:items-center">
        <div className="mx-auto h-44 w-44 shrink-0 sm:h-48 sm:w-48">
          <svg viewBox={'0 0 ' + SIZE + ' ' + SIZE} className="h-full w-full" aria-hidden="true">
            <circle cx={CENTER} cy={CENTER} r={RADIUS} fill="none" stroke="var(--border-hairline)" strokeWidth={STROKE} />
            <text x={CENTER} y={CENTER} textAnchor="middle" fontSize={13} fill="var(--ink-muted)">Sin gastos</text>
          </svg>
        </div>
        <p className="text-sm text-[var(--ink-secondary)]">No hay gastos registrados en este período.</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 md:flex-row md:items-center">
      <div className="mx-auto h-44 w-44 shrink-0 sm:h-48 sm:w-48">
        <svg viewBox={'0 0 ' + SIZE + ' ' + SIZE} className="h-full w-full" aria-hidden="true">
          <g transform={'rotate(-90 ' + CENTER + ' ' + CENTER + ')'} key={segmentsKey} style={{ '--donut-circ': CIRC } as CSSProperties}>
            {items.map((item, index) => {
              const dash = (item.percentage / 100) * CIRC;
              const gap = dash > 4 ? 2.5 : 0;
              const segmentOffset = offset;
              offset += dash;
              const color = PALETTE[index % PALETTE.length] ?? 'var(--chart-1)';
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
                  className="donut-seg cursor-pointer transition-opacity"
                  style={{ '--i': index } as CSSProperties}
                  onMouseEnter={() => setHovered(index)}
                  onMouseLeave={() => setHovered(null)}
                  onClick={() => onSelect(selected ? null : (item.categoryId ?? '__none__'))}
                  onTouchStart={() => setHovered(index)}
                />
              );
            })}
          </g>
          <text x={CENTER} y={CENTER - 7} textAnchor="middle" fontSize={13} fill="var(--ink-secondary)">Total gastos</text>
          <text x={CENTER} y={CENTER + 15} textAnchor="middle" fontSize={(() => { const label = formatGuarani(total, { privacy }); return label.length > 13 ? 11 : label.length > 10 ? 13 : 16; })()} fontWeight={600} fill="var(--ink-primary)" className="tabular">{formatGuarani(countedTotal, { privacy })}</text>
        </svg>
      </div>

      <p className="sr-only">Total de gastos: {formatGuarani(total, { privacy })}</p>
      <ul className="flex min-w-0 flex-1 flex-col gap-1">
        {items.map((item, index) => {
          const key = item.categoryId ?? '__none__';
          const selected = selectedCategoryId === key;
          const color = PALETTE[index % PALETTE.length] ?? 'var(--chart-1)';
          return (
            <li key={key + '-' + index} className="min-w-0">
              <button
                type="button"
                onClick={() => onSelect(selected ? null : key)}
                aria-pressed={selected}
                className={cn(
                  'flex w-full min-w-0 flex-col gap-1 rounded-md border border-transparent px-2 py-1.5 text-left transition-colors hover:bg-[var(--bg-elevated)]',
                  selected ? 'border-[var(--border-strong)] bg-[var(--bg-elevated)]' : '',
                )}
              >
                <span className="flex min-w-0 items-center gap-2 text-sm">
                  <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: color }} aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate">{item.name}</span>
                  <span className="num shrink-0 text-[var(--ink-secondary)]">{formatPercent(item.percentage)}</span>
                  <span className={cn('num shrink-0 text-[11px]', item.deltaPercentage === null ? 'text-[var(--ink-muted)]' : item.deltaPercentage > 0 ? 'text-[var(--semantic-negative)]' : 'text-[var(--semantic-positive)]')}>{deltaLabel(item.deltaPercentage)}</span>
                </span>
                <span className="flex min-w-0 items-center gap-2">
                  <span className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                    <span className="grow-x block h-full rounded-full" style={{ width: item.percentage + '%', backgroundColor: color, '--i': index } as CSSProperties} />
                  </span>
                  <span className="num shrink-0 whitespace-nowrap text-xs text-[var(--ink-secondary)]">{formatGuarani(item.amount, { privacy })}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
