import { useState } from 'react';
import type { MonthlyTrendPoint } from '../../../domain/analytics.ts';
import { formatPyg } from '../../../domain/currency.ts';
import { ChartTooltip } from './ChartTooltip.tsx';
import { CHART, SERIES_COLORS, formatAxis, niceMax, percentOf } from './chartUtils.ts';

type SeriesKey = 'income' | 'expense' | 'savings';
const KEYS: SeriesKey[] = ['income', 'expense', 'savings'];
const LABELS: Record<SeriesKey, string> = { income: 'Ingresos', expense: 'Gastos', savings: 'Ahorro' };

const W = 720;
const H = 280;
const PL = 48;
const PR = 12;
const PT = 20;
const PB = 36;
const IW = W - PL - PR;
const IH = H - PT - PB;

/** Barras agrupadas por mes con leyenda interactiva (oculta series) y tooltip por mes. */
export function MonthlyTrendBarChart({ data, privacy }: { data: MonthlyTrendPoint[]; privacy: boolean }) {
  const [hidden, setHidden] = useState<Record<SeriesKey, boolean>>({ income: false, expense: false, savings: false });
  const [active, setActive] = useState<number | null>(null);

  const visibleKeys = KEYS.filter((key) => !hidden[key]);
  let peak = 0;
  for (const point of data) for (const key of visibleKeys) peak = Math.max(peak, point[key]);
  const max = niceMax(peak);
  const band = IW / Math.max(1, data.length);
  const groupWidth = band * 0.64;
  const barWidth = Math.max(4, groupWidth / 3 - 2);
  const y = (value: number) => PT + IH - (Math.max(0, value) / max) * IH;
  const gridValues = [0, 0.25, 0.5, 0.75, 1];

  function toggle(key: SeriesKey) {
    setHidden((current) => {
      const next = { ...current, [key]: !current[key] };
      if (KEYS.every((k) => next[k])) return current;
      return next;
    });
  }

  const activePoint = active !== null ? (data[active] ?? null) : null;
  const activeX = active !== null ? percentOf(PL + active * band + band / 2, W) : 0;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-1" role="group" aria-label="Series del gráfico">
        {KEYS.map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => toggle(key)}
            aria-pressed={!hidden[key]}
            className="touch inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-2 text-xs text-[var(--ink-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--ink)] aria-pressed:bg-[var(--surface-2)]"
          >
            <span className="size-2 rounded-full" style={{ backgroundColor: hidden[key] ? '#334155' : SERIES_COLORS[key] }} aria-hidden="true" />
            <span className={hidden[key] ? 'line-through opacity-60' : ''}>{LABELS[key]}</span>
          </button>
        ))}
      </div>

      <div className="relative">
        <svg
          viewBox={'0 0 ' + W + ' ' + H}
          className="h-auto w-full"
          role="img"
          tabIndex={0}
          aria-label={'Tendencia de los últimos ' + data.length + ' meses. Usá flechas para recorrer los meses.'}
          onFocus={() => { if (active === null && data.length > 0) setActive(data.length - 1); }}
          onBlur={() => setActive(null)}
          onKeyDown={(event) => {
            if (event.key === 'ArrowRight') { event.preventDefault(); setActive((current) => Math.min(data.length - 1, (current ?? data.length - 1) + 1)); }
            if (event.key === 'ArrowLeft') { event.preventDefault(); setActive((current) => Math.max(0, (current ?? data.length - 1) - 1)); }
            if (event.key === 'Escape') setActive(null);
          }}
        >
          {gridValues.map((ratio) => (
            <g key={ratio}>
              <line x1={PL} x2={W - PR} y1={y(max * ratio)} y2={y(max * ratio)} stroke={CHART.grid} strokeWidth={1} />
              <text x={PL - 8} y={y(max * ratio) + 4} textAnchor="end" fontSize={10} fill={CHART.axis} className="tabular">{formatAxis(max * ratio, privacy)}</text>
            </g>
          ))}

          {data.map((point, index) => {
            const groupX = PL + index * band + (band - groupWidth) / 2;
            let slot = 0;
            return (
              <g key={point.month}>
                {KEYS.map((key) => {
                  if (hidden[key]) return null;
                  const value = point[key];
                  const height = Math.max(0, (value / max) * IH);
                  const barX = groupX + slot * (barWidth + 2);
                  slot += 1;
                  return (
                    <rect
                      key={key}
                      x={barX}
                      y={PT + IH - height}
                      width={barWidth}
                      height={height}
                      rx={2}
                      fill={SERIES_COLORS[key]}
                      opacity={active === null || active === index ? 1 : 0.4}
                    />
                  );
                })}
                <text x={groupX + groupWidth / 2} y={H - 12} textAnchor="middle" fontSize={10} fill={CHART.axis}>{point.label}</text>
                <g
                  tabIndex={0}
                  role="img"
                  aria-label={point.label + ': ingresos ' + formatPyg(point.income, privacy) + ', gastos ' + formatPyg(point.expense, privacy) + ', ahorro ' + formatPyg(point.savings, privacy)}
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

        {activePoint ? (
          <ChartTooltip x={activeX} y={6}>
            <p className="mb-1 font-medium text-[var(--ink)]">{activePoint.label}</p>
            {KEYS.map((key) => (
              <p key={key} className="tabular flex items-center justify-between gap-3 text-[var(--ink-muted)]">
                <span className="inline-flex items-center gap-1.5"><span className="size-1.5 rounded-full" style={{ backgroundColor: SERIES_COLORS[key] }} aria-hidden="true" />{LABELS[key]}</span>
                <span style={{ color: hidden[key] ? '#6B7280' : SERIES_COLORS[key] }}>{formatPyg(activePoint[key], privacy)}</span>
              </p>
            ))}
          </ChartTooltip>
        ) : null}
      </div>
    </div>
  );
}
