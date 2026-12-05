/**
 * Analítica pura de períodos. Sin React, sin Supabase, sin efectos secundarios.
 * Todos los montos son enteros en Guaraníes (PYG). Ver GLOSSARY.md.
 */
import type { Account, Category, IsoDate, MonthKey, Pyg, Transaction } from './types.ts';
import { addMonths, dayOfMonth, daysInMonth, monthKey, normalizeMonth } from './ledger.ts';

const MONTH_ABBR = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'] as const;
const WEEKDAY_LABELS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'] as const;

/** Etiqueta corta determinista en español: '2026-12' -> 'Dic 26'. */
export function monthLabel(month: string): string {
  const m = normalizeMonth(month).split('-');
  const year = Number(m[0]);
  const idx = Number(m[1]) - 1;
  const abbr = MONTH_ABBR[idx] ?? '';
  return `${abbr} ${String(year).slice(-2)}`;
}

function dateIsoFor(month: string, day: number): IsoDate {
  return `${normalizeMonth(month)}-${String(day).padStart(2, '0')}`;
}

function weekdayIndex(iso: IsoDate): number {
  const [y, m, d] = iso.split('-').map(Number);
  const dow = new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1)).getUTCDay();
  return (dow + 6) % 7; // 0 = lunes … 6 = domingo
}

