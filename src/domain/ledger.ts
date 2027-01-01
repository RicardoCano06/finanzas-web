/** Contabilidad pura del libro mayor. Sin efectos secundarios. */
import type {
  Account, AccountKind, IsoDate, MonthKey, Profile, Pyg, Receivable, RecurringExpense, SavingsGoal, Transaction, TransactionDraft,
} from './types.ts';
import { localDateIso } from './dates.ts';

// ---------- helpers de mes ----------

export function monthKey(iso: string): MonthKey { return iso.slice(0, 7); }
export function normalizeMonth(month: string): MonthKey { return month.slice(0, 7); }
export function firstDayOfMonth(month: string): IsoDate { return `${normalizeMonth(month)}-01`; }

export function daysInMonth(month: string): number {
  const parts = normalizeMonth(month).split('-');
  const y = Number(parts[0]);
  const m = Number(parts[1]);
  return new Date(Date.UTC(y, m, 0)).getUTCDate(); // m es 1-based; día 0 = último del mes
}

export function dayOfMonth(iso: string): number { return Number(iso.slice(8, 10)); }

export function isInMonth(iso: string, month: string): boolean { return monthKey(iso) === normalizeMonth(month); }

export function addMonths(month: string, delta: number): MonthKey {
  const parts = normalizeMonth(month).split('-');
  const y = Number(parts[0]);
  const m = Number(parts[1]);
  const total = y * 12 + (m - 1) + delta;
  const ny = Math.floor(total / 12);
  const nm = ((total % 12) + 12) % 12 + 1;
  return `${ny}-${String(nm).padStart(2, '0')}`;
}

// ---------- saldos por billetera ----------

export interface AccountBalance {
  accountId: string;
  name: string;
  kind: AccountKind;
  initialBalance: Pyg;
  inflows: Pyg;
  outflows: Pyg;
  balance: Pyg;
}

/** Deriva el saldo de cada billetera desde initial_balance + libro mayor. */
export function computeAccountBalances(accounts: Account[], transactions: Transaction[]): AccountBalance[] {
  const byId = new Map<string, AccountBalance>();
  for (const a of accounts) {
    byId.set(a.id, {
      accountId: a.id, name: a.name, kind: a.kind,
      initialBalance: a.initial_balance, inflows: 0, outflows: 0, balance: a.initial_balance,
    });
  }
  const credit = (id: string | null, amount: number): void => {
    if (!id) return;
    const b = byId.get(id);
    if (!b) return;
    b.inflows += amount;
    b.balance += amount;
  };
  const debit = (id: string | null, amount: number): void => {
    if (!id) return;
    const b = byId.get(id);
    if (!b) return;
    b.outflows += amount;
    b.balance -= amount;
  };
  for (const tx of transactions) {
    switch (tx.type) {
      case 'income': credit(tx.account_id, tx.amount); break;
      case 'expense': debit(tx.account_id, tx.amount); break;
      case 'transfer': debit(tx.account_id, tx.amount); credit(tx.destination_account_id, tx.amount); break;
      case 'savings_contribution': debit(tx.account_id, tx.amount); credit(tx.destination_account_id, tx.amount); break;
      case 'receivable_outflow': debit(tx.account_id, tx.amount); break;
      case 'receivable_repayment': credit(tx.account_id, tx.amount); break;
    }
  }
  return accounts.map((a) => byId.get(a.id) ?? {
    accountId: a.id, name: a.name, kind: a.kind, initialBalance: a.initial_balance, inflows: 0, outflows: 0, balance: a.initial_balance,
  });
}

// ---------- métricas mensuales ----------

export type PacingStatus = 'on_track' | 'caution' | 'over';

const MONTH_INCOME_TYPES = new Set<string>(['income']);
const MONTH_EXPENSE_TYPES = new Set<string>(['expense']);
const MONTH_SAVINGS_TYPES = new Set<string>(['savings_contribution']);

