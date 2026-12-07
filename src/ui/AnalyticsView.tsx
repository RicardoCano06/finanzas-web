import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownRight, ArrowUpRight, CalendarRange, Flame, Layers, Tag, TrendingUp, Wallet,
} from 'lucide-react';
import { useFinance } from './FinanceContext.tsx';
import { Card } from './components/Card.tsx';
import { Money } from './components/Money.tsx';
import { KpiCard } from './components/KpiCard.tsx';
import { MonthlyTrendBarChart } from './components/charts/MonthlyTrendBarChart.tsx';
import { CategoryDonutChart } from './components/charts/CategoryDonutChart.tsx';
import { WeekdayBarChart } from './components/charts/WeekdayBarChart.tsx';
import { WalletAndFixedBreakdown } from './components/charts/WalletAndFixedBreakdown.tsx';
import {
  computeCategoryBreakdown, computeMultiMonthTrend, computeTagAndAntInsights, computeWalletDistribution, computeWeekdayDistribution,
} from '../domain/analytics.ts';
import { addMonths, monthKey } from '../domain/ledger.ts';
import { formatDatePY, formatMonthYearPY, formatPercent } from '../domain/formatters.ts';
import { buildViewHref, isPlainLeftClick } from './navigation.ts';
import { readUrlParam, replaceUrlParams } from './urlState.ts';
import type { Transaction } from '../domain/types.ts';

const PERIODS = [
  { value: 'month', label: 'Mes', months: 1, offset: 0 },
  { value: 'prev', label: 'Mes anterior', months: 1, offset: 1 },
  { value: '3m', label: 'Últimos 3 meses', months: 3, offset: 0 },
  { value: '6m', label: 'Últimos 6 meses', months: 6, offset: 0 },
] as const;

type PeriodValue = (typeof PERIODS)[number]['value'];

function monthRange(endMonth: string, count: number): string[] {
  const list: string[] = [];
  for (let i = count - 1; i >= 0; i--) list.push(addMonths(endMonth, -i));
  return list;
}

function sum(list: Transaction[], types: string[]): number {
  let total = 0;
  for (const tx of list) if (types.includes(tx.type)) total += tx.amount;
  return total;
}

function signedPct(value: number | null): string {
  return value === null ? 'nuevo' : formatPercent(value, { signed: true });
}

function DeltaBadge({ value, lowerIsBetter = false }: { value: number | null; lowerIsBetter?: boolean }) {
  if (value === null) return <span className="text-[11px] text-[var(--ink-muted)]">nuevo en el período</span>;
  const good = lowerIsBetter ? value <= 0 : value >= 0;
  const Icon = value >= 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={'num inline-flex items-center gap-0.5 text-[11px] ' + (good ? 'text-[var(--semantic-positive)]' : 'text-[var(--semantic-negative)]')}>
      <Icon size={12} aria-hidden="true" />{signedPct(value)} · diferencia vs. período anterior
    </span>
  );
}