function normalizePhrase(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

// ---------- curva diaria acumulada ----------

export interface DailyCumulativePoint {
  day: number;
  dateIso: IsoDate;
  dailyExpense: Pyg;
  cumulativeExpense: Pyg;
  idealCumulativeExpense: Pyg;
  isFuture: boolean;
}

export interface DailyCumulativeSeries {
  month: MonthKey;
  daysInMonth: number;
  elapsedDays: number;
  totalExpense: Pyg;
  averageDailyExpense: Pyg;
  projectedEndOfMonthExpense: Pyg;
  projectedMonthEndBalance: Pyg;
  availableBudgetPool: Pyg;
  points: DailyCumulativePoint[];
}

export interface DailyCumulativeInput {
  month: string;
  transactions: Transaction[];
  /** Presupuesto total destinado a gastos del mes (ingresos + arrastre − ahorro). */
  availableBudgetPool: Pyg;
  /** Día de referencia ISO 'YYYY-MM-DD'. Inyectable para tests. */
  todayIso: string;
}

/**
 * Serie de un punto por día del mes con el gasto acumulado real, el ritmo ideal
 * lineal del presupuesto y la proyección de cierre (ritmo promedio si el mes
 * está en curso, cierre real si es un mes pasado, 0 si es futuro).
 */
export function computeDailyCumulativeSeries(input: DailyCumulativeInput): DailyCumulativeSeries {
  const m = normalizeMonth(input.month);
  const dm = daysInMonth(m);
  const todayMonth = monthKey(input.todayIso);
  const isPast = m < todayMonth;
  const isCurrent = m === todayMonth;
  const todayDay = Math.min(Math.max(dayOfMonth(input.todayIso), 0), dm);
  const elapsedDays = isPast ? dm : isCurrent ? todayDay : 0;
  const pool = Math.max(0, Math.round(input.availableBudgetPool));

  const daily = new Array<Pyg>(dm).fill(0);
  for (const tx of input.transactions) {
    if (tx.type !== 'expense') continue;
    if (monthKey(tx.occurred_on) !== m) continue;
    const d = dayOfMonth(tx.occurred_on);
    if (d < 1 || d > dm) continue;
    daily[d - 1] = (daily[d - 1] ?? 0) + tx.amount;
  }

  let cumulative = 0;
  const points: DailyCumulativePoint[] = [];
  for (let day = 1; day <= dm; day++) {
    const dailyExpense = daily[day - 1] ?? 0;
    cumulative += dailyExpense;
    points.push({
      day,
      dateIso: dateIsoFor(m, day),
      dailyExpense,
      cumulativeExpense: cumulative,
      idealCumulativeExpense: Math.round((pool * day) / dm),
      isFuture: isCurrent ? day > todayDay : m > todayMonth,
    });
  }

  const totalExpense = cumulative;
  const spendThroughToday = elapsedDays > 0 ? (points[elapsedDays - 1]?.cumulativeExpense ?? 0) : 0;
  const averageDailyExpense = elapsedDays > 0 ? Math.round(spendThroughToday / elapsedDays) : 0;
  const projectedEndOfMonthExpense = isPast ? totalExpense : isCurrent ? Math.round(averageDailyExpense * dm) : 0;

  return {
    month: m,
    daysInMonth: dm,
    elapsedDays,
    totalExpense,
    averageDailyExpense,
    projectedEndOfMonthExpense,
    projectedMonthEndBalance: pool - projectedEndOfMonthExpense,
    availableBudgetPool: pool,
    points,
  };
}

// ---------- tendencia multi-mes ----------

export interface MonthlyTrendPoint {
  month: MonthKey;
  label: string;
  income: Pyg;
  expense: Pyg;
  savings: Pyg;
  netCarryover: Pyg;
}

export interface MultiMonthTrendInput {
  endMonth: string;
  monthsCount: number;
  transactions: Transaction[];
}

/** Últimos N meses en orden cronológico, incluyendo meses sin movimientos en 0. */
export function computeMultiMonthTrend(input: MultiMonthTrendInput): MonthlyTrendPoint[] {
  const count = Math.max(1, Math.trunc(input.monthsCount));
  const rows: MonthlyTrendPoint[] = [];
  for (let offset = count - 1; offset >= 0; offset--) {
    const m = addMonths(input.endMonth, -offset);
    let income = 0;
    let expense = 0;
    let savings = 0;
    for (const tx of input.transactions) {
      if (monthKey(tx.occurred_on) !== m) continue;
      if (tx.type === 'income') income += tx.amount;
      else if (tx.type === 'expense') expense += tx.amount;
      else if (tx.type === 'savings_contribution') savings += tx.amount;
    }
    rows.push({ month: m, label: monthLabel(m), income, expense, savings, netCarryover: income - expense - savings });
  }
  return rows;
}

// ---------- desglose por categoría ----------

export interface CategoryBreakdownItem {
  categoryId: string | null;
  name: string;
  color: string;
  amount: Pyg;
  percentage: number;
  transactionCount: number;
  previousAmount: Pyg;
  /** Variación porcentual frente al período anterior; null si no había gasto previo. */
  deltaPercentage: number | null;
}

export interface CategoryBreakdownInput {
  transactions: Transaction[];
  previousTransactions: Transaction[];
  categories: Category[];
}

const NO_CATEGORY_KEY = '__sin_categoria__';

/** Gastos agrupados por categoría, de mayor a menor, con % del total y delta vs. período previo. */
export function computeCategoryBreakdown(input: CategoryBreakdownInput): CategoryBreakdownItem[] {
  const byId = new Map<string, Category>(input.categories.map((c) => [c.id, c]));
  const current = new Map<string, { amount: number; count: number }>();
  const previous = new Map<string, number>();
  let total = 0;

  for (const tx of input.transactions) {
    if (tx.type !== 'expense') continue;
    const key = tx.category_id ?? NO_CATEGORY_KEY;
    const row = current.get(key) ?? { amount: 0, count: 0 };
    row.amount += tx.amount;
    row.count += 1;
    current.set(key, row);
    total += tx.amount;
  }
  for (const tx of input.previousTransactions) {
    if (tx.type !== 'expense') continue;
    const key = tx.category_id ?? NO_CATEGORY_KEY;
    previous.set(key, (previous.get(key) ?? 0) + tx.amount);
  }

  const items: CategoryBreakdownItem[] = [];
  for (const [key, row] of current) {
    const category = key === NO_CATEGORY_KEY ? null : byId.get(key) ?? null;
    const prevAmount = previous.get(key) ?? 0;
    items.push({
      categoryId: category?.id ?? null,
      name: category?.name ?? 'Sin categoría',
      color: category?.color ?? '#6B7280',
      amount: row.amount,
      percentage: total > 0 ? (row.amount / total) * 100 : 0,
      transactionCount: row.count,
      previousAmount: prevAmount,
      deltaPercentage: prevAmount > 0 ? ((row.amount - prevAmount) / prevAmount) * 100 : null,
    });
  }
  return items.sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name, 'es'));
}

