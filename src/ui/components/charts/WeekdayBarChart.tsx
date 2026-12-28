import { useState, type CSSProperties } from 'react';
import type { WeekdayStat } from '../../../domain/analytics.ts';
import { formatGuarani } from '../../../domain/formatters.ts';
import { ChartTooltip } from './ChartTooltip.tsx';
import { useChartSize } from './useChartSize.ts';
import { CHART, formatAxis, niceMax, percentOf } from './chartUtils.ts';

const PAD_LEFT = 54;
const PAD_RIGHT = 8;
const PAD_TOP = 20;
const PAD_BOTTOM = 34;

/** Barras de lunes a domingo destacando el día pico. Tooltip por día y promedio. */
export function WeekdayBarChart({ data, privacy }: { data: WeekdayStat[]; privacy: boolean }) {
  const { containerRef, width, height } = useChartSize(640, 210);
  const [active, setActive] = useState<number | null>(null);
  const plotWidth = Math.max(120, width - PAD_LEFT - PAD_RIGHT);
  const plotHeight = Math.max(80, height - PAD_TOP - PAD_BOTTOM);
  const max = niceMax(Math.max(...data.map((d) => d.totalAmount), 1));
  const band = plotWidth / 7;
  const barWidth = band * 0.52;
  const y = (value: number) => PAD_TOP + plotHeight - (Math.max(0, value) / max) * plotHeight;
  const peak = data.reduce((best, day, index) => (day.totalAmount > (data[best]?.totalAmount ?? 0) ? index : best), 0);
  const hasData = data.some((d) => d.totalAmount > 0);
  const activeDay = active !== null ? data[active] : null;
  const activeX = active !== null ? percentOf(PAD_LEFT + active * band + band / 2, width) : 0;
  const gridValues = [0, 0.5, 1];

  return (
    <div className="flex flex-col gap-2">
      <div className="relative" ref={containerRef}>
        <svg
          viewBox={'0 0 ' + width + ' ' + height}
          className="block w-full h-[210px]"
          role="group"
          aria-label={'Gasto por día de la semana. Día más costoso: ' + (hasData ? data[peak]?.label : 'sin datos')}
        >
          {gridValues.map((ratio) => (
            <g key={ratio} className="chart-grid">
              <line x1={PAD_LEFT} x2={PAD_LEFT + plotWidth} y1={y(max * ratio)} y2={y(max * ratio)} stroke={CHART.grid} strokeWidth={1} />
              <text x={PAD_LEFT - 8} y={y(max * ratio) + 4} textAnchor="end" fontSize={14} fill={CHART.axis} className="tabular">{formatAxis(max * ratio, privacy)}</text>
            </g>
          ))}

          <g key={data.map((day) => Math.round(day.totalAmount)).join('-')}>
          {data.map((day, index) => {
            const barHeight = Math.max(0, (day.totalAmount / max) * plotHeight);
            const barX = PAD_LEFT + index * band + (band - barWidth) / 2;
            const isPeak = hasData && index === peak;
            const dimmed = active !== null && active !== index;
            return (
              <g key={day.weekday}>
                <rect
                  x={barX}
                  y={PAD_TOP + plotHeight - barHeight}
                  width={barWidth}
                  height={barHeight}
                  rx={3}
                  fill={isPeak ? CHART.accent : CHART.barMuted}
                  opacity={dimmed ? 0.45 : 1}
                  className="chart-bar"
                  style={{ '--i': index } as CSSProperties}
                />
                <text x={barX + barWidth / 2} y={height - 12} textAnchor="middle" fontSize={14} fill={isPeak ? CHART.ink : CHART.axis}>{day.label}</text>
                {isPeak ? <text x={barX + barWidth / 2} y={PAD_TOP + plotHeight - barHeight - 5} textAnchor="middle" fontSize={13} fill={CHART.accent} className="peak-label tabular">{formatAxis(day.totalAmount, privacy)}</text> : null}
                <g
                  tabIndex={0}
                  role="button"
                  aria-label={day.label + ': ' + formatGuarani(day.totalAmount, { privacy }) + ' en ' + day.count + ' gastos, promedio ' + formatGuarani(day.averageAmount, { privacy })}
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

        {activeDay ? (
          <ChartTooltip x={activeX} y={4}>
            <p className="font-medium text-[var(--ink-primary)]">{activeDay.label}</p>
            <p className="tabular text-[var(--ink-secondary)]">{formatGuarani(activeDay.totalAmount, { privacy })} · {activeDay.count} gastos</p>
            <p className="tabular text-[var(--ink-muted)]">Promedio {formatGuarani(activeDay.averageAmount, { privacy })}</p>
          </ChartTooltip>
        ) : null}
      </div>

      <p className="num text-xs text-[var(--ink-secondary)]">
        Día pico: <span className="font-medium text-[var(--ink-primary)]">{hasData ? data[peak]?.label : '—'}</span>
        {hasData ? <span> · {formatGuarani(data[peak]?.totalAmount ?? 0, { privacy })}</span> : null}
      </p>
    </div>
  );
}
