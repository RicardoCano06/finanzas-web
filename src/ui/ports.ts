/** Puertos de UI (ui/ no importa data/; recibe adaptadores por inyección). */
import type {
  Account, Category, FinanceSnapshot, IsoDate, MonthKey, Profile, QuickShortcut, RecurringExpense, SavingsGoal, Transaction, TransactionDraft, Uuid,
} from '../domain/types.ts';
import type { Backup } from '../domain/schemas.ts';

export interface SharedExpenseInput {
  account_id: Uuid; category_id: Uuid; occurred_on: IsoDate; own_share: number; lent_share: number;
  debtor_name: string; description: string; note?: string | null; tags?: string[];
}

export interface FinanceRepositoryPort {
  fetchSnapshot(userId: Uuid): Promise<FinanceSnapshot>;
  createTransaction(userId: Uuid, draft: TransactionDraft): Promise<Transaction>;
  updateTransaction(userId: Uuid, id: Uuid, patch: Partial<TransactionDraft>): Promise<Transaction>;
  deleteTransaction(userId: Uuid, id: Uuid): Promise<void>;
  createSharedExpense(userId: Uuid, input: SharedExpenseInput): Promise<Uuid>;
  settleReceivable(userId: Uuid, receivableId: Uuid, settledAccountId: Uuid, settledOn: IsoDate): Promise<void>;
  createTransfer(userId: Uuid, input: { account_id: Uuid; destination_account_id: Uuid; amount: number; occurred_on: IsoDate; note?: string | null }): Promise<Transaction>;
  createSavingsContribution(userId: Uuid, input: { account_id: Uuid; destination_account_id: Uuid; savings_goal_id: Uuid; amount: number; occurred_on: IsoDate; note?: string | null }): Promise<Transaction>;
  sweepCarryoverToGoal(userId: Uuid, input: { month: MonthKey; accountId: Uuid; destinationAccountId: Uuid; savingsGoalId: Uuid; occurredOn?: IsoDate }): Promise<Transaction | null>;
  markRecurringPaid(userId: Uuid, rec: RecurringExpense, occurredOn: IsoDate): Promise<Transaction>;
  updateProfile(userId: Uuid, patch: Partial<Profile>): Promise<Profile>;
  saveAccount(userId: Uuid, account: Partial<Account> & { name: string; kind: Account['kind'] }, id?: Uuid): Promise<Account>;
  deleteAccount(userId: Uuid, id: Uuid): Promise<void>;
  saveCategory(userId: Uuid, category: Partial<Category> & { name: string; kind: Category['kind'] }, id?: Uuid): Promise<Category>;
  deleteCategory(userId: Uuid, id: Uuid): Promise<void>;
  saveSavingsGoal(userId: Uuid, goal: Partial<SavingsGoal> & { title: string; target_amount: number }, id?: Uuid): Promise<SavingsGoal>;
  deleteSavingsGoal(userId: Uuid, id: Uuid): Promise<void>;
  saveRecurringExpense(userId: Uuid, rec: Partial<RecurringExpense> & { title: string; amount: number; due_day: number; account_id: Uuid; category_id: Uuid }, id?: Uuid): Promise<RecurringExpense>;
  deleteRecurringExpense(userId: Uuid, id: Uuid): Promise<void>;
  saveQuickShortcut(userId: Uuid, sc: Partial<QuickShortcut> & { title: string; account_id: Uuid; category_id: Uuid }, id?: Uuid): Promise<QuickShortcut>;
  deleteQuickShortcut(userId: Uuid, id: Uuid): Promise<void>;
  restoreBackup(userId: Uuid, backup: Backup): Promise<void>;
}

export interface AuthAdapter {
  signInWithPassword(email: string, password: string): Promise<{ ok: boolean; error: string | null }>;
  signOut(): Promise<void>;
  getSession(): Promise<{ userId: Uuid | null }>;
  onAuthStateChange(cb: (userId: Uuid | null) => void): () => void;
}

export interface PinAdapter {
  isPinSet(): boolean;
  verifyPin(pin: string): Promise<boolean>;
  setPin(pin: string): Promise<void>;
  clearPin(): void;
}