// ---------- distribución por día de la semana ----------

export interface WeekdayStat {
  /** 0 = lunes … 6 = domingo. */
  weekday: number;
  label: string;
  totalAmount: Pyg;
  count: number;
  averageAmount: Pyg;
  percentage: number;
}

export function computeWeekdayDistribution(transactions: Transaction[]): WeekdayStat[] {
  const totals = new Array<Pyg>(7).fill(0);
  const counts = new Array<number>(7).fill(0);
  let total = 0;
  for (const tx of transactions) {
    if (tx.type !== 'expense') continue;
    const idx = weekdayIndex(tx.occurred_on);
    totals[idx] = (totals[idx] ?? 0) + tx.amount;
    counts[idx] = (counts[idx] ?? 0) + 1;
    total += tx.amount;
  }
  return WEEKDAY_LABELS.map((label, weekday) => {
    const totalAmount = totals[weekday] ?? 0;
    const count = counts[weekday] ?? 0;
    return {
      weekday,
      label,
      totalAmount,
      count,
      averageAmount: count > 0 ? Math.round(totalAmount / count) : 0,
      percentage: total > 0 ? (totalAmount / total) * 100 : 0,
    };
  });
}

// ---------- distribución por billetera ----------

export interface WalletSpendStat {
  accountId: string;
  name: string;
  kind: 'bank_qr' | 'cash';
  amount: Pyg;
  count: number;
  percentage: number;
}

/** Gasto (expense) desde cada cuenta operativa: Banco / QR y Efectivo. */
export function computeWalletDistribution(transactions: Transaction[], accounts: Account[]): WalletSpendStat[] {
  const operational = accounts.filter((a) => !a.is_archived && (a.kind === 'bank_qr' || a.kind === 'cash'));
  const byId = new Map<string, { amount: number; count: number }>();
  for (const account of operational) byId.set(account.id, { amount: 0, count: 0 });

  let total = 0;
  for (const tx of transactions) {
    if (tx.type !== 'expense') continue;
    const row = byId.get(tx.account_id);
    if (!row) continue;
    row.amount += tx.amount;
    row.count += 1;
    total += tx.amount;
  }

  return operational.map((account) => {
    const row = byId.get(account.id) ?? { amount: 0, count: 0 };
    return {
      accountId: account.id,
      name: account.name,
      kind: account.kind === 'cash' ? 'cash' : 'bank_qr',
      amount: row.amount,
      count: row.count,
      percentage: total > 0 ? (row.amount / total) * 100 : 0,
    };
  });
}

// ---------- tags, gastos hormiga y estructura fijo/variable ----------

export interface TagRankingItem {
  tag: string;
  amount: Pyg;
  count: number;
}

export interface RecurringNoteItem {
  label: string;
  count: number;
  subtotal: Pyg;
}

export interface AntSummary {
  total: Pyg;
  count: number;
  percentage: number;
  topRecurringNotes: RecurringNoteItem[];
}

export interface FixedVsVariable {
  fixedAmount: Pyg;
  variableAmount: Pyg;
  fixedPercentage: number;
  variablePercentage: number;
  fixedCount: number;
  variableCount: number;
}

export interface HighestExpenseDay {
  dateIso: IsoDate;
  amount: Pyg;
}

export interface TagAndAntInsights {
  tagRanking: TagRankingItem[];
  antSummary: AntSummary;
  fixedVsVariable: FixedVsVariable;
  averageTicket: Pyg;
  highestExpenseDay: HighestExpenseDay | null;
}

