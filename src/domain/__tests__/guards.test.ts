import { describe, expect, it } from 'vitest';
import { canDeleteAccount, canDeleteCategory, computeGoalDeletionSummary } from '../guards.ts';
import type {
  Account, QuickShortcut, RecurringExpense, SavingsGoal, Transaction,
} from '../types.ts';

const USER = '00000000-0000-4000-8000-000000000001';
const ACCOUNT = '00000000-0000-4000-8000-0000000000a1';
const OTHER = '00000000-0000-4000-8000-0000000000a2';
const CATEGORY = '00000000-0000-4000-8000-0000000000c1';
const GOAL = '00000000-0000-4000-8000-0000000000g1';

function account(id: string, archived = false): Account {
  return {
    id, user_id: USER, name: 'Billetera ' + id.slice(-2), kind: 'bank_qr', initial_balance: 0,
    icon: 'landmark', color: '#10b981', sort_order: 1, is_archived: archived,
    created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z',
  };
}

function transaction(id: string, accountId = ACCOUNT, categoryId: string | null = CATEGORY): Transaction {
  return {
    id, user_id: USER, type: 'expense', amount: 10000, occurred_on: '2026-12-01',
    account_id: accountId, destination_account_id: null, category_id: categoryId,
    savings_goal_id: null, recurring_expense_id: null, receivable_id: null,
    note: null, tags: [], is_monthly_salary: false,
    created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z',
  };
}

function recurring(id = '00000000-0000-4000-8000-0000000000r1'): RecurringExpense {
  return {
    id, user_id: USER, account_id: ACCOUNT, category_id: CATEGORY, title: 'Alquiler',
    amount: 500000, due_day: 5, is_active: true,
    created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z',
  };
}

function shortcut(id = '00000000-0000-4000-8000-0000000000s1'): QuickShortcut {
  return {
    id, user_id: USER, title: 'Almuerzo', amount: null, account_id: ACCOUNT, category_id: CATEGORY,
    note: null, tags: [], sort_order: 1, created_at: '2026-01-01T00:00:00Z',
  };
}

function goal(id = GOAL): SavingsGoal {
  return {
    id, user_id: USER, title: 'Notebook', target_amount: 3000000, target_date: null,
    status: 'active', is_primary: true,
    created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z',
  };
}

describe('canDeleteAccount', () => {
  it('bloquea cuando tiene movimientos y cuenta exacta', () => {
    const result = canDeleteAccount({
      accountId: ACCOUNT, accounts: [account(ACCOUNT), account(OTHER)],
      transactions: [transaction('t1')], recurringExpenses: [], quickShortcuts: [],
    });
    expect(result.allowed).toBe(false);
    expect(result.usageCount).toBe(1);
    expect(result.reason).toContain('1 movimiento');
  });

  it('bloquea cuando tiene gastos fijos o atajos', () => {
    const base = {
      accountId: ACCOUNT, accounts: [account(ACCOUNT), account(OTHER)],
      transactions: [], recurringExpenses: [], quickShortcuts: [],
    };
    expect(canDeleteAccount({ ...base, recurringExpenses: [recurring()] }).allowed).toBe(false);
    expect(canDeleteAccount({ ...base, quickShortcuts: [shortcut()] }).allowed).toBe(false);
  });

  it('bloquea la única billetera activa', () => {
    const result = canDeleteAccount({
      accountId: ACCOUNT, accounts: [account(ACCOUNT), account(OTHER, true)],
      transactions: [], recurringExpenses: [], quickShortcuts: [],
    });
    expect(result.allowed).toBe(false);
    expect(result.reason).toContain('única billetera');
  });

  it('permite eliminar una billetera vacía cuando hay otras', () => {
    const result = canDeleteAccount({
      accountId: ACCOUNT, accounts: [account(ACCOUNT), account(OTHER)],
      transactions: [], recurringExpenses: [], quickShortcuts: [],
    });
    expect(result).toEqual({ allowed: true, usageCount: 0 });
  });
});

describe('canDeleteCategory', () => {
  it('bloquea por movimientos, gastos fijos o atajos', () => {
    const base = {
      categoryId: CATEGORY, transactions: [], recurringExpenses: [], quickShortcuts: [],
    };
    const byTransaction = canDeleteCategory({ ...base, transactions: [transaction('t1')] });
    expect(byTransaction.allowed).toBe(false);
    expect(byTransaction.usageCount).toBe(1);
    expect(byTransaction.reason).toContain('1 movimiento');
    expect(canDeleteCategory({ ...base, recurringExpenses: [recurring()] }).allowed).toBe(false);
    expect(canDeleteCategory({ ...base, quickShortcuts: [shortcut()] }).allowed).toBe(false);
  });

  it('permite eliminar una categoría sin referencias', () => {
    expect(canDeleteCategory({
      categoryId: CATEGORY, transactions: [], recurringExpenses: [], quickShortcuts: [],
    })).toEqual({ allowed: true, usageCount: 0 });
  });
});

describe('computeGoalDeletionSummary', () => {
  it('suma solo los aportes de la meta', () => {
    const other = goal('00000000-0000-4000-8000-0000000000g2');
    const contributions: Transaction[] = [
      { ...transaction('t1', ACCOUNT, null), type: 'savings_contribution', category_id: null, savings_goal_id: GOAL, amount: 10000 },
      { ...transaction('t2', ACCOUNT, null), type: 'savings_contribution', category_id: null, savings_goal_id: GOAL, amount: 25000 },
      { ...transaction('t3', ACCOUNT, null), type: 'savings_contribution', category_id: null, savings_goal_id: other.id, amount: 99999 },
    ];
    expect(computeGoalDeletionSummary(goal(), contributions)).toEqual({ accumulatedAmount: 35000, hasSavedFunds: true });
  });

  it('informa cero cuando no tiene aportes', () => {
    expect(computeGoalDeletionSummary(goal(), [])).toEqual({ accumulatedAmount: 0, hasSavedFunds: false });
  });
});