export interface MonthlyMetrics {
  month: MonthKey;
  monthIncome: Pyg;
  monthExpenses: Pyg;
  monthSavings: Pyg;
  carryoverPreviousMonths: Pyg;
  /** Suma de saldos iniciales de billeteras gastables (no ahorro, no archivadas). */
  initialBalancePool: Pyg;
  availableBudget: Pyg;
  pendingRecurringTotal: Pyg;
  availableAfterPendingRecurring: Pyg;
  remainingDays: number;
  dailyAllowance: Pyg;
  pacingStatus: PacingStatus;
  antExpensesTotal: Pyg;
  antExpensesCount: number;
  pendingReceivablesTotal: Pyg;
}

export interface MonthlyMetricsInput {
  month: string;
  profile: Profile;
  transactions: Transaction[];
  recurringExpenses: RecurringExpense[];
  receivables: Receivable[];
  /** Billeteras del usuario: sus saldos iniciales alimentan el presupuesto disponible. */
  accounts?: Account[];
  /** fecha ISO 'YYYY-MM-DD' de referencia (por defecto hoy); inyectable en tests. */
  today?: string;
}

export function computeCarryoverPreviousMonths(transactions: Transaction[], profile: Profile, month: string): Pyg {
  const currentMonth = normalizeMonth(month);
  const startMonth = monthKey(profile.tracking_start_month);
  let carry = 0;
  for (const tx of transactions) {
    const m = monthKey(tx.occurred_on);
    // Precisión de MES: el seguimiento empieza en un mes, no en un día.
    // Filtrar por día exacto descartaba silenciosamente el sueldo del día 1
    // cuando el inicio de seguimiento era a mitad de mes (p. ej. inicio 2026-12-02
    // y sueldo fechado 2026-12-01 por el botón "Registrar sueldo").
    if (m >= currentMonth || m < startMonth) continue;
    if (MONTH_INCOME_TYPES.has(tx.type)) carry += tx.amount;
    else if (MONTH_EXPENSE_TYPES.has(tx.type)) carry -= tx.amount;
    else if (MONTH_SAVINGS_TYPES.has(tx.type)) carry -= tx.amount;
  }
  return carry;
}

export function computeMonthlyMetrics(input: MonthlyMetricsInput): MonthlyMetrics {
  const { profile, transactions, recurringExpenses, receivables } = input;
  const month = normalizeMonth(input.month);
  const today = input.today ?? localDateIso();
  const todayMonth = monthKey(today);

  let monthIncome = 0;
  let monthExpenses = 0;
  let monthSavings = 0;
  const paidRecurring = new Set<string>();
  for (const tx of transactions) {
    if (!isInMonth(tx.occurred_on, month)) continue;
    if (MONTH_INCOME_TYPES.has(tx.type)) monthIncome += tx.amount;
    else if (MONTH_EXPENSE_TYPES.has(tx.type)) monthExpenses += tx.amount;
    else if (MONTH_SAVINGS_TYPES.has(tx.type)) monthSavings += tx.amount;
    if (tx.recurring_expense_id) paidRecurring.add(tx.recurring_expense_id);
  }

  const carryoverPreviousMonths = computeCarryoverPreviousMonths(transactions, profile, month);

  // El dinero que ya tenés al empezar a usar la app también es disponible:
  // suma de saldos iniciales de billeteras gastables (la Alcancía es apartado, no gasto).
  let initialBalancePool = 0;
  for (const a of input.accounts ?? []) {
    if (a.is_archived || a.kind === 'savings') continue;
    initialBalancePool += a.initial_balance;
  }

  const availableBudget = monthIncome + carryoverPreviousMonths + initialBalancePool - monthExpenses - monthSavings;

  let pendingRecurringTotal = 0;
  for (const rec of recurringExpenses) {
    if (!rec.is_active) continue;
    if (paidRecurring.has(rec.id)) continue;
    pendingRecurringTotal += rec.amount;
  }

  const availableAfterPendingRecurring = availableBudget - pendingRecurringTotal;

  const dm = daysInMonth(month);
  const day = month === todayMonth ? dayOfMonth(today) : month < todayMonth ? dm : 0;
  const elapsedDays = Math.min(Math.max(day, 0), dm);
  const remainingDays = month === todayMonth ? Math.max(1, dm - day + 1) : month < todayMonth ? 1 : dm;
  const dailyAllowance = Math.max(0, Math.floor(availableAfterPendingRecurring / remainingDays));

  // ritmo de gasto: gasto del mes vs presupuesto TOTAL (antes de gastos) y tiempo transcurrido
  const totalBudget = monthIncome + carryoverPreviousMonths + initialBalancePool - monthSavings;
  const spentRatio = totalBudget > 0 ? monthExpenses / totalBudget : monthExpenses > 0 ? Infinity : 0;
  const elapsedRatio = dm > 0 ? elapsedDays / dm : 0;
  let pacingStatus: PacingStatus;
  if (availableBudget < 0) pacingStatus = 'over'; // gasto > presupuesto total
  else if (totalBudget > 0 && spentRatio > elapsedRatio) pacingStatus = 'caution';
  else pacingStatus = 'on_track';

  // gastos hormiga
  const threshold = profile.ant_expense_threshold;
  let antExpensesTotal = 0;
  let antExpensesCount = 0;
  for (const tx of transactions) {
    if (tx.type !== 'expense') continue;
    if (!isInMonth(tx.occurred_on, month)) continue;
    if (tx.amount < threshold) { antExpensesTotal += tx.amount; antExpensesCount++; }
  }

  let pendingReceivablesTotal = 0;
  for (const r of receivables) {
    if (r.status === 'pending') pendingReceivablesTotal += r.amount;
  }

  return {
    month, monthIncome, monthExpenses, monthSavings, carryoverPreviousMonths, initialBalancePool, availableBudget,
    pendingRecurringTotal, availableAfterPendingRecurring, remainingDays, dailyAllowance, pacingStatus,
    antExpensesTotal, antExpensesCount, pendingReceivablesTotal,
  };
}

