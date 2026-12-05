import { describe, expect, it } from 'vitest';
import type { Account, Category, Transaction, TransactionType } from '../types.ts';
import {
  computeCategoryBreakdown,
  computeDailyCumulativeSeries,
  computeMultiMonthTrend,
  computeTagAndAntInsights,
  computeWalletDistribution,
  computeWeekdayDistribution,
} from '../analytics.ts';

let seq = 0;

function tx(input: {
  type: TransactionType;
  amount: number;
  occurred_on: string;
  account_id?: string;
  category_id?: string | null;
  note?: string | null;
  tags?: string[];
  recurring_expense_id?: string | null;
}): Transaction {
  seq += 1;
  return {
    id: `tx-${seq}`,
    user_id: 'user-1',
    type: input.type,
    amount: input.amount,
    occurred_on: input.occurred_on,
    account_id: input.account_id ?? 'bank',
    destination_account_id: null,
    category_id: input.category_id ?? null,
    savings_goal_id: null,
    recurring_expense_id: input.recurring_expense_id ?? null,
    receivable_id: null,
    note: input.note ?? null,
    tags: input.tags ?? [],
    is_monthly_salary: false,
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
  };
}

function category(id: string, name: string, color = '#10B981'): Category {
  return {
    id, user_id: 'user-1', name, kind: 'expense', icon: 'tag', color,
    sort_order: 0, is_archived: false, created_at: '2026-01-01T00:00:00.000Z',
  };
}

function account(id: string, name: string, kind: Account['kind'], archived = false): Account {
  return {
    id, user_id: 'user-1', name, kind, initial_balance: 0, icon: 'wallet', color: '#10B981',
    sort_order: 0, is_archived: archived, created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-01-01T00:00:00.000Z',
  };
}

describe('computeDailyCumulativeSeries', () => {
  const transactions = [
    tx({ type: 'expense', amount: 10_000, occurred_on: '2026-03-01' }),
    tx({ type: 'expense', amount: 20_000, occurred_on: '2026-03-05' }),
    tx({ type: 'income', amount: 3_000_000, occurred_on: '2026-03-01' }),
    tx({ type: 'savings_contribution', amount: 800_000, occurred_on: '2026-03-02' }),
  ];

  it('acumula el gasto real y traza el ritmo ideal lineal', () => {
    const series = computeDailyCumulativeSeries({
      month: '2026-03', transactions, availableBudgetPool: 310_000, todayIso: '2026-03-10',
    });

    expect(series.daysInMonth).toBe(31);
    expect(series.elapsedDays).toBe(10);
    expect(series.points).toHaveLength(31);
    expect(series.points[0]?.day).toBe(1);
    expect(series.points[0]?.dateIso).toBe('2026-03-01');
    expect(series.points[0]?.dailyExpense).toBe(10_000);
    expect(series.points[0]?.cumulativeExpense).toBe(10_000);
    expect(series.points[0]?.idealCumulativeExpense).toBe(10_000);
    expect(series.points[0]?.isFuture).toBe(false);
    expect(series.points[4]?.cumulativeExpense).toBe(30_000);
    expect(series.points[10]?.isFuture).toBe(true);
    expect(series.totalExpense).toBe(30_000);
  });

  it('proyecta el cierre con el ritmo promedio del mes en curso', () => {
    const series = computeDailyCumulativeSeries({
      month: '2026-03', transactions, availableBudgetPool: 310_000, todayIso: '2026-03-10',
    });

    expect(series.averageDailyExpense).toBe(3_000);
    expect(series.projectedEndOfMonthExpense).toBe(93_000);
    expect(series.projectedMonthEndBalance).toBe(217_000);
  });

  it('usa el cierre real en un mes pasado y 0 en un mes futuro', () => {
    const feb = [
      tx({ type: 'expense', amount: 15_000, occurred_on: '2026-02-03' }),
      tx({ type: 'expense', amount: 5_000, occurred_on: '2026-02-27' }),
    ];
    const past = computeDailyCumulativeSeries({
      month: '2026-02', transactions: feb, availableBudgetPool: 100_000, todayIso: '2026-03-10',
    });
    expect(past.elapsedDays).toBe(28);
    expect(past.totalExpense).toBe(20_000);
    expect(past.projectedEndOfMonthExpense).toBe(20_000);
    expect(past.projectedMonthEndBalance).toBe(80_000);
    expect(past.points.every((p) => !p.isFuture)).toBe(true);

    const future = computeDailyCumulativeSeries({
      month: '2026-05', transactions: feb, availableBudgetPool: 100_000, todayIso: '2026-03-10',
    });
    expect(future.elapsedDays).toBe(0);
    expect(future.projectedEndOfMonthExpense).toBe(0);
    expect(future.points.every((p) => p.isFuture)).toBe(true);
  });
});

