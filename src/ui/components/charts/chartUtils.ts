import { formatGuarani, formatGuaraniCompact, formatShortDatePY } from '../../../domain/formatters.ts';

/** Series y ejes leen los tokens del tema: cambian solos entre Oscuro y Papel. */
export const SERIES_COLORS = {
  income: 'var(--semantic-positive)',
  expense: 'var(--semantic-negative)',
  savings: 'var(--chart-3)',
} as const;

export const CHART = {
  ideal: 'var(--ink-muted)',
  grid: 'var(--border-hairline)',
  axis: 'var(--ink-muted)',
  muted: 'var(--ink-secondary)',
  ink: 'var(--ink-primary)',
  accent: 'var(--ink-primary)',
  expense: 'var(--semantic-negative)',
  cash: 'var(--semantic-warning)',
  barMuted: 'var(--border-strong)',
} as const;

/** Redondea hacia arriba a un máximo legible para ejes (1, 1.5, 2, 2.5, 3, 4, 5, 7.5, 10 × 10^n). */
export function niceMax(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 1;
  const magnitude = Math.pow(10, Math.floor(Math.log10(value)));
  for (const step of [1, 1.5, 2, 2.5, 3, 4, 5, 7.5, 10]) {
    const candidate = step * magnitude;
    if (candidate >= value) return Math.round(candidate);
  }
  return Math.round(10 * magnitude);
}

export function percentOf(part: number, total: number): number {
  return total > 0 ? (part / total) * 100 : 0;
}

export function formatDayMonth(iso: string): string {
  return formatShortDatePY(iso);
}

/** Etiqueta compacta de eje: ₲ 3,2 M · ₲ 450 mil · ₲ 0. */
export function formatAxis(value: number, privacy: boolean): string {
  return formatGuaraniCompact(value, privacy);
}

export function money(value: number, privacy: boolean): string {
  return formatGuarani(value, { privacy });
}
