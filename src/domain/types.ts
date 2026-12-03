/**
 * Tipos canónicos del dominio (puras, sin dependencias de React/Supabase).
 * Moneda: Guaraníes paraguayos enteros (PYG, sin centavos). Ver GLOSSARY.md.
 */

export type Uuid = string;
/** Importe entero en Guaraníes. Los movimientos son siempre > 0; los saldos pueden ser negativos. */
export type Pyg = number;
/** Fecha ISO 'YYYY-MM-DD'. */
export type IsoDate = string;
/** Mes 'YYYY-MM'. */
export type MonthKey = string;
/** Marca temporal ISO 8601. */
export type IsoDateTime = string;

export type AccountKind = 'bank_qr' | 'cash' | 'savings';
export type CategoryKind = 'expense' | 'income';
export type SavingsGoalStatus = 'active' | 'completed' | 'archived';
export type ReceivableStatus = 'pending' | 'settled' | 'cancelled';

export type TransactionType =
  | 'income'
  | 'expense'
  | 'transfer'
  | 'savings_contribution'
  | 'receivable_outflow'
  | 'receivable_repayment';

export interface Profile {
  id: Uuid;
  display_name: string;
  default_monthly_income: Pyg;
  default_monthly_savings: Pyg;
  ant_expense_threshold: Pyg;
  tracking_start_month: IsoDate;
  created_at: IsoDateTime;
  updated_at: IsoDateTime;
}

export interface Account {
  id: Uuid;
  user_id: Uuid;
  name: string;
  kind: AccountKind;
  initial_balance: Pyg;
  icon: string;
  color: string;
  sort_order: number;
  is_archived: boolean;
  created_at: IsoDateTime;
  updated_at: IsoDateTime;
}

export interface Category {
  id: Uuid;
  user_id: Uuid;
  name: string;
  kind: CategoryKind;
  icon: string;
  color: string;
  sort_order: number;
  is_archived: boolean;
  created_at: IsoDateTime;
}

export interface SavingsGoal {
  id: Uuid;
  user_id: Uuid;
  title: string;
  target_amount: Pyg;
  target_date: IsoDate | null;
  status: SavingsGoalStatus;
  created_at: IsoDateTime;
  updated_at: IsoDateTime;
}

export interface RecurringExpense {
  id: Uuid;
  user_id: Uuid;
  account_id: Uuid;
  category_id: Uuid;
  title: string;
  amount: Pyg;
  /** Día del mes 1..31. */
  due_day: number;
  is_active: boolean;
  created_at: IsoDateTime;
  updated_at: IsoDateTime;
}

export interface QuickShortcut {
  id: Uuid;
  user_id: Uuid;
  title: string;
  amount: Pyg | null;
  account_id: Uuid;
  category_id: Uuid;
  note: string | null;
  tags: string[];
  sort_order: number;
  created_at: IsoDateTime;
}

export interface Receivable {
  id: Uuid;
  user_id: Uuid;
  debtor_name: string;
  description: string;
  amount: Pyg;
  occurred_on: IsoDate;
  status: ReceivableStatus;
  settled_on: IsoDate | null;
  settled_account_id: Uuid | null;
  created_at: IsoDateTime;
  updated_at: IsoDateTime;
}

export interface Transaction {
  id: Uuid;
  user_id: Uuid;
  type: TransactionType;
  amount: Pyg;
  occurred_on: IsoDate;
  account_id: Uuid;
  destination_account_id: Uuid | null;
  category_id: Uuid | null;
  savings_goal_id: Uuid | null;
  recurring_expense_id: Uuid | null;
  receivable_id: Uuid | null;
  note: string | null;
  tags: string[];
  is_monthly_salary: boolean;
  created_at: IsoDateTime;
  updated_at: IsoDateTime;
}

/** Movimiento sin campos generados por el sistema. */
export type TransactionDraft = Omit<Transaction, 'id' | 'user_id' | 'created_at' | 'updated_at'>;

/** Conjunto completo de datos de un usuario (para respaldo / adaptador). */
export interface FinanceSnapshot {
  profile: Profile;
  accounts: Account[];
  categories: Category[];
  savings_goals: SavingsGoal[];
  recurring_expenses: RecurringExpense[];
  quick_shortcuts: QuickShortcut[];
  receivables: Receivable[];
  transactions: Transaction[];
}