describe('computeMultiMonthTrend', () => {
  it('devuelve N meses cronológicos incluyendo meses vacíos en 0', () => {
    const rows = computeMultiMonthTrend({
      endMonth: '2026-01',
      monthsCount: 6,
      transactions: [
        tx({ type: 'income', amount: 1_000, occurred_on: '2026-01-02' }),
        tx({ type: 'expense', amount: 400, occurred_on: '2025-12-10' }),
        tx({ type: 'savings_contribution', amount: 100, occurred_on: '2026-01-03' }),
      ],
    });

    expect(rows.map((r) => r.month)).toEqual(['2025-08', '2025-09', '2025-10', '2025-11', '2025-12', '2026-01']);
    expect(rows.map((r) => r.label)).toEqual(['Ago 25', 'Sep 25', 'Oct 25', 'Nov 25', 'Dic 25', 'Ene 26']);
    expect(rows[0]).toMatchObject({ income: 0, expense: 0, savings: 0, netCarryover: 0 });
    expect(rows[4]).toMatchObject({ income: 0, expense: 400, savings: 0, netCarryover: -400 });
    expect(rows[5]).toMatchObject({ income: 1_000, expense: 0, savings: 100, netCarryover: 900 });
  });
});

describe('computeCategoryBreakdown', () => {
  const categories = [category('food', 'Comida'), category('transport', 'Transporte', '#F43F5E')];

  it('agrupa, ordena y calcula porcentajes y delta contra el período anterior', () => {
    const items = computeCategoryBreakdown({
      categories,
      transactions: [
        tx({ type: 'expense', amount: 40_000, occurred_on: '2026-03-02', category_id: 'food' }),
        tx({ type: 'expense', amount: 20_000, occurred_on: '2026-03-03', category_id: 'food' }),
        tx({ type: 'expense', amount: 40_000, occurred_on: '2026-03-04', category_id: 'transport' }),
        tx({ type: 'income', amount: 900_000, occurred_on: '2026-03-01', category_id: 'food' }),
      ],
      previousTransactions: [
        tx({ type: 'expense', amount: 30_000, occurred_on: '2026-02-02', category_id: 'food' }),
      ],
    });

    expect(items).toHaveLength(2);
    expect(items[0]?.name).toBe('Comida');
    expect(items[0]?.amount).toBe(60_000);
    expect(items[0]?.transactionCount).toBe(2);
    expect(items[0]?.percentage).toBeCloseTo(60, 6);
    expect(items[0]?.deltaPercentage).toBeCloseTo(100, 6);
    expect(items[1]?.name).toBe('Transporte');
    expect(items[1]?.percentage).toBeCloseTo(40, 6);
    expect(items[1]?.previousAmount).toBe(0);
    expect(items[1]?.deltaPercentage).toBeNull();
  });

  it('no produce NaN ni Infinity sin gastos', () => {
    const items = computeCategoryBreakdown({ categories, transactions: [], previousTransactions: [] });
    expect(items).toEqual([]);
    expect(Number.isNaN(items.length)).toBe(false);
  });
});

describe('computeWeekdayDistribution', () => {
  it('agrupa de lunes a domingo con total, conteo, promedio y porcentaje', () => {
    const result = computeWeekdayDistribution([
      tx({ type: 'expense', amount: 1_000, occurred_on: '2026-01-05' }), // lunes
      tx({ type: 'expense', amount: 2_000, occurred_on: '2026-01-05' }), // lunes
      tx({ type: 'expense', amount: 5_000, occurred_on: '2026-01-10' }), // sábado
      tx({ type: 'income', amount: 99_000, occurred_on: '2026-01-05' }),
    ]);

    expect(result).toHaveLength(7);
    expect(result.map((d) => d.label)).toEqual(['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']);
    expect(result[0]).toMatchObject({ totalAmount: 3_000, count: 2, averageAmount: 1_500 });
    expect(result[0]?.percentage).toBeCloseTo(37.5, 6);
    expect(result[5]).toMatchObject({ totalAmount: 5_000, count: 1, averageAmount: 5_000 });
    expect(result[5]?.percentage).toBeCloseTo(62.5, 6);
    expect(result[1]).toMatchObject({ totalAmount: 0, count: 0, averageAmount: 0, percentage: 0 });
  });
});

