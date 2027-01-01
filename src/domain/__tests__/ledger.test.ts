import { describe, it, expect } from 'vitest';
import {
  computeAccountBalances, computeMonthlyMetrics, computeCarryoverPreviousMonths, sweepCarryoverToGoal, daysInMonth, addMonths,
} from '../ledger.ts';
import type { Account, Profile, Transaction, Receivable } from '../types.ts';

const USER = '00000000-0000-4000-8000-000000000001';
const BANK = '00000000-0000-4000-8000-0000000000a1';
const CASH = '00000000-0000-4000-8000-0000000000a2';
const SAVINGS = '00000000-0000-4000-8000-0000000000a3';
const CAT = '00000000-0000-4000-8000-0000000000c1';
const GOAL = '00000000-0000-4000-8000-0000000000g1';

function acc(id: string, name: string, kind: Account['kind'], initial = 0): Account {
  return { id, user_id: USER, name, kind, initial_balance: initial, icon: 'wallet', color: '#10b981', sort_order: 0, is_archived: false, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' };
}
const accounts: Account[] = [acc(BANK, 'Banco / QR', 'bank_qr', 100000), acc(CASH, 'Efectivo', 'cash', 20000), acc(SAVINGS, 'Alcancía', 'savings', 0)];

const profile: Profile = {
  id: USER, display_name: 'Ricardo', default_monthly_income: 3185000, default_monthly_savings: 800000,
  ant_expense_threshold: 50000, tracking_start_month: '2026-01-01', role: 'admin', onboarding_completed: true,
  pink_mode: false, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z',
};

let seq = 0;
function tx(partial: Partial<Transaction> & Pick<Transaction, 'type' | 'amount' | 'occurred_on' | 'account_id'>): Transaction {
  seq++;
  return {
    id: '00000000-0000-4000-8000-' + String(seq).padStart(12, '0'), user_id: USER,
    destination_account_id: null, category_id: CAT, savings_goal_id: null, recurring_expense_id: null, receivable_id: null,
    note: null, tags: [], is_monthly_salary: false, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z',
    ...partial,
  };
}

describe('computeAccountBalances', () => {
  it('saldos independientes por billetera', () => {
    const txs: Transaction[] = [
      tx({ type: 'income', amount: 50000, occurred_on: '2026-12-01', account_id: BANK }),
      tx({ type: 'expense', amount: 10000, occurred_on: '2026-12-02', account_id: BANK }),
      tx({ type: 'expense', amount: 5000, occurred_on: '2026-12-02', account_id: CASH }),
    ];
    const balances = computeAccountBalances(accounts, txs);
    const bank = balances.find((b) => b.accountId === BANK)!;
    const cash = balances.find((b) => b.accountId === CASH)!;
    expect(bank.balance).toBe(140000); // 100000 + 50000 - 10000
    expect(cash.balance).toBe(15000);  // 20000 - 5000
    expect(balances.find((b) => b.accountId === SAVINGS)!.balance).toBe(0);
  });

  it('transferencias internas no cambian patrimonio total', () => {
    const txs = [tx({ type: 'transfer', amount: 30000, occurred_on: '2026-12-03', account_id: BANK, destination_account_id: CASH, category_id: null })];
    const b = computeAccountBalances(accounts, txs);
    const total = b.reduce((s, x) => s + x.balance, 0);
    expect(b.find((x) => x.accountId === BANK)!.balance).toBe(70000);
    expect(b.find((x) => x.accountId === CASH)!.balance).toBe(50000);
    expect(total).toBe(120000);
  });

  it('aporte a meta mueve a alcancía', () => {
    const txs = [tx({ type: 'savings_contribution', amount: 800000, occurred_on: '2026-12-05', account_id: BANK, destination_account_id: SAVINGS, savings_goal_id: GOAL, category_id: null })];
    const b = computeAccountBalances(accounts, txs);
    expect(b.find((x) => x.accountId === BANK)!.balance).toBe(100000 - 800000);
    expect(b.find((x) => x.accountId === SAVINGS)!.balance).toBe(800000);
  });
});

describe('carryover entre meses', () => {
  it('arrastre positivo', () => {
    const txs = [
      tx({ type: 'income', amount: 100000, occurred_on: '2026-01-10', account_id: BANK }),
      tx({ type: 'expense', amount: 30000, occurred_on: '2026-01-20', account_id: BANK }),
      tx({ type: 'expense', amount: 20000, occurred_on: '2026-02-10', account_id: BANK }),
    ];
    expect(computeCarryoverPreviousMonths(txs, profile, '2026-03')).toBe(50000); // (100k-30k)-20k
  });
  it('arrastre negativo', () => {
    const txs = [tx({ type: 'expense', amount: 50000, occurred_on: '2026-01-15', account_id: BANK })];
    expect(computeCarryoverPreviousMonths(txs, profile, '2026-02')).toBe(-50000);
  });
  it('excluye el mes actual y meses previos al inicio', () => {
    const txs = [
      tx({ type: 'income', amount: 999999, occurred_on: '2025-12-15', account_id: BANK }), // antes del inicio
      tx({ type: 'income', amount: 100000, occurred_on: '2026-02-10', account_id: BANK }), // mes actual
      tx({ type: 'income', amount: 40000, occurred_on: '2026-01-10', account_id: BANK }),
    ];
    expect(computeCarryoverPreviousMonths(txs, profile, '2026-02')).toBe(40000);
  });
  it('el ahorro resta del arrastre', () => {
    const txs = [
      tx({ type: 'income', amount: 1000000, occurred_on: '2026-01-10', account_id: BANK }),
      tx({ type: 'savings_contribution', amount: 800000, occurred_on: '2026-01-15', account_id: BANK, destination_account_id: SAVINGS, savings_goal_id: GOAL, category_id: null }),
    ];
    expect(computeCarryoverPreviousMonths(txs, profile, '2026-02')).toBe(200000);
  });
  it('sueldo del día 1 del mes de inicio cuenta aunque el seguimiento empiece a mitad de mes', () => {
    // Caso real: inicio de seguimiento 2026-12-02; el botón "Registrar sueldo"
    // fecha la transacción el 2026-12-01. El sobrante de enero debe incluirlo.
    const midMonthStart: Profile = { ...profile, tracking_start_month: '2026-12-02' };
    const txs = [
      tx({ type: 'income', amount: 2000000, occurred_on: '2026-12-01', account_id: BANK, is_monthly_salary: true }),
      tx({ type: 'expense', amount: 100000, occurred_on: '2026-12-20', account_id: BANK }),
      tx({ type: 'income', amount: 999999, occurred_on: '2026-11-30', account_id: BANK }), // mes previo al inicio
    ];
    expect(computeCarryoverPreviousMonths(txs, midMonthStart, '2027-01')).toBe(1900000);
  });
});

describe('computeMonthlyMetrics', () => {
  const month = '2026-12';
  it('presupuesto disponible = ingresos + arrastre - gastos - ahorro', () => {
    const txs = [
      tx({ type: 'income', amount: 3185000, occurred_on: '2026-12-01', account_id: BANK, is_monthly_salary: true }),
      tx({ type: 'income', amount: 40000, occurred_on: '2026-01-10', account_id: BANK }), // arrastre +40k
      tx({ type: 'expense', amount: 100000, occurred_on: '2026-12-10', account_id: BANK }),
      tx({ type: 'savings_contribution', amount: 800000, occurred_on: '2026-12-05', account_id: BANK, destination_account_id: SAVINGS, savings_goal_id: GOAL, category_id: null }),
    ];
    const m = computeMonthlyMetrics({ month, profile, transactions: txs, recurringExpenses: [], receivables: [], today: '2026-12-15' });
    expect(m.monthIncome).toBe(3185000);
    expect(m.monthExpenses).toBe(100000);
    expect(m.monthSavings).toBe(800000);
    expect(m.carryoverPreviousMonths).toBe(40000);
    expect(m.availableBudget).toBe(3185000 + 40000 - 100000 - 800000); // 2.325.000
  });

  it('gastos fijos pendientes reducen disponible y cuota diaria', () => {
    const txs = [tx({ type: 'income', amount: 100000, occurred_on: '2026-12-01', account_id: BANK })];
    const recurring = [{ id: '00000000-0000-4000-8000-0000000000r1', user_id: USER, account_id: BANK, category_id: CAT, title: 'Internet', amount: 20000, due_day: 10, is_active: true, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' }];
    const m = computeMonthlyMetrics({ month, profile, transactions: txs, recurringExpenses: recurring, receivables: [], today: '2026-12-15' });
    expect(m.pendingRecurringTotal).toBe(20000);
    expect(m.availableAfterPendingRecurring).toBe(m.availableBudget - 20000);
    // Diciembre 2026 tiene 31 días; hoy día 15 -> 17 restantes
    expect(m.remainingDays).toBe(17);
    expect(m.dailyAllowance).toBe(Math.max(0, Math.floor((m.availableBudget - 20000) / 17)));
  });

  it('gasto fijo ya pagado no cuenta como pendiente', () => {
    const recId = '00000000-0000-4000-8000-0000000000r1';
    const txs = [tx({ type: 'expense', amount: 20000, occurred_on: '2026-12-10', account_id: BANK, recurring_expense_id: recId })];
    const recurring = [{ id: recId, user_id: USER, account_id: BANK, category_id: CAT, title: 'Internet', amount: 20000, due_day: 10, is_active: true, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' }];
    const m = computeMonthlyMetrics({ month, profile, transactions: txs, recurringExpenses: recurring, receivables: [], today: '2026-12-15' });
    expect(m.pendingRecurringTotal).toBe(0);
  });

  it('el saldo de diciembre fluye a enero: hero de enero = neto de diciembre + movimientos de enero', () => {
    // Reproducción del reporte: inicio 2026-12-02, sueldo 2M fechado 2026-12-01,
    // "Apartar ahorro" de 800k el 2027-01-01. Antes daba -800.000; ahora 1.200.000.
    const midMonthStart: Profile = { ...profile, tracking_start_month: '2026-12-02' };
    const txs = [
      tx({ type: 'income', amount: 2000000, occurred_on: '2026-12-01', account_id: BANK, is_monthly_salary: true }),
      tx({ type: 'savings_contribution', amount: 800000, occurred_on: '2027-01-01', account_id: BANK, destination_account_id: SAVINGS }),
    ];
    const jan = computeMonthlyMetrics({ month: '2027-01', profile: midMonthStart, transactions: txs, recurringExpenses: [], receivables: [], today: '2027-01-01' });
    expect(jan.carryoverPreviousMonths).toBe(2000000);
    expect(jan.availableBudget).toBe(1200000);
  });

  it('pacing on_track / caution / over', () => {
    const baseTx = [tx({ type: 'income', amount: 100000, occurred_on: '2026-12-01', account_id: BANK })];
    // sin gastos -> on_track
    expect(computeMonthlyMetrics({ month, profile, transactions: baseTx, recurringExpenses: [], receivables: [], today: '2026-12-15' }).pacingStatus).toBe('on_track');
    // gasta rápido pero sin exceder -> caution
    const caution = [...baseTx, tx({ type: 'expense', amount: 40000, occurred_on: '2026-12-02', account_id: BANK })];
    expect(computeMonthlyMetrics({ month, profile, transactions: caution, recurringExpenses: [], receivables: [], today: '2026-12-02' }).pacingStatus).toBe('caution');
    // excede presupuesto -> over
    const over = [...baseTx, tx({ type: 'expense', amount: 150000, occurred_on: '2026-12-02', account_id: BANK })];
    expect(computeMonthlyMetrics({ month, profile, transactions: over, recurringExpenses: [], receivables: [], today: '2026-12-15' }).pacingStatus).toBe('over');
  });

  it('gastos hormiga: total, conteo, umbral estricto', () => {
    const txs = [
      tx({ type: 'income', amount: 100000, occurred_on: '2026-12-01', account_id: BANK }),
      tx({ type: 'expense', amount: 49000, occurred_on: '2026-12-03', account_id: BANK }),
      tx({ type: 'expense', amount: 49999, occurred_on: '2026-12-04', account_id: BANK }),
      tx({ type: 'expense', amount: 50000, occurred_on: '2026-12-05', account_id: BANK }), // NO cuenta (no menor estricto)
      tx({ type: 'expense', amount: 80000, occurred_on: '2026-12-06', account_id: BANK }), // NO
    ];
    const m = computeMonthlyMetrics({ month, profile, transactions: txs, recurringExpenses: [], receivables: [], today: '2026-12-15' });
    expect(m.antExpensesCount).toBe(2);
    expect(m.antExpensesTotal).toBe(98999);
  });
});

describe('saldo inicial en el presupuesto disponible', () => {
  const month = '2027-01';
  const jan = { today: '2027-01-01' };
  it('los saldos iniciales de billeteras gastables entran al disponible (la Alcancía no)', () => {
    const accs = [acc(BANK, 'Banco / QR', 'bank_qr', 1_500_000), acc(CASH, 'Efectivo', 'cash', 500_000), acc(SAVINGS, 'Alcancía', 'savings', 300_000)];
    const m = computeMonthlyMetrics({ month, profile, transactions: [], recurringExpenses: [], receivables: [], accounts: accs, ...jan });
    expect(m.initialBalancePool).toBe(2_000_000);
    expect(m.availableBudget).toBe(2_000_000);
  });
  it('billeteras archivadas no alimentan el disponible', () => {
    const archivedCash = { ...acc(CASH, 'Efectivo', 'cash', 500_000), is_archived: true };
    const accs = [acc(BANK, 'Banco / QR', 'bank_qr', 1_500_000), archivedCash];
    const m = computeMonthlyMetrics({ month, profile, transactions: [], recurringExpenses: [], receivables: [], accounts: accs, ...jan });
    expect(m.initialBalancePool).toBe(1_500_000);
  });
  it('el disponible de enero = saldo inicial + neto de diciembre + movimientos de enero', () => {
    const accs = [acc(BANK, 'Banco / QR', 'bank_qr', 1_000_000), acc(CASH, 'Efectivo', 'cash', 0), acc(SAVINGS, 'Alcancía', 'savings', 0)];
    const midMonthStart: Profile = { ...profile, tracking_start_month: '2026-12-02' };
    const txs = [
      tx({ type: 'income', amount: 2_000_000, occurred_on: '2026-12-29', account_id: BANK, is_monthly_salary: true }),
      tx({ type: 'savings_contribution', amount: 800_000, occurred_on: '2027-01-01', account_id: BANK, destination_account_id: SAVINGS }),
    ];
    const m = computeMonthlyMetrics({ month, profile: midMonthStart, transactions: txs, recurringExpenses: [], receivables: [], accounts: accs, ...jan });
    expect(m.carryoverPreviousMonths).toBe(2_000_000);
    expect(m.initialBalancePool).toBe(1_000_000);
    expect(m.availableBudget).toBe(2_000_000 + 1_000_000 - 800_000); // 2.200.000
  });
});

describe('gastos compartidos / reembolsos (aislamiento)', () => {
  const month = '2026-12';
  const recId = '00000000-0000-4000-8000-0000000000d1';
  it('parte prestada no es gasto ni ingreso; por cobrar pendiente', () => {
    const txs = [
      tx({ type: 'income', amount: 3185000, occurred_on: '2026-12-01', account_id: BANK }),
      tx({ type: 'expense', amount: 25000, occurred_on: '2026-12-10', account_id: BANK }), // mi parte
      tx({ type: 'receivable_outflow', amount: 25000, occurred_on: '2026-12-10', account_id: BANK, receivable_id: recId, category_id: null }), // parte prestada
    ];
    const receivables: Receivable[] = [{ id: recId, user_id: USER, debtor_name: 'Juan', description: 'Cena', amount: 25000, occurred_on: '2026-12-10', status: 'pending', settled_on: null, settled_account_id: null, created_at: '2026-12-10T00:00:00Z', updated_at: '2026-12-10T00:00:00Z' }];
    const m = computeMonthlyMetrics({ month, profile, transactions: txs, recurringExpenses: [], receivables, today: '2026-12-15' });
    expect(m.monthExpenses).toBe(25000); // solo mi parte
    expect(m.monthIncome).toBe(3185000);
    expect(m.pendingReceivablesTotal).toBe(25000);
  });
  it('reembolso cobrado no es ingreso y limpia por cobrar', () => {
    const txs = [
      tx({ type: 'income', amount: 3185000, occurred_on: '2026-12-01', account_id: BANK }),
      tx({ type: 'expense', amount: 25000, occurred_on: '2026-12-10', account_id: BANK }),
      tx({ type: 'receivable_outflow', amount: 25000, occurred_on: '2026-12-10', account_id: BANK, receivable_id: recId, category_id: null }),
      tx({ type: 'receivable_repayment', amount: 25000, occurred_on: '2026-12-12', account_id: BANK, receivable_id: recId, category_id: null }),
    ];
    const receivables: Receivable[] = [{ id: recId, user_id: USER, debtor_name: 'Juan', description: 'Cena', amount: 25000, occurred_on: '2026-12-10', status: 'settled', settled_on: '2026-12-12', settled_account_id: BANK, created_at: '2026-12-10T00:00:00Z', updated_at: '2026-12-12T00:00:00Z' }];
    const m = computeMonthlyMetrics({ month, profile, transactions: txs, recurringExpenses: [], receivables, today: '2026-12-15' });
    expect(m.monthIncome).toBe(3185000); // reembolso NO es ingreso
    expect(m.pendingReceivablesTotal).toBe(0);
  });
});

describe('sweepCarryoverToGoal', () => {
  it('barrido de sobrante acumulado a meta', () => {
    const txs = [tx({ type: 'income', amount: 100000, occurred_on: '2026-01-10', account_id: BANK })];
    const sweep = sweepCarryoverToGoal({ month: '2026-02', profile, transactions: txs, accountId: BANK, destinationAccountId: SAVINGS, savingsGoalId: GOAL, occurredOn: '2026-02-01' });
    expect(sweep.amount).toBe(100000);
    expect(sweep.transaction).not.toBeNull();
    expect(sweep.transaction!.type).toBe('savings_contribution');
    expect(sweep.transaction!.savings_goal_id).toBe(GOAL);
    // tras aplicar, el arrastre de meses anteriores vuelve a 0
    const after = computeCarryoverPreviousMonths([...txs, { ...sweep.transaction!, id: 'x', user_id: USER, created_at: '2026-02-01T00:00:00Z', updated_at: '2026-02-01T00:00:00Z' }], profile, '2026-03');
    expect(after).toBe(0);
  });
  it('sin sobrante positivo no genera barrido', () => {
    const txs = [tx({ type: 'expense', amount: 100000, occurred_on: '2026-01-10', account_id: BANK })];
    expect(sweepCarryoverToGoal({ month: '2026-02', profile, transactions: txs, accountId: BANK, destinationAccountId: SAVINGS, savingsGoalId: GOAL }).transaction).toBeNull();
  });
});

describe('helpers de mes', () => {
  it('daysInMonth', () => { expect(daysInMonth('2026-12')).toBe(31); expect(daysInMonth('2026-02')).toBe(28); expect(daysInMonth('2024-02')).toBe(29); });
  it('addMonths', () => { expect(addMonths('2026-12', 1)).toBe('2027-01'); expect(addMonths('2026-01', -1)).toBe('2025-12'); });
});
