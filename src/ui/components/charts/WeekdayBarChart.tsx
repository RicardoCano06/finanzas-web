import { useState } from 'react';
import type { WeekdayStat } from '../../../domain/analytics.ts';
import { formatPyg } from '../../../domain/currency.ts';
import { ChartTooltip } from './ChartTooltip.tsx';
import { CHART, formatAxis, niceMax, percentOf } from './chartUtils.ts';

const W = 460;
const H = 240;
const PL = 44;
const PR = 12;
const PT = 22;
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
          className="h-auto w-full"
          role="img"
          tabIndex={0}
          aria-label={'Gasto por día de la semana. Día más costoso: ' + (hasData ? data[peak]?.label : 'sin datos') + '. Usá flechas para recorrer los días.'}
          onFocus={() => { if (active === null) setActive(peak); }}
          onBlur={() => setActive(null)}
          onKeyDown={(event) => {
            if (event.key === 'ArrowRight') { event.preventDefault(); setActive((current) => Math.min(6, (current ?? peak) + 1)); }
            if (event.key === 'ArrowLeft') { event.preventDefault(); setActive((current) => Math.max(0, (current ?? peak) - 1)); }
            if (event.key === 'Escape') setActive(null);
          }}
        >
          {gridValues.map((ratio) => (
            <g key={ratio}>
              <line x1={PL} x2={W - PR} y1={y(max * ratio)} y2={y(max * ratio)} stroke={CHART.grid} strokeWidth={1} />
              <text x={PL - 8} y={y(max * ratio) + 4} textAnchor="end" fontSize={10} fill={CHART.axis} className="tabular">{formatAxis(max * ratio, privacy)}</text>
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
                <text x={barX + barWidth / 2} y={H - 12} textAnchor="middle" fontSize={10} fill={isPeak ? CHART.ink : CHART.axis}>{day.label}</text>
                {isPeak ? <text x={barX + barWidth / 2} y={PT + IH - height - 5} textAnchor="middle" fontSize={9} fill={CHART.accent} className="tabular">{formatAxis(day.totalAmount, privacy)}</text> : null}
                <g
                  tabIndex={0}
                  role="img"
                  aria-label={day.label + ': ' + formatPyg(day.totalAmount, privacy) + ' en ' + day.count + ' gastos, promedio ' + formatPyg(day.averageAmount, privacy)}
                  onMouseEnter={() => setActive(index)}
                  onMouseLeave={() => setActive(null)}
                  onFocus={() => setActive(index)}
                  onBlur={() => setActive(null)}
                  onClick={() => setActive(index)}
                  onTouchStart={() => setActive(index)}
                >
                  <rect x={PL + index * band} y={PT} width={band} height={IH} fill="transparent" className="cursor-pointer" />
                </g>
              </g>
            );
          })}
        </svg>

        {activeDay ? (
          <ChartTooltip x={activeX} y={4}>
            <p className="font-medium text-[var(--ink)]">{activeDay.label}</p>
            <p className="tabular text-[var(--ink-muted)]">{formatPyg(activeDay.totalAmount, privacy)} · {activeDay.count} gastos</p>
            <p className="tabular text-[var(--ink-subtle)]">Promedio {formatPyg(activeDay.averageAmount, privacy)}</p>
          </ChartTooltip>
        ) : null}
      </div>

      <p className="num text-xs text-[var(--ink-muted)]">
        Día pico: <span className="font-medium text-[var(--ink)]">{hasData ? data[peak]?.label : '—'}</span>
        {hasData ? <span> · {formatPyg(data[peak]?.totalAmount ?? 0, privacy)}</span> : null}
      </p>
    </div>
  );
}
