import { useState } from 'react';
import type { DailyCumulativeSeries } from '../../../domain/analytics.ts';
import { formatPyg } from '../../../domain/currency.ts';
import { Money } from '../Money.tsx';
import { ChartTooltip } from './ChartTooltip.tsx';
import { CHART, formatAxis, formatDayMonth, niceMax, percentOf } from './chartUtils.ts';

const W = 720;
const H = 250;
const PL = 56;
const PR = 16;
const PT = 16;
const PB = 36;
const IW = W - PL - PR;
const IH = H - PT - PB;

/** Curva de gasto acumulado real vs. ritmo ideal, con tooltip por puntero, tacto y teclado. */
export function CumulativePacingChart({ series, privacy }: { series: DailyCumulativeSeries; privacy: boolean }) {
  const [active, setActive] = useState<number | null>(null);
  const { points, daysInMonth: dm } = series;
  const lastPoint = points[points.length - 1];
  const max = niceMax(Math.max(series.availableBudgetPool, lastPoint ? lastPoint.cumulativeExpense : 0, 1));
  const x = (day: number) => PL + (dm > 1 ? ((day - 1) / (dm - 1)) * IW : 0);
  const y = (value: number) => PT + IH - (Math.max(0, value) / max) * IH;

  const visible = points.filter((p) => !p.isFuture);
  const line = visible.map((p, index) => (index === 0 ? 'M ' : 'L ') + x(p.day) + ' ' + y(p.cumulativeExpense)).join(' ');
  const firstVisible = visible[0];
  const lastVisible = visible[visible.length - 1];
  const area = firstVisible && lastVisible
    ? line + ' L ' + x(lastVisible.day) + ' ' + y(0) + ' L ' + x(firstVisible.day) + ' ' + y(0) + ' Z'
    : '';
  const ideal = points.map((p, index) => (index === 0 ? 'M ' : 'L ') + x(p.day) + ' ' + y(p.idealCumulativeExpense)).join(' ');

  const activePoint = active !== null ? points[active] : null;
  const activePct = activePoint ? percentOf(x(activePoint.day), W) : 0;
  const activeY = activePoint ? Math.max(34, (y(activePoint.cumulativeExpense) / H) * 100 - 4) : 0;

  const gridValues = [0, 0.25, 0.5, 0.75, 1];
  const xTicks = [...new Set([1, Math.round(dm * 0.25), Math.round(dm * 0.5), Math.round(dm * 0.75), dm])];

  function moveActive(delta: number) {
    setActive((current) => {
      const base = current ?? Math.max(0, series.elapsedDays - 1);
      return Math.min(dm - 1, Math.max(0, base + delta));
    });
  }

  const projectionLabel = series.month < new Date().toISOString().slice(0, 7) ? 'Cierre real' : series.elapsedDays > 0 ? 'Proyección de cierre' : 'Proyección de cierre';

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--ink-muted)]">
        <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-4 rounded-full bg-[var(--emerald)]" aria-hidden="true" /> Gasto real</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-4 rounded-full border-t border-dashed border-[#64748B]" aria-hidden="true" /> Ritmo ideal</span>
      </div>

      <div className="relative">
        <svg
          viewBox={'0 0 ' + W + ' ' + H}
          className="h-auto w-full"
          role="img"
          tabIndex={0}
          aria-label={'Curva de gasto acumulado del mes. Total ' + formatPyg(series.totalExpense, privacy) + ', presupuesto ' + formatPyg(series.availableBudgetPool, privacy) + '. Usá flechas para recorrer los días.'}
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
              <stop offset="0%" stopColor="#10B981" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#10B981" stopOpacity="0.02" />
            </linearGradient>
          </defs>

          {gridValues.map((ratio) => {
            const value = max * ratio;
            return (
              <g key={ratio}>
                <line x1={PL} x2={W - PR} y1={y(value)} y2={y(value)} stroke={CHART.grid} strokeWidth={1} />
                <text x={PL - 8} y={y(value) + 4} textAnchor="end" fontSize={10} fill={CHART.axis} className="tabular">{formatAxis(value, privacy)}</text>
              </g>
            );
          })}

          <path d={ideal} fill="none" stroke={CHART.ideal} strokeWidth={1.5} strokeDasharray="5 5" />
          {area ? <path d={area} fill="url(#cumulative-area)" /> : null}
          {line ? <path d={line} fill="none" stroke={CHART.accent} strokeWidth={2.25} strokeLinejoin="round" strokeLinecap="round" /> : null}
          {lastVisible ? <circle cx={x(lastVisible.day)} cy={y(lastVisible.cumulativeExpense)} r={3.5} fill={CHART.accent} stroke="#0B0F17" strokeWidth={1.5} /> : null}

          {activePoint ? (
            <g>
              <line x1={x(activePoint.day)} x2={x(activePoint.day)} y1={PT} y2={PT + IH} stroke="#334155" strokeWidth={1} strokeDasharray="3 3" />
              <circle cx={x(activePoint.day)} cy={y(activePoint.cumulativeExpense)} r={4} fill={CHART.ink} stroke={CHART.accent} strokeWidth={2} />
            </g>
          ) : null}

          {xTicks.map((day) => (
            <text key={day} x={x(day)} y={H - 12} textAnchor="middle" fontSize={10} fill={CHART.axis} className="tabular">{day}</text>
          ))}

          {points.map((point, index) => {
            const width = IW / dm;
            return (
              <rect
                key={point.dateIso}
                x={PL + index * width}
                y={PT}
                width={width}
                height={IH}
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
          <ChartTooltip x={activePct} y={activeY}>
            <p className="font-medium text-[var(--ink)]">{formatDayMonth(activePoint.dateIso)}</p>
            <p className="tabular text-[var(--ink-muted)]">Real <span className="text-[var(--emerald)]">{formatPyg(activePoint.cumulativeExpense, privacy)}</span></p>
            <p className="tabular text-[var(--ink-muted)]">Ideal {formatPyg(activePoint.idealCumulativeExpense, privacy)}</p>
          </ChartTooltip>
        ) : null}
      </div>

      <dl className="grid grid-cols-3 gap-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3">
        <div><dt className="text-[11px] text-[var(--ink-subtle)]">Promedio diario</dt><dd className="num mt-0.5 text-sm font-semibold"><Money amount={series.averageDailyExpense} masked={privacy} /></dd></div>
        <div><dt className="text-[11px] text-[var(--ink-subtle)]">{projectionLabel}</dt><dd className="num mt-0.5 text-sm font-semibold"><Money amount={series.projectedEndOfMonthExpense} masked={privacy} /></dd></div>
        <div><dt className="text-[11px] text-[var(--ink-subtle)]">Saldo proyectado</dt><dd className={series.projectedMonthEndBalance < 0 ? 'num mt-0.5 text-sm font-semibold text-[var(--coral)]' : 'num mt-0.5 text-sm font-semibold text-[var(--emerald)]'}><Money amount={series.projectedMonthEndBalance} masked={privacy} signed /></dd></div>
      </dl>
    </div>
  );
}
