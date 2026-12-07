/**
 * Guardas puras de integridad referencial antes de borrar entidades secundarias.
 * No dependen de React ni de Supabase: reciben el snapshot ya cargado.
 */
import type { Account, Pyg, QuickShortcut, RecurringExpense, SavingsGoal, Transaction } from './types.ts';

export interface DeleteGuardResult {
  allowed: boolean;
  reason?: string;
  usageCount: number;
}

function plural(count: number, singular: string, pluralForm: string): string {
  return count + ' ' + (count === 1 ? singular : pluralForm);
}

function joinNatural(parts: string[]): string {
  if (parts.length === 0) return '';
  if (parts.length === 1) return parts[0] ?? '';
  return parts.slice(0, -1).join(', ') + ' y ' + (parts[parts.length - 1] ?? '');
}

/**
 * Bloquea el borrado de una billetera si tiene movimientos, gastos fijos,
 * atajos o si es la última cuenta activa del usuario.
 */
export function canDeleteAccount(params: {
  accountId: string;
  accounts: Account[];
  transactions: Transaction[];
  recurringExpenses: RecurringExpense[];
  quickShortcuts: QuickShortcut[];
}): DeleteGuardResult {
  const { accountId, accounts, transactions, recurringExpenses, quickShortcuts } = params;

  const transactionCount = transactions.filter(
    (t) => t.account_id === accountId || t.destination_account_id === accountId,
  ).length;
  const recurringCount = recurringExpenses.filter((r) => r.account_id === accountId).length;
  const shortcutCount = quickShortcuts.filter((s) => s.account_id === accountId).length;
  const usageCount = transactionCount + recurringCount + shortcutCount;

  if (usageCount > 0) {
    const details: string[] = [];
    if (transactionCount > 0) details.push(plural(transactionCount, 'movimiento', 'movimientos'));
    if (recurringCount > 0) details.push(plural(recurringCount, 'gasto fijo', 'gastos fijos'));
    if (shortcutCount > 0) details.push(plural(shortcutCount, 'atajo rápido', 'atajos rápidos'));
    return {
      allowed: false,
      usageCount,
      reason: 'No se puede eliminar: tiene ' + joinNatural(details) + (usageCount === 1 ? ' asociado.' : ' asociados.'),
    };
  }

  const activeAccounts = accounts.filter((a) => !a.is_archived);
  if (activeAccounts.length <= 1 && activeAccounts.some((a) => a.id === accountId)) {
    return {
      allowed: false,
      usageCount: 0,
      reason: 'No se puede eliminar: es tu única billetera activa.',
    };
  }

  return { allowed: true, usageCount: 0 };
}

/**
 * Bloquea el borrado de una categoría si está referenciada por movimientos,
 * gastos fijos o atajos rápidos, indicando la cantidad exacta.
 */
export function canDeleteCategory(params: {
  categoryId: string;
  transactions: Transaction[];
  recurringExpenses: RecurringExpense[];
  quickShortcuts: QuickShortcut[];
}): DeleteGuardResult {
  const { categoryId, transactions, recurringExpenses, quickShortcuts } = params;

  const transactionCount = transactions.filter((t) => t.category_id === categoryId).length;
  const recurringCount = recurringExpenses.filter((r) => r.category_id === categoryId).length;
  const shortcutCount = quickShortcuts.filter((s) => s.category_id === categoryId).length;
  const usageCount = transactionCount + recurringCount + shortcutCount;

  if (usageCount > 0) {
    const details: string[] = [];
    if (transactionCount > 0) details.push(plural(transactionCount, 'movimiento', 'movimientos'));
    if (recurringCount > 0) details.push(plural(recurringCount, 'gasto fijo', 'gastos fijos'));
    if (shortcutCount > 0) details.push(plural(shortcutCount, 'atajo rápido', 'atajos rápidos'));
    return {
      allowed: false,
      usageCount,
      reason: 'No se puede eliminar: tiene ' + joinNatural(details) + (usageCount === 1 ? ' asociado.' : ' asociados.'),
    };
  }

  return { allowed: true, usageCount: 0 };
}

/**
 * Resume cuánto dinero acumuló una meta. Al archivarla, ese saldo permanece
 * en la billetera de ahorro y los aportes históricos no se borran.
 */
export function computeGoalDeletionSummary(goal: SavingsGoal, transactions: Transaction[] = []): {
  accumulatedAmount: Pyg;
  hasSavedFunds: boolean;
} {
  const accumulatedAmount = transactions.reduce((total, tx) => {
    if (tx.type === 'savings_contribution' && tx.savings_goal_id === goal.id) return total + tx.amount;
    return total;
  }, 0);
  return { accumulatedAmount, hasSavedFunds: accumulatedAmount > 0 };
}