export function AnalyticsView({ month, privacy, onOpenHistory }: { month: string; privacy: boolean; onOpenHistory: () => void }) {
  const { snapshot } = useFinance();
  const [period, setPeriod] = useState<PeriodValue>(() => {
    const value = readUrlParam('periodo');
    if (value === 'anterior') return 'prev';
    if (value === '3m') return '3m';
    if (value === '6m') return '6m';
    return 'month';
  });
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);

  useEffect(() => {
    const value = period === 'month' ? 'mes' : period === 'prev' ? 'anterior' : period;
    replaceUrlParams({ periodo: value });
  }, [period]);

  const config = PERIODS.find((p) => p.value === period) ?? PERIODS[0];
  const endMonth = addMonths(month, -config.offset);
  const currentMonths = useMemo(() => monthRange(endMonth, config.months), [endMonth, config.months]);
  const previousMonths = useMemo(() => {
    const previousEnd = addMonths(currentMonths[0] ?? month, -1);
    return monthRange(previousEnd, currentMonths.length);
  }, [currentMonths, month]);

  const currentSet = useMemo(() => new Set(currentMonths), [currentMonths]);
  const previousSet = useMemo(() => new Set(previousMonths), [previousMonths]);

  const rangeTransactions = useMemo(() => snapshot.transactions.filter((t) => currentSet.has(monthKey(t.occurred_on))), [snapshot.transactions, currentSet]);
  const previousTransactions = useMemo(() => snapshot.transactions.filter((t) => previousSet.has(monthKey(t.occurred_on))), [snapshot.transactions, previousSet]);

  const expenseTransactions = useMemo(() => rangeTransactions.filter((t) => t.type === 'expense'), [rangeTransactions]);
  const previousExpenseTransactions = useMemo(() => previousTransactions.filter((t) => t.type === 'expense'), [previousTransactions]);

  const categories = useMemo(() => snapshot.categories.filter((c) => !c.is_archived), [snapshot.categories]);
  const accounts = useMemo(() => snapshot.accounts.filter((a) => !a.is_archived), [snapshot.accounts]);

  const breakdown = useMemo(() => computeCategoryBreakdown({
    transactions: expenseTransactions, previousTransactions: previousExpenseTransactions, categories,
  }), [expenseTransactions, previousExpenseTransactions, categories]);

  const weekdays = useMemo(() => computeWeekdayDistribution(expenseTransactions), [expenseTransactions]);
  const wallets = useMemo(() => computeWalletDistribution(expenseTransactions, accounts), [expenseTransactions, accounts]);
  const insights = useMemo(() => computeTagAndAntInsights({
    transactions: expenseTransactions, threshold: snapshot.profile.ant_expense_threshold, categories,
  }), [expenseTransactions, snapshot.profile.ant_expense_threshold, categories]);

  const trend = useMemo(() => computeMultiMonthTrend({ endMonth: month, monthsCount: 12, transactions: snapshot.transactions }), [month, snapshot.transactions]);

  const totalExpense = sum(expenseTransactions, ['expense']);
  const previousExpense = sum(previousExpenseTransactions, ['expense']);
  const totalIncome = sum(rangeTransactions, ['income']);
  const totalSavings = sum(rangeTransactions, ['savings_contribution']);
  const previousSavings = sum(previousTransactions, ['savings_contribution']);
  const expenseDelta = previousExpense > 0 ? ((totalExpense - previousExpense) / previousExpense) * 100 : null;
  const savingsDelta = previousSavings > 0 ? ((totalSavings - previousSavings) / previousSavings) * 100 : null;
  const averageMonthlyExpense = Math.round(totalExpense / Math.max(1, config.months));
  const bestMonth = trend.reduce((best, row) => (row.expense < (best?.expense ?? Number.POSITIVE_INFINITY) ? row : best), trend[0] ?? null);

  const selectedKey = selectedCategoryId;
  const selectedBreakdown = selectedKey ? breakdown.find((item) => (item.categoryId ?? '__none__') === selectedKey) ?? null : null;
  const selectedTransactions = useMemo(() => {
    if (!selectedKey) return [];
    return expenseTransactions
      .filter((t) => (t.category_id ?? '__none__') === selectedKey)
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 6);
  }, [expenseTransactions, selectedKey]);

  const topTagAmount = insights.tagRanking[0]?.amount ?? 0;
  const periodLabel = currentMonths.length === 1
    ? formatMonthYearPY(currentMonths[0] ?? month)
    : formatMonthYearPY(currentMonths[0] ?? '') + ' → ' + formatMonthYearPY(currentMonths[currentMonths.length - 1] ?? '');

  return (
    <div className="flex flex-col gap-3 sm:gap-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">Análisis</h1>
          <p className="num text-sm text-[var(--ink-secondary)]">{periodLabel} · {rangeTransactions.length} movimientos</p>
        </div>
        <div role="group" aria-label="Período de análisis" className="flex w-full flex-wrap gap-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-1 sm:w-auto">
          {PERIODS.map((p) => (
            <button key={p.value} type="button" onClick={() => { setPeriod(p.value); setSelectedCategoryId(null); }} aria-pressed={period === p.value}
              className={'touch min-h-[44px] flex-1 rounded-md px-2.5 text-xs transition-colors sm:flex-none ' + (period === p.value ? 'bg-[var(--bg-elevated)] font-medium text-[var(--ink-primary)]' : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]')}>
              {p.label}
            </button>
          ))}
        </div>
      </header>

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <KpiCard label={'Gasto · ' + config.label.toLowerCase()} icon={<Wallet size={14} aria-hidden="true" />}>
          <p className="num text-2xl font-semibold tracking-tight text-[var(--semantic-negative)] sm:text-[27px]"><Money amount={totalExpense} masked={privacy} /></p>
          <DeltaBadge value={expenseDelta} lowerIsBetter />
        </KpiCard>
        <KpiCard label="Promedio mensual" icon={<CalendarRange size={14} aria-hidden="true" />}>
          <p className="num text-2xl font-semibold tracking-tight sm:text-[27px]"><Money amount={averageMonthlyExpense} masked={privacy} /></p>
          <p className="text-[11px] text-[var(--ink-muted)]">Sobre {config.months} {config.months === 1 ? 'mes' : 'meses'} del período</p>
        </KpiCard>
        <KpiCard label="Ahorro del período" icon={<Layers size={14} aria-hidden="true" />}>
          <p className="num text-2xl font-semibold tracking-tight text-[var(--ink-primary)] sm:text-[27px]"><Money amount={totalSavings} masked={privacy} /></p>
          <DeltaBadge value={savingsDelta} />
        </KpiCard>
        <KpiCard label="Gastos hormiga" icon={<Flame size={14} aria-hidden="true" />}>
          <p className="num text-2xl font-semibold tracking-tight text-[var(--semantic-warning)] sm:text-[27px]"><Money amount={insights.antSummary.total} masked={privacy} /></p>
          <p className="num text-[11px] text-[var(--ink-secondary)]">{insights.antSummary.count} movimientos · {formatPercent(insights.antSummary.percentage)} del gasto</p>
        </KpiCard>
      </div>

      <Card ariaLabel="Tendencia de los últimos doce meses">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-semibold">Tendencia de 12 meses</h2>
            <p className="num text-xs text-[var(--ink-secondary)]">Ingresos, gastos y ahorro por mes · mejor mes de gasto: {bestMonth ? bestMonth.label : '—'}</p>
          </div>
          <span className="num text-xs text-[var(--ink-muted)]">Ingresos del período: <Money amount={totalIncome} masked={privacy} /></span>
        </div>
        <MonthlyTrendBarChart data={trend} privacy={privacy} />
      </Card>

      <div className="grid gap-3 sm:gap-4 xl:grid-cols-12">
        <Card ariaLabel="Gasto por categoría" className="xl:col-span-7">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">Gasto por categoría</h2>
            <span className="num text-xs text-[var(--ink-muted)]">{breakdown.length} categorías</span>
          </div>
          <CategoryDonutChart items={breakdown} privacy={privacy} selectedCategoryId={selectedCategoryId} onSelect={setSelectedCategoryId} />
        </Card>

        <div className="flex min-w-0 flex-col gap-3 sm:gap-4 xl:col-span-5">
          <Card ariaLabel="Gasto por día de la semana">
            <h2 className="mb-2 font-semibold">Gasto por día</h2>
            <WeekdayBarChart data={weekdays} privacy={privacy} />
          </Card>
          <WalletAndFixedBreakdown wallets={wallets} fixedVsVariable={insights.fixedVsVariable} privacy={privacy} />
        </div>
      </div>

      <div className="grid gap-3 sm:gap-4 xl:grid-cols-12">
        <Card ariaLabel="#Tags del período" className="xl:col-span-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 font-semibold"><Tag size={16} aria-hidden="true" /> #Etiquetas</h2>
            <span className="num text-xs text-[var(--ink-muted)]">{insights.tagRanking.length}</span>
          </div>
          {insights.tagRanking.length === 0 ? <p className="text-sm text-[var(--ink-secondary)]">Sin etiquetas en el período.</p> : (
            <ul className="flex flex-col gap-2">
              {insights.tagRanking.slice(0, 8).map((tag) => (
                <li key={tag.tag} className="flex flex-col gap-1">
                  <div className="flex items-baseline justify-between gap-2 text-sm">
                    <span className="num truncate text-[var(--ink-secondary)]">#{tag.tag} <span className="text-[11px] text-[var(--ink-muted)]">· {tag.count}×</span></span>
                    <span className="num shrink-0 text-xs font-medium"><Money amount={tag.amount} masked={privacy} /></span>
                  </div>
                  <span className="h-1.5 overflow-hidden rounded-full bg-[var(--bg-canvas)]">
                    <span className="block h-full rounded-full bg-[var(--ink-primary)]" style={{ width: (topTagAmount > 0 ? (tag.amount / topTagAmount) * 100 : 0).toFixed(1) + '%' }} />
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card ariaLabel={selectedBreakdown ? 'Detalle de ' + selectedBreakdown.name : 'Detalle de categoría'} className="xl:col-span-7">
          {selectedBreakdown ? (
            <>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex min-w-0 items-center gap-2 font-semibold"><span className="size-2.5 shrink-0 rounded-full bg-[var(--ink-primary)]" aria-hidden="true" /><span className="truncate">{selectedBreakdown.name}</span></h2>
                <span className="num text-sm text-[var(--ink-secondary)]"><Money amount={selectedBreakdown.amount} masked={privacy} /> · {formatPercent(selectedBreakdown.percentage)}</span>
              </div>
              <p className="num mb-3 text-xs text-[var(--ink-muted)]">{selectedBreakdown.transactionCount} movimientos · {selectedBreakdown.deltaPercentage === null ? 'sin gasto en el período anterior' : signedPct(selectedBreakdown.deltaPercentage) + ' · diferencia vs. período anterior'}</p>
              {selectedTransactions.length === 0 ? <p className="text-sm text-[var(--ink-secondary)]">Sin movimientos.</p> : (
                <ul className="flex flex-col gap-1.5">
                  {selectedTransactions.map((tx) => (
                    <li key={tx.id} className="flex items-center justify-between gap-3 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2">
                      <div className="min-w-0"><p className="truncate text-sm">{tx.note || 'Sin nota'}</p><p className="num text-xs text-[var(--ink-muted)]">{formatDatePY(tx.occurred_on)}{tx.tags.length ? ' · ' + tx.tags.map((t) => '#' + t).join(' ') : ''}</p></div>
                      <span className="num shrink-0 text-sm font-medium"><Money amount={tx.amount} masked={privacy} /></span>
                    </li>
                  ))}
                </ul>
              )}
              <a
                href={buildViewHref('history', month)}
                onClick={(event) => { if (!isPlainLeftClick(event)) return; event.preventDefault(); onOpenHistory(); }}
                className="touch mt-2 inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md text-sm text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--ink-primary)]"
              >
                Ver historial completo
              </a>
            </>
          ) : (
            <>
              <h2 className="mb-1 flex items-center gap-2 font-semibold"><Flame size={16} aria-hidden="true" className="text-[var(--semantic-warning)]" /> Notas que más se repiten</h2>
              <p className="mb-3 text-xs text-[var(--ink-secondary)]">Gastos hormiga repetidos en el período. Seleccioná una categoría del donut para ver el detalle.</p>
              {insights.antSummary.topRecurringNotes.length === 0 ? <p className="text-sm text-[var(--ink-secondary)]">Sin gastos hormiga en el período.</p> : (
                <ul className="flex flex-col gap-1.5">
                  {insights.antSummary.topRecurringNotes.map((note) => (
                    <li key={note.label} className="flex items-center justify-between gap-3 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2">
                      <span className="min-w-0 truncate text-sm capitalize">{note.label}</span>
                      <span className="num shrink-0 text-xs text-[var(--ink-secondary)]">{note.count}× · <Money amount={note.subtotal} masked={privacy} /></span>
                    </li>
                  ))}
                </ul>
              )}
              <p className="num mt-3 text-xs text-[var(--ink-muted)]">Gasto promedio por compra <Money amount={insights.averageTicket} masked={privacy} />{insights.highestExpenseDay ? ' · día más costoso ' + formatDatePY(insights.highestExpenseDay.dateIso) : ''}</p>
            </>
          )}
        </Card>
      </div>

      <p className="num text-center text-[11px] text-[var(--ink-muted)]">
        <TrendingUp size={12} className="mr-1 inline" aria-hidden="true" />
        Cifras del libro mayor. El ahorro del período no incluye el saldo inicial de las billeteras.
      </p>
    </div>
  );
}