describe('computeWalletDistribution', () => {
  it('solo considera cuentas operativas activas y gastos', () => {
    const accounts = [
      account('bank', 'Banco / QR', 'bank_qr'),
      account('cash', 'Efectivo', 'cash'),
      account('savings', 'Alcancía', 'savings'),
      account('old', 'Banco viejo', 'bank_qr', true),
    ];
    const result = computeWalletDistribution([
      tx({ type: 'expense', amount: 1_000, occurred_on: '2026-03-01', account_id: 'bank' }),
      tx({ type: 'expense', amount: 3_000, occurred_on: '2026-03-02', account_id: 'cash' }),
      tx({ type: 'expense', amount: 900, occurred_on: '2026-03-03', account_id: 'savings' }),
      tx({ type: 'expense', amount: 500, occurred_on: '2026-03-04', account_id: 'old' }),
      tx({ type: 'income', amount: 50_000, occurred_on: '2026-03-05', account_id: 'bank' }),
    ], accounts);

    expect(result).toHaveLength(2);
    expect(result[0]).toMatchObject({ name: 'Banco / QR', amount: 1_000, count: 1 });
    expect(result[0]?.percentage).toBeCloseTo(25, 6);
    expect(result[1]).toMatchObject({ name: 'Efectivo', amount: 3_000, count: 1 });
    expect(result[1]?.percentage).toBeCloseTo(75, 6);
  });
});

describe('computeTagAndAntInsights', () => {
  const categories = [category('fixed', 'Servicios / Fijos'), category('food', 'Comida')];
  const transactions = [
    tx({ type: 'expense', amount: 30_000, occurred_on: '2026-03-02', category_id: 'food', note: 'Almuerzo', tags: ['ofi', 'viaje'] }),
    tx({ type: 'expense', amount: 20_000, occurred_on: '2026-03-02', category_id: 'food', note: ' almuerzo ', tags: ['ofi'] }),
    tx({ type: 'expense', amount: 50_000, occurred_on: '2026-03-03', category_id: 'food', note: 'Súper', tags: ['casa'] }),
    tx({ type: 'expense', amount: 60_000, occurred_on: '2026-03-04', category_id: 'food', note: 'Alquiler', recurring_expense_id: 'rec-1', tags: ['casa'] }),
    tx({ type: 'expense', amount: 10_000, occurred_on: '2026-03-05', category_id: 'fixed', note: '', tags: [] }),
  ];

  it('rankea #tags por monto y cuenta', () => {
    const result = computeTagAndAntInsights({ transactions, threshold: 50_000 });
    expect(result.tagRanking[0]).toMatchObject({ tag: 'casa', amount: 110_000, count: 2 });
    expect(result.tagRanking[1]).toMatchObject({ tag: 'ofi', amount: 50_000, count: 2 });
    expect(result.tagRanking[2]).toMatchObject({ tag: 'viaje', amount: 30_000, count: 1 });
  });

  it('aplica el umbral estricto (<) y agrupa notas repetidas normalizadas', () => {
    const result = computeTagAndAntInsights({ transactions, threshold: 50_000 });
    expect(result.antSummary.total).toBe(60_000);
    expect(result.antSummary.count).toBe(3);
    expect(result.antSummary.percentage).toBeCloseTo((60_000 / 170_000) * 100, 6);
    expect(result.antSummary.topRecurringNotes[0]).toMatchObject({ label: 'Almuerzo', count: 2, subtotal: 50_000 });
    expect(result.antSummary.topRecurringNotes[1]).toMatchObject({ label: 'Sin nota', count: 1, subtotal: 10_000 });
  });

  it('separa fijos (recurring o categoría de servicio) de variables', () => {
    const result = computeTagAndAntInsights({ transactions, threshold: 50_000, categories });
    expect(result.fixedVsVariable).toMatchObject({
      fixedAmount: 70_000, fixedCount: 2, variableAmount: 100_000, variableCount: 3,
    });
    expect(result.fixedVsVariable.fixedPercentage).toBeCloseTo((70_000 / 170_000) * 100, 6);
    expect(result.fixedVsVariable.variablePercentage).toBeCloseTo((100_000 / 170_000) * 100, 6);
  });

  it('calcula ticket promedio y día más costoso', () => {
    const result = computeTagAndAntInsights({ transactions, threshold: 50_000 });
    expect(result.averageTicket).toBe(34_000);
    expect(result.highestExpenseDay).toEqual({ dateIso: '2026-03-04', amount: 60_000 });
  });

  it('sin gastos devuelve ceros y null sin NaN', () => {
    const result = computeTagAndAntInsights({ transactions: [], threshold: 50_000 });
    expect(result.antSummary.percentage).toBe(0);
    expect(result.fixedVsVariable.fixedPercentage).toBe(0);
    expect(result.fixedVsVariable.variablePercentage).toBe(0);
    expect(result.averageTicket).toBe(0);
    expect(result.highestExpenseDay).toBeNull();
    expect(result.tagRanking).toEqual([]);
  });
});
