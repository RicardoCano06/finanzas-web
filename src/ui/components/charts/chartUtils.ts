import { formatPyg } from '../../../domain/currency.ts';

export const SERIES_COLORS = { income: '#10B981', expense: '#F43F5E', savings: '#F59E0B' } as const;
export const CHART = {
  ideal: '#64748B',
  grid: '#1F2937',
  axis: '#8A94A6',
  muted: '#9CA3AF',
  ink: '#F9FAFB',
  accent: '#10B981',
  expense: '#F43F5E',
  barMuted: '#64748B',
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
  const parts = iso.split('-');
  return (parts[2] ?? '') + '/' + (parts[1] ?? '');
}

/** Etiqueta compacta de eje: ₲ 1,2M · ₲ 850k · ₲ 0. En privacidad no revela cifras. */
export function formatAxis(value: number, privacy: boolean): string {
  if (privacy) return '₲ ••';
  if (value === 0) return '₲ 0';
  if (Math.abs(value) >= 1_000_000) {
    const millions = value / 1_000_000;
    return '₲ ' + (Math.abs(millions) >= 10 ? Math.round(millions).toString() : millions.toFixed(1).replace('.', ',')) + 'M';
  }
  if (Math.abs(value) >= 1_000) return '₲ ' + Math.round(value / 1_000).toString() + 'k';
  return formatPyg(value);
}

export function money(value: number, privacy: boolean): string {
  return formatPyg(value, privacy);
}
