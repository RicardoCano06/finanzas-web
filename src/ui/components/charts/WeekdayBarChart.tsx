import { useState } from 'react';
import type { WeekdayStat } from '../../../domain/analytics.ts';
import { formatGuarani } from '../../../domain/formatters.ts';
import { ChartTooltip } from './ChartTooltip.tsx';
import { CHART, formatAxis, niceMax, percentOf } from './chartUtils.ts';

const W = 360;
const H = 220;
const PL = 54;
const PR = 8;
const PT = 20;
const PB = 34;
const IW = W - PL - PR;
const IH = H - PT - PB;

/** Barras de lunes a domingo destacando el día pico. Tooltip por día y promedio. */
export function WeekdayBarChart({ data, privacy }: { data: WeekdayStat[]; privacy: boolean }) {
  const [active, setActive] = useState<number | null>(null);
  const max = niceMax(Math.max(...data.map((d) => d.totalAmount), 1));
  const band = IW / 7;
  const barWidth = band * 0.52;
  const y = (value: number) => PT + IH - (Math.max(0, value) / max) * IH;
  const peak = data.reduce((best, day, index) => (day.totalAmount > (data[best]?.totalAmount ?? 0) ? index : best), 0);
  const hasData = data.some((d) => d.totalAmount > 0);
  const activeDay = active !== null ? data[active] : null;
  const activeX = active !== null ? percentOf(PL + active * band + band / 2, W) : 0;
  const gridValues = [0, 0.5, 1];

  return (
    <div className="flex flex-col gap-2">
      <div className="relative">
        <svg
          viewBox={'0 0 ' + W + ' ' + H}
          preserveAspectRatio="none"
          className="h-52 w-full sm:h-64"
          role="group"
          aria-label={'Gasto por día de la semana. Día más costoso: ' + (hasData ? data[peak]?.label : 'sin datos')}
        >
          {gridValues.map((ratio) => (
            <g key={ratio}>
              <line x1={PL} x2={W - PR} y1={y(max * ratio)} y2={y(max * ratio)} stroke={CHART.grid} strokeWidth={1} />
              <text x={PL - 8} y={y(max * ratio) + 4} textAnchor="end" fontSize={14} fill={CHART.axis} className="tabular">{formatAxis(max * ratio, privacy)}</text>
            </g>
          ))}

          {data.map((day, index) => {
            const height = Math.max(0, (day.totalAmount / max) * IH);
            const barX = PL + index * band + (band - barWidth) / 2;
            const isPeak = hasData && index === peak;
            const dimmed = active !== null && active !== index;
            return (
              <g key={day.weekday}>
                <rect
                  x={barX}
                  y={PT + IH - height}
                  width={barWidth}
                  height={height}
                  rx={3}
                  fill={isPeak ? CHART.accent : CHART.barMuted}
                  opacity={dimmed ? 0.45 : 1}
                />
                <text x={barX + barWidth / 2} y={H - 12} textAnchor="middle" fontSize={14} fill={isPeak ? CHART.ink : CHART.axis}>{day.label}</text>
                {isPeak ? <text x={barX + barWidth / 2} y={PT + IH - height - 5} textAnchor="middle" fontSize={13} fill={CHART.accent} className="tabular">{formatAxis(day.totalAmount, privacy)}</text> : null}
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
                  <rect x={PL + index * band} y={PT} width={band} height={IH} fill="transparent" className="cursor-pointer" />
                </g>
              </g>
            );
          })}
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
