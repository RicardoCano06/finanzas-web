import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { DailyCumulativeSeries, MonthlyTrendPoint, WeekdayStat } from '../../domain/analytics.ts';
import { CategoryDonutChart } from '../components/charts/CategoryDonutChart.tsx';
import { CumulativePacingChart } from '../components/charts/CumulativePacingChart.tsx';
import { MonthlyTrendBarChart } from '../components/charts/MonthlyTrendBarChart.tsx';
import { WeekdayBarChart } from '../components/charts/WeekdayBarChart.tsx';

afterEach(cleanup);

function responsiveSvg(container: HTMLElement) {
  const svg = container.querySelector('svg');
  expect(svg).toBeTruthy();
  expect(svg?.getAttribute('preserveAspectRatio')).toBeNull();
  expect(svg?.getAttribute('viewBox')).toBe('0 0 640 210');
  return svg;
}

const cumulativeSeries: DailyCumulativeSeries = {
  month: '2026-12',
  daysInMonth: 31,
  elapsedDays: 7,
  totalExpense: 7000,
  averageDailyExpense: 1000,
  projectedEndOfMonthExpense: 31000,
  projectedMonthEndBalance: 69000,
  availableBudgetPool: 100000,
  points: Array.from({ length: 31 }, (_, index) => ({
    day: index + 1,
    dateIso: '2026-12-' + String(index + 1).padStart(2, '0'),
    dailyExpense: index < 7 ? 1000 : 0,
    cumulativeExpense: index < 7 ? (index + 1) * 1000 : 7000,
    idealCumulativeExpense: Math.round(((index + 1) / 31) * 100000),
    isFuture: index >= 7,
  })),
};

const monthlyTrend: MonthlyTrendPoint[] = [
  { month: '2026-10', label: 'Octubre 2026', income: 1000000, expense: 600000, savings: 100000, netCarryover: 0 },
  { month: '2026-11', label: 'Noviembre 2026', income: 1100000, expense: 700000, savings: 120000, netCarryover: 0 },
  { month: '2026-12', label: 'Diciembre 2026', income: 1200000, expense: 500000, savings: 150000, netCarryover: 0 },
];

const weekdayStats: WeekdayStat[] = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map((label, weekday) => ({
  weekday,
  label,
  totalAmount: weekday === 4 ? 500000 : 0,
  count: weekday === 4 ? 3 : 0,
  averageAmount: weekday === 4 ? 166667 : 0,
  percentage: weekday === 4 ? 100 : 0,
}));

describe('gráficos SVG responsive', () => {
  it('CumulativePacingChart usa viewBox 1:1 sin preserveAspectRatio none', () => {
    const { container } = render(<CumulativePacingChart series={cumulativeSeries} privacy={false} />);
    responsiveSvg(container);
  });

  it('MonthlyTrendBarChart usa viewBox 1:1 sin preserveAspectRatio none', () => {
    const { container } = render(<MonthlyTrendBarChart data={monthlyTrend} privacy={false} />);
    responsiveSvg(container);
  });

  it('WeekdayBarChart usa viewBox 1:1 sin preserveAspectRatio none', () => {
    const { container } = render(<WeekdayBarChart data={weekdayStats} privacy={false} />);
    responsiveSvg(container);
  });

  it('CategoryDonutChart sin items muestra el estado vacío con voz', () => {
    const { container } = render(
      <CategoryDonutChart items={[]} privacy={false} selectedCategoryId={null} onSelect={() => undefined} />,
    );
    expect(container.querySelector('svg')?.getAttribute('viewBox')).toBe('0 0 96 72');
    expect(container.textContent).toContain('Un mes sin gastos todavía');
  });

  it('CategoryDonutChart mantiene un viewBox cuadrado y no lo estira', () => {
    const { container } = render(
      <CategoryDonutChart
        items={[
          { categoryId: 'cat-1', name: 'Comida', color: '#000', amount: 60_000, percentage: 60, transactionCount: 3, previousAmount: 50_000, deltaPercentage: 20 },
          { categoryId: 'cat-2', name: 'Transporte', color: '#111', amount: 40_000, percentage: 40, transactionCount: 2, previousAmount: 0, deltaPercentage: null },
        ]}
        privacy={false}
        selectedCategoryId={null}
        onSelect={() => undefined}
      />,
    );
    const svg = container.querySelector('svg');
    expect(svg?.getAttribute('viewBox')).toBe('0 0 200 200');
    expect(svg?.getAttribute('preserveAspectRatio')).toBeNull();
  });

  it('las barras de tendencia y weekdays llevan la animación de crecimiento', () => {
    const trend = render(<MonthlyTrendBarChart data={monthlyTrend} privacy={false} />);
    expect(trend.container.querySelectorAll('.chart-bar').length).toBeGreaterThan(0);
    expect(trend.container.querySelector('.chart-grid')).toBeTruthy();
    cleanup();

    const weekday = render(<WeekdayBarChart data={weekdayStats} privacy={false} />);
    expect(weekday.container.querySelectorAll('.chart-bar').length).toBe(7);
    expect(weekday.container.querySelector('.peak-label')).toBeTruthy();
  });

  it('los segmentos del donut se dibujan en secuencia y la curva se traza', () => {
    const donut = render(
      <CategoryDonutChart
        items={[
          { categoryId: 'cat-1', name: 'Comida', color: '#000', amount: 60_000, percentage: 60, transactionCount: 3, previousAmount: 50_000, deltaPercentage: 20 },
          { categoryId: 'cat-2', name: 'Transporte', color: '#111', amount: 40_000, percentage: 40, transactionCount: 2, previousAmount: 0, deltaPercentage: null },
        ]}
        privacy={false}
        selectedCategoryId={null}
        onSelect={() => undefined}
      />,
    );
    expect(donut.container.querySelectorAll('.donut-seg').length).toBe(2);
    expect(donut.container.querySelectorAll('.grow-x').length).toBe(2);
    cleanup();

    const pacing = render(<CumulativePacingChart series={cumulativeSeries} privacy={false} />);
    expect(pacing.container.querySelector('.draw-line')).toBeTruthy();
    expect(pacing.container.querySelectorAll('.fade-in-delayed').length).toBeGreaterThan(0);
    expect(pacing.container.querySelector('.point-pop')).toBeTruthy();
  });
});