// ---------- progreso de metas ----------

export function computeGoalSaved(savingsGoalId: string, transactions: Transaction[]): Pyg {
  let saved = 0;
  for (const tx of transactions) {
    if (tx.type === 'savings_contribution' && tx.savings_goal_id === savingsGoalId) saved += tx.amount;
  }
  return saved;
}

export interface GoalProgress { saved: Pyg; target: Pyg; ratio: number; remaining: Pyg; }
export function computeGoalProgress(goal: SavingsGoal, transactions: Transaction[]): GoalProgress {
  const saved = computeGoalSaved(goal.id, transactions);
  const target = goal.target_amount;
  const ratio = target > 0 ? Math.min(1, Math.max(0, saved / target)) : 0;
  return { saved, target, ratio, remaining: Math.max(0, target - saved) };
}

// ---------- barrido de sobrante a meta ----------

export interface CarryoverSweepInput {
  month: string;
  profile: Profile;
  transactions: Transaction[];
  accountId: string;
  destinationAccountId: string;
  savingsGoalId: string;
  occurredOn?: IsoDate;
  note?: string;
}

export interface CarryoverSweep { amount: Pyg; transaction: TransactionDraft | null; }

/**
 * Barrido de sobrante acumulado ("Mandar sobrante acumulado a meta").
 * Solo si carryoverPreviousMonths > 0; crea un savings_contribution por ese importe.
 */
export function sweepCarryoverToGoal(input: CarryoverSweepInput): CarryoverSweep {
  const carry = computeCarryoverPreviousMonths(input.transactions, input.profile, input.month);
  if (carry <= 0) return { amount: 0, transaction: null };
  const occurredOn = input.occurredOn ?? localDateIso();
  return {
    amount: carry,
    transaction: {
      type: 'savings_contribution',
      amount: carry,
      occurred_on: occurredOn,
      account_id: input.accountId,
      destination_account_id: input.destinationAccountId,
      category_id: null,
      savings_goal_id: input.savingsGoalId,
      recurring_expense_id: null,
      receivable_id: null,
      note: input.note ?? 'Barrido de sobrante acumulado',
      tags: [],
      is_monthly_salary: false,
    },
  };
}