export interface TagAndAntInput {
  transactions: Transaction[];
  /** Umbral estricto: se consideran hormiga los gastos con amount < threshold. */
  threshold?: Pyg;
  /** Opcional: permite clasificar como fijo por nombre de categoría además del vínculo a recurring_expense. */
  categories?: Category[];
}

const DEFAULT_ANT_THRESHOLD: Pyg = 50_000;

/** Rankings de #tags, gastos hormiga, repeticiones de notas, fijo/variable y ticket promedio. */
export function computeTagAndAntInsights(input: TagAndAntInput): TagAndAntInsights {
  const threshold = input.threshold ?? DEFAULT_ANT_THRESHOLD;
  const categories = input.categories ?? [];
  const fixedCategoryIds = new Set(
    categories.filter((c) => /fijo|servicio/i.test(normalizePhrase(c.name))).map((c) => c.id),
  );

  const tagTotals = new Map<string, { amount: number; count: number }>();
  const dayTotals = new Map<IsoDate, Pyg>();
  const antNotes = new Map<string, { label: string; count: number; subtotal: number }>();
  let totalExpense = 0;
  let expenseCount = 0;
  let antTotal = 0;
  let antCount = 0;
  let fixedAmount = 0;
  let fixedCount = 0;
  let variableAmount = 0;
  let variableCount = 0;

  for (const tx of input.transactions) {
    if (tx.type !== 'expense') continue;
    totalExpense += tx.amount;
    expenseCount += 1;
    dayTotals.set(tx.occurred_on, (dayTotals.get(tx.occurred_on) ?? 0) + tx.amount);

    for (const rawTag of tx.tags) {
      const tag = normalizePhrase(rawTag);
      if (!tag) continue;
      const row = tagTotals.get(tag) ?? { amount: 0, count: 0 };
      row.amount += tx.amount;
      row.count += 1;
      tagTotals.set(tag, row);
    }

    const isFixed = tx.recurring_expense_id !== null || (tx.category_id !== null && fixedCategoryIds.has(tx.category_id));
    if (isFixed) { fixedAmount += tx.amount; fixedCount += 1; }
    else { variableAmount += tx.amount; variableCount += 1; }

    if (tx.amount < threshold) {
      antTotal += tx.amount;
      antCount += 1;
      const note = (tx.note ?? '').trim();
      const key = normalizePhrase(note) || 'sin nota';
      const row = antNotes.get(key) ?? { label: note || 'Sin nota', count: 0, subtotal: 0 };
      row.count += 1;
      row.subtotal += tx.amount;
      antNotes.set(key, row);
    }
  }

  const tagRanking = [...tagTotals.entries()]
    .map(([tag, row]) => ({ tag, amount: row.amount, count: row.count }))
    .sort((a, b) => b.amount - a.amount || b.count - a.count || a.tag.localeCompare(b.tag, 'es'));

  const topRecurringNotes = [...antNotes.values()]
    .sort((a, b) => b.count - a.count || b.subtotal - a.subtotal || a.label.localeCompare(b.label, 'es'))
    .slice(0, 5);

  const dayEntries = [...dayTotals.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const topDay = dayEntries[0];
  const highestExpenseDay: HighestExpenseDay | null = topDay ? { dateIso: topDay[0], amount: topDay[1] } : null;

  return {
    tagRanking,
    antSummary: {
      total: antTotal,
      count: antCount,
      percentage: totalExpense > 0 ? (antTotal / totalExpense) * 100 : 0,
      topRecurringNotes,
    },
    fixedVsVariable: {
      fixedAmount,
      variableAmount,
      fixedPercentage: totalExpense > 0 ? (fixedAmount / totalExpense) * 100 : 0,
      variablePercentage: totalExpense > 0 ? (variableAmount / totalExpense) * 100 : 0,
      fixedCount,
      variableCount,
    },
    averageTicket: expenseCount > 0 ? Math.round(totalExpense / expenseCount) : 0,
    highestExpenseDay,
  };
}
