import { useState } from 'react';
import type { DailyCumulativeSeries } from '../../../domain/analytics.ts';
import { formatGuarani, todayAsuncionIso } from '../../../domain/formatters.ts';
import { Money } from '../Money.tsx';
import { ChartTooltip } from './ChartTooltip.tsx';
import { useChartSize } from './useChartSize.ts';
import { CHART, formatAxis, formatDayMonth, niceMax, percentOf } from './chartUtils.ts';

const PAD_LEFT = 78;
const PAD_RIGHT = 10;
const PAD_TOP = 16;
const PAD_BOTTOM = 34;

/** Curva de gasto acumulado real vs. ritmo ideal, con tooltip por puntero, tacto y teclado. */
export function CumulativePacingChart({ series, privacy }: { series: DailyCumulativeSeries; privacy: boolean }) {
  const { containerRef, width, height } = useChartSize(640, 210);
  const [active, setActive] = useState<number | null>(null);
  const { points, daysInMonth: dm } = series;
  const plotWidth = Math.max(120, width - PAD_LEFT - PAD_RIGHT);
  const plotHeight = Math.max(80, height - PAD_TOP - PAD_BOTTOM);
  const lastPoint = points[points.length - 1];
  const max = niceMax(Math.max(series.availableBudgetPool, lastPoint ? lastPoint.cumulativeExpense : 0, 1));
  const x = (day: number) => PAD_LEFT + (dm > 1 ? ((day - 1) / (dm - 1)) * plotWidth : 0);
  const y = (value: number) => PAD_TOP + plotHeight - (Math.max(0, value) / max) * plotHeight;

  const visible = points.filter((p) => !p.isFuture);
  const line = visible.map((p, index) => (index === 0 ? 'M ' : 'L ') + x(p.day) + ' ' + y(p.cumulativeExpense)).join(' ');
  const firstVisible = visible[0];
  const lastVisible = visible[visible.length - 1];
  const area = firstVisible && lastVisible
    ? line + ' L ' + x(lastVisible.day) + ' ' + y(0) + ' L ' + x(firstVisible.day) + ' ' + y(0) + ' Z'
    : '';
  const ideal = points.map((p, index) => (index === 0 ? 'M ' : 'L ') + x(p.day) + ' ' + y(p.idealCumulativeExpense)).join(' ');

  const activePoint = active !== null ? points[active] : null;
  const activePct = activePoint ? percentOf(x(activePoint.day), width) : 0;
  const activeYPct = activePoint ? (y(activePoint.cumulativeExpense) / height) * 100 : 0;

  const gridValues = [0, 0.25, 0.5, 0.75, 1];
  const xTicks = [...new Set([1, Math.round(dm * 0.25), Math.round(dm * 0.5), Math.round(dm * 0.75), dm])];

  function moveActive(delta: number) {
    setActive((current) => {
      const base = current ?? Math.max(0, series.elapsedDays - 1);
      return Math.min(dm - 1, Math.max(0, base + delta));
    });
  }

  const projectionLabel = series.month < todayAsuncionIso().slice(0, 7) ? 'Cierre real' : series.elapsedDays > 0 ? 'Proyección de cierre' : 'Proyección de cierre';

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--ink-secondary)]">
        <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-4 rounded-full bg-[var(--ink-primary)]" aria-hidden="true" /> Gasto real</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-4 rounded-full border-t border-dashed border-[var(--ink-muted)]" aria-hidden="true" /> Ritmo ideal</span>
      </div>

      <div className="relative" ref={containerRef}>
        <svg
          viewBox={'0 0 ' + width + ' ' + height}
          className="block w-full h-[210px]"
          role="img"
          tabIndex={0}
          aria-label={'Curva de gasto acumulado del mes. Total ' + formatGuarani(series.totalExpense, { privacy }) + ', presupuesto ' + formatGuarani(series.availableBudgetPool, { privacy }) + '. Usá flechas para recorrer los días.'}
          onFocus={() => { if (active === null) setActive(Math.max(0, series.elapsedDays - 1)); }}
          onBlur={() => setActive(null)}
          onKeyDown={(event) => {
            if (event.key === 'ArrowRight') { event.preventDefault(); moveActive(1); }
            if (event.key === 'ArrowLeft') { event.preventDefault(); moveActive(-1); }
            if (event.key === 'Escape') setActive(null);
          }}
        >
          <defs>
            <linearGradient id="cumulative-area" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--ink-primary)" stopOpacity="0.16" />
              <stop offset="100%" stopColor="var(--ink-primary)" stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {gridValues.map((ratio) => {
            const value = max * ratio;
            return (
              <g key={ratio} className="chart-grid">
                <line x1={PAD_LEFT} x2={PAD_LEFT + plotWidth} y1={y(value)} y2={y(value)} stroke={CHART.grid} strokeWidth={1} />
                <text x={PAD_LEFT - 8} y={y(value) + 4} textAnchor="end" fontSize={14} fill={CHART.axis} className="tabular">{formatAxis(value, privacy)}</text>
              </g>
            );
          })}

          <g key={series.month + '-' + series.elapsedDays}>
            <path d={ideal} fill="none" stroke={CHART.ideal} strokeWidth={1.5} strokeDasharray="5 5" className="fade-in-delayed" />
            {area ? <path d={area} fill="url(#cumulative-area)" className="fade-in-delayed" /> : null}
            {line ? <path d={line} fill="none" stroke={CHART.accent} strokeWidth={2.25} strokeLinejoin="round" strokeLinecap="round" pathLength={1} className="draw-line" /> : null}
            {lastVisible ? <circle cx={x(lastVisible.day)} cy={y(lastVisible.cumulativeExpense)} r={3.5} fill={CHART.accent} stroke="var(--bg-surface)" strokeWidth={1.5} className="point-pop" /> : null}
          </g>

          {activePoint ? (
            <g>
              <line x1={x(activePoint.day)} x2={x(activePoint.day)} y1={PAD_TOP} y2={PAD_TOP + plotHeight} stroke="var(--border-strong)" strokeWidth={1} strokeDasharray="3 3" />
              <circle cx={x(activePoint.day)} cy={y(activePoint.cumulativeExpense)} r={4} fill={CHART.ink} stroke={CHART.accent} strokeWidth={2} />
            </g>
          ) : null}

          {xTicks.map((day) => (
            <text key={day} x={x(day)} y={height - 12} textAnchor="middle" fontSize={14} fill={CHART.axis} className="tabular">{day}</text>
          ))}

          {points.map((point, index) => {
            const hitWidth = plotWidth / dm;
            return (
              <rect
                key={point.dateIso}
                x={PAD_LEFT + index * hitWidth}
                y={PAD_TOP}
                width={hitWidth}
                height={plotHeight}
                fill="transparent"
                className="cursor-crosshair"
                onMouseEnter={() => setActive(index)}
                onMouseLeave={() => setActive(null)}
                onClick={() => setActive(index)}
                onTouchStart={() => setActive(index)}
              />
            );
          })}
        </svg>

        {activePoint ? (
          <ChartTooltip x={activePct} y={activeYPct}>
            <p className="font-medium text-[var(--ink-primary)]">{formatDayMonth(activePoint.dateIso)}</p>
            <p className="tabular text-[var(--ink-secondary)]">Real <span className="text-[var(--ink-primary)]">{formatGuarani(activePoint.cumulativeExpense, { privacy })}</span></p>
            <p className="tabular text-[var(--ink-secondary)]">Ideal {formatGuarani(activePoint.idealCumulativeExpense, { privacy })}</p>
          </ChartTooltip>
        ) : null}
      </div>

      <dl className="grid grid-cols-1 gap-2.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 sm:grid-cols-3 sm:gap-3">
        <div className="flex min-w-0 items-center justify-between gap-3 border-b border-[var(--border-hairline)] py-1.5 last:border-b-0 sm:flex-col sm:items-start sm:gap-0 sm:border-b-0 sm:py-0">
          <dt className="text-xs text-[var(--ink-muted)]">Promedio diario</dt>
          <dd className="num shrink-0 text-sm font-semibold tabular-nums whitespace-nowrap sm:mt-0.5 sm:text-sm lg:text-base"><Money amount={series.averageDailyExpense} masked={privacy} /></dd>
        </div>
        <div className="flex min-w-0 items-center justify-between gap-3 border-b border-[var(--border-hairline)] py-1.5 last:border-b-0 sm:flex-col sm:items-start sm:gap-0 sm:border-b-0 sm:py-0">
          <dt className="text-xs text-[var(--ink-muted)]">{projectionLabel}</dt>
          <dd className="num shrink-0 text-sm font-semibold tabular-nums whitespace-nowrap sm:mt-0.5 sm:text-sm lg:text-base"><Money amount={series.projectedEndOfMonthExpense} masked={privacy} /></dd>
        </div>
        <div className="flex min-w-0 items-center justify-between gap-3 border-b border-[var(--border-hairline)] py-1.5 last:border-b-0 sm:flex-col sm:items-start sm:gap-0 sm:border-b-0 sm:py-0">
          <dt className="text-xs text-[var(--ink-muted)]">Saldo proyectado</dt>
          <dd className={series.projectedMonthEndBalance < 0 ? 'num shrink-0 text-sm font-semibold tabular-nums whitespace-nowrap text-[var(--semantic-negative)] sm:mt-0.5 sm:text-sm lg:text-base' : 'num shrink-0 text-sm font-semibold tabular-nums whitespace-nowrap text-[var(--semantic-positive)] sm:mt-0.5 sm:text-sm lg:text-base'}><Money amount={series.projectedMonthEndBalance} masked={privacy} signed /></dd>
        </div>
      </dl>
    </div>
  );
}
