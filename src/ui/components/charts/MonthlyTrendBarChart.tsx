import { useState, type CSSProperties } from 'react';
import type { MonthlyTrendPoint } from '../../../domain/analytics.ts';
import { formatGuarani, formatMonthYearPY } from '../../../domain/formatters.ts';
import { ChartTooltip } from './ChartTooltip.tsx';
import { useChartSize } from './useChartSize.ts';
import { CHART, SERIES_COLORS, formatAxis, niceMax, percentOf } from './chartUtils.ts';

type SeriesKey = 'income' | 'expense' | 'savings';
const KEYS: SeriesKey[] = ['income', 'expense', 'savings'];
const LABELS: Record<SeriesKey, string> = { income: 'Ingresos', expense: 'Gastos', savings: 'Ahorro' };

const PAD_LEFT = 66;
const PAD_RIGHT = 8;
const PAD_TOP = 18;
const PAD_BOTTOM = 38;

/** Barras agrupadas por mes con leyenda interactiva (oculta series) y tooltip por mes. */
export function MonthlyTrendBarChart({ data, privacy }: { data: MonthlyTrendPoint[]; privacy: boolean }) {
  const { containerRef, width, height } = useChartSize(640, 210);
  const [hidden, setHidden] = useState<Record<SeriesKey, boolean>>({ income: false, expense: false, savings: false });
  const [active, setActive] = useState<number | null>(null);

  const plotWidth = Math.max(120, width - PAD_LEFT - PAD_RIGHT);
  const plotHeight = Math.max(80, height - PAD_TOP - PAD_BOTTOM);
  const visibleKeys = KEYS.filter((key) => !hidden[key]);
  let peak = 0;
  for (const point of data) for (const key of visibleKeys) peak = Math.max(peak, point[key]);
  const max = niceMax(peak);
  const band = plotWidth / Math.max(1, data.length);
  const groupWidth = band * 0.64;
  const barWidth = Math.max(2, (groupWidth - 4) / 3);
  const y = (value: number) => PAD_TOP + plotHeight - (Math.max(0, value) / max) * plotHeight;
  const gridValues = [0, 0.25, 0.5, 0.75, 1];

  function toggle(key: SeriesKey) {
    setHidden((current) => {
      const next = { ...current, [key]: !current[key] };
      if (KEYS.every((k) => next[k])) return current;
      return next;
    });
  }

  const activePoint = active !== null ? (data[active] ?? null) : null;
  const activeX = active !== null ? percentOf(PAD_LEFT + active * band + band / 2, width) : 0;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-1" role="group" aria-label="Series del gráfico">
        {KEYS.map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => toggle(key)}
            aria-pressed={!hidden[key]}
            className="touch inline-flex min-h-[44px] items-center gap-1.5 rounded-md px-2 text-xs text-[var(--ink-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--ink-primary)] aria-pressed:bg-[var(--bg-elevated)]"
          >
            <span className="size-2 rounded-full" style={{ backgroundColor: hidden[key] ? 'var(--border-strong)' : SERIES_COLORS[key] }} aria-hidden="true" />
            <span className={hidden[key] ? 'line-through opacity-60' : ''}>{LABELS[key]}</span>
          </button>
        ))}
      </div>

      <div className="relative" ref={containerRef}>
        <svg
          viewBox={'0 0 ' + width + ' ' + height}
          className="block w-full h-[210px]"
          role="group"
          aria-label={'Tendencia de los últimos ' + data.length + ' meses'}
        >
          {gridValues.map((ratio) => (
            <g key={ratio} className="chart-grid">
              <line x1={PAD_LEFT} x2={PAD_LEFT + plotWidth} y1={y(max * ratio)} y2={y(max * ratio)} stroke={CHART.grid} strokeWidth={1} />
              <text x={PAD_LEFT - 8} y={y(max * ratio) + 4} textAnchor="end" fontSize={14} fill={CHART.axis} className="tabular">{formatAxis(max * ratio, privacy)}</text>
            </g>
          ))}

          <g key={data.map((point) => point.month).join('|')}>
          {data.map((point, index) => {
            const groupX = PAD_LEFT + index * band + (band - groupWidth) / 2;
            let slot = 0;
            return (
              <g key={point.month}>
                {KEYS.map((key) => {
                  if (hidden[key]) return null;
                  const value = point[key];
                  const barHeight = Math.max(0, (value / max) * plotHeight);
                  const barX = groupX + slot * (barWidth + 2);
                  slot += 1;
                  return (
                    <rect
                      key={key}
                      x={barX}
                      y={PAD_TOP + plotHeight - barHeight}
                      width={barWidth}
                      height={barHeight}
                      rx={2}
                      fill={SERIES_COLORS[key]}
                      opacity={active === null || active === index ? 1 : 0.4}
                      className="chart-bar"
                      style={{ '--i': index * KEYS.length + slot - 1 } as CSSProperties}
                    />
                  );
                })}
                <text x={groupX + groupWidth / 2} y={height - 12} textAnchor="middle" fontSize={13} fill={CHART.axis}>{point.label.split(' ')[0]}</text>
                <g
                  tabIndex={0}
                  role="button"
                  aria-label={formatMonthYearPY(point.month) + ': ingresos ' + formatGuarani(point.income, { privacy }) + ', gastos ' + formatGuarani(point.expense, { privacy }) + ', ahorro ' + formatGuarani(point.savings, { privacy })}
                  onMouseEnter={() => setActive(index)}
                  onMouseLeave={() => setActive(null)}
                  onFocus={() => setActive(index)}
                  onBlur={() => setActive(null)}
                  onClick={() => setActive(index)}
                  onTouchStart={() => setActive(index)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      setActive(index);
                    }
                  }}
                >
                  <rect x={PAD_LEFT + index * band} y={PAD_TOP} width={band} height={plotHeight} fill="transparent" className="cursor-pointer" />
                </g>
              </g>
            );
          })}
          </g>
        </svg>

        {activePoint ? (
          <ChartTooltip x={activeX} y={6}>
            <p className="mb-1 font-medium text-[var(--ink-primary)]">{activePoint.label}</p>
            {KEYS.map((key) => (
              <p key={key} className="tabular flex items-center justify-between gap-3 text-[var(--ink-secondary)]">
                <span className="inline-flex items-center gap-1.5"><span className="size-1.5 rounded-full" style={{ backgroundColor: SERIES_COLORS[key] }} aria-hidden="true" />{LABELS[key]}</span>
                <span style={{ color: hidden[key] ? 'var(--ink-muted)' : SERIES_COLORS[key] }}>{formatGuarani(activePoint[key], { privacy })}</span>
              </p>
            ))}
          </ChartTooltip>
        ) : null}
      </div>
    </div>
  );
}
