/** Adaptador de persistencia sobre Supabase (PostgreSQL + RLS). Valida respuestas con Zod. */
import { supabase } from '../supabaseClient.ts';
import {
  AccountSchema, CategorySchema, ProfileSchema, ReceivableSchema, RecurringExpenseSchema,
  QuickShortcutSchema, SavingsGoalSchema, TransactionSchema, type Backup,
} from '../../domain/schemas.ts';
import { sweepCarryoverToGoal as computeSweep, daysInMonth, normalizeMonth } from '../../domain/ledger.ts';
import type {
  Account, Category, FinanceSnapshot, IsoDate, MonthKey, Profile, QuickShortcut, RecurringExpense, SavingsGoal, Transaction, TransactionDraft, Uuid,
} from '../../domain/types.ts';

// ---------- contrato (puerto) ----------

export interface SharedExpenseInput {
  account_id: Uuid;
  category_id: Uuid;
  occurred_on: IsoDate;
  own_share: number;
  lent_share: number;
  debtor_name: string;
  description: string;
  note?: string | null;
  tags?: string[];
}

export interface SweepInput {
  month: MonthKey;
  accountId: Uuid;
  destinationAccountId: Uuid;
  savingsGoalId: Uuid;
  occurredOn?: IsoDate;
}

export interface FinanceRepository {
  fetchSnapshot(userId: Uuid): Promise<FinanceSnapshot>;
  createTransaction(userId: Uuid, draft: TransactionDraft): Promise<Transaction>;
  updateTransaction(userId: Uuid, id: Uuid, patch: Partial<TransactionDraft>): Promise<Transaction>;
  deleteTransaction(userId: Uuid, id: Uuid): Promise<void>;
  createSharedExpense(userId: Uuid, input: SharedExpenseInput): Promise<Uuid>;
  settleReceivable(userId: Uuid, receivableId: Uuid, settledAccountId: Uuid, settledOn: IsoDate): Promise<void>;
  createTransfer(userId: Uuid, input: { account_id: Uuid; destination_account_id: Uuid; amount: number; occurred_on: IsoDate; note?: string | null }): Promise<Transaction>;
  createSavingsContribution(userId: Uuid, input: { account_id: Uuid; destination_account_id: Uuid; savings_goal_id: Uuid; amount: number; occurred_on: IsoDate; note?: string | null }): Promise<Transaction>;
  sweepCarryoverToGoal(userId: Uuid, input: SweepInput): Promise<Transaction | null>;
  markRecurringPaid(userId: Uuid, rec: RecurringExpense, occurredOn: IsoDate): Promise<Transaction>;
  updateProfile(userId: Uuid, patch: Partial<Profile>): Promise<Profile>;
  // CRUD auxiliar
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

// ---------- helpers ----------

function check(error: { message: string } | null, ctx: string): void {
  if (error) throw new Error(`${ctx}: ${error.message}`);
}

// ---------- implementación ----------

export const financeRepository: FinanceRepository = {
  async fetchSnapshot(userId) {
    const [profile, accounts, categories, goals, recurring, shortcuts, receivables, transactions] = await Promise.all([
      supabase.from('profiles').select('*').eq('id', userId).single(),
      supabase.from('accounts').select('*').eq('user_id', userId).order('sort_order'),
      supabase.from('categories').select('*').eq('user_id', userId).order('sort_order'),
      supabase.from('savings_goals').select('*').eq('user_id', userId).order('created_at'),
      supabase.from('recurring_expenses').select('*').eq('user_id', userId),
      supabase.from('quick_shortcuts').select('*').eq('user_id', userId).order('sort_order'),
      supabase.from('receivables').select('*').eq('user_id', userId).order('occurred_on', { ascending: false }),
      supabase.from('transactions').select('*').eq('user_id', userId).order('occurred_on', { ascending: false }),
    ]);
    check(profile.error, 'perfil');
    check(accounts.error, 'billeteras');
    check(categories.error, 'categorías');
    check(goals.error, 'metas');
    check(recurring.error, 'gastos fijos');
    check(shortcuts.error, 'atajos');
    check(receivables.error, 'por cobrar');
    check(transactions.error, 'movimientos');
    return {
      profile: ProfileSchema.parse(profile.data),
      accounts: AccountSchema.array().parse(accounts.data ?? []),
      categories: CategorySchema.array().parse(categories.data ?? []),
      savings_goals: SavingsGoalSchema.array().parse(goals.data ?? []),
      recurring_expenses: RecurringExpenseSchema.array().parse(recurring.data ?? []),
      quick_shortcuts: QuickShortcutSchema.array().parse(shortcuts.data ?? []),
      receivables: ReceivableSchema.array().parse(receivables.data ?? []),
      transactions: TransactionSchema.array().parse(transactions.data ?? []),
    };
  },

  async createTransaction(userId, draft) {
    const { data, error } = await supabase.from('transactions').insert({ ...draft, user_id: userId }).select('*').single();
    check(error, 'crear movimiento');
    return TransactionSchema.parse(data);
  },

  async updateTransaction(userId, id, patch) {
    const { data, error } = await supabase.from('transactions').update(patch).eq('id', id).eq('user_id', userId).select('*').single();
    check(error, 'editar movimiento');
    return TransactionSchema.parse(data);
  },

  async deleteTransaction(userId, id) {
    const { error } = await supabase.from('transactions').delete().eq('id', id).eq('user_id', userId);
    check(error, 'borrar movimiento');
  },

  async createSharedExpense(userId, input) {
    const { data, error } = await supabase.rpc('create_shared_expense', {
      p_account_id: input.account_id,
      p_category_id: input.category_id,
      p_occurred_on: input.occurred_on,
      p_own_share: Math.trunc(input.own_share),
      p_lent_share: Math.trunc(input.lent_share),
      p_debtor_name: input.debtor_name,
      p_description: input.description,
      p_note: input.note ?? null,
      p_tags: input.tags ?? [],
    });
    check(error, 'gasto compartido');
    void userId; // RLS usa auth.uid(); se valida en la función SQL
    return data as Uuid;
  },

  async settleReceivable(userId, receivableId, settledAccountId, settledOn) {
    const { error } = await supabase.rpc('settle_receivable', {
      p_receivable_id: receivableId,
      p_settled_account_id: settledAccountId,
      p_settled_on: settledOn,
    });
    check(error, 'cobrar reembolso');
    void userId;
  },

  async createTransfer(userId, input) {
    return this.createTransaction(userId, {
      type: 'transfer', amount: Math.trunc(input.amount), occurred_on: input.occurred_on,
      account_id: input.account_id, destination_account_id: input.destination_account_id,
      category_id: null, savings_goal_id: null, recurring_expense_id: null, receivable_id: null,
      note: input.note ?? null, tags: [], is_monthly_salary: false,
    });
  },

  async createSavingsContribution(userId, input) {
    return this.createTransaction(userId, {
      type: 'savings_contribution', amount: Math.trunc(input.amount), occurred_on: input.occurred_on,
      account_id: input.account_id, destination_account_id: input.destination_account_id, savings_goal_id: input.savings_goal_id,
      category_id: null, recurring_expense_id: null, receivable_id: null, note: input.note ?? null, tags: [], is_monthly_salary: false,
    });
  },

  async sweepCarryoverToGoal(userId, input) {
    const month = normalizeMonth(input.month);
    const [profileRes, txRes] = await Promise.all([
      supabase.from('profiles').select('*').eq('id', userId).single(),
      supabase.from('transactions').select('*').eq('user_id', userId),
    ]);
    check(profileRes.error, 'perfil');
    check(txRes.error, 'movimientos');
    const profile = ProfileSchema.parse(profileRes.data);
    const transactions = TransactionSchema.array().parse(txRes.data ?? []);
    const sweep = computeSweep({
      month, profile, transactions, accountId: input.accountId,
      destinationAccountId: input.destinationAccountId, savingsGoalId: input.savingsGoalId,
      occurredOn: input.occurredOn ?? new Date().toISOString().slice(0, 10),
    });
    if (!sweep.transaction) return null;
    return this.createTransaction(userId, sweep.transaction);
  },

  async markRecurringPaid(userId, rec, occurredOn) {
    return this.createTransaction(userId, {
      type: 'expense', amount: rec.amount, occurred_on: occurredOn, account_id: rec.account_id, category_id: rec.category_id,
      recurring_expense_id: rec.id, destination_account_id: null, savings_goal_id: null, receivable_id: null,
      note: rec.title, tags: [], is_monthly_salary: false,
    });
  },

  async updateProfile(userId, patch) {
    const { data, error } = await supabase.from('profiles').update(patch).eq('id', userId).select('*').single();
    check(error, 'actualizar perfil');
    return ProfileSchema.parse(data);
  },

  async saveAccount(userId, account, id) {
    const payload = { ...account, user_id: userId };
    const q = id
      ? supabase.from('accounts').update(payload).eq('id', id).eq('user_id', userId).select('*').single()
      : supabase.from('accounts').insert(payload).select('*').single();
    const { data, error } = await q;
    check(error, 'guardar billetera');
    return AccountSchema.parse(data);
  },

  async deleteAccount(userId, id) {
    const { error } = await supabase.from('accounts').update({ is_archived: true }).eq('id', id).eq('user_id', userId);
    check(error, 'archivar billetera');
  },

  async saveCategory(userId, category, id) {
    const payload = { ...category, user_id: userId };
    const q = id
      ? supabase.from('categories').update(payload).eq('id', id).eq('user_id', userId).select('*').single()
      : supabase.from('categories').insert(payload).select('*').single();
    const { data, error } = await q;
    check(error, 'guardar categoría');
    return CategorySchema.parse(data);
  },

  async deleteCategory(userId, id) {
    const { error } = await supabase.from('categories').update({ is_archived: true }).eq('id', id).eq('user_id', userId);
    check(error, 'archivar categoría');
  },

  async saveSavingsGoal(userId, goal, id) {
    const payload = { ...goal, user_id: userId };
    const q = id
      ? supabase.from('savings_goals').update(payload).eq('id', id).eq('user_id', userId).select('*').single()
      : supabase.from('savings_goals').insert(payload).select('*').single();
    const { data, error } = await q;
    check(error, 'guardar meta');
    return SavingsGoalSchema.parse(data);
  },

  async deleteSavingsGoal(userId, id) {
    const { error } = await supabase.from('savings_goals').update({ status: 'archived' }).eq('id', id).eq('user_id', userId);
    check(error, 'archivar meta');
  },

  async saveRecurringExpense(userId, rec, id) {
    const payload = { ...rec, user_id: userId };
    const q = id
      ? supabase.from('recurring_expenses').update(payload).eq('id', id).eq('user_id', userId).select('*').single()
      : supabase.from('recurring_expenses').insert(payload).select('*').single();
    const { data, error } = await q;
    check(error, 'guardar gasto fijo');
    return RecurringExpenseSchema.parse(data);
  },

  async deleteRecurringExpense(userId, id) {
    const { error } = await supabase.from('recurring_expenses').update({ is_active: false }).eq('id', id).eq('user_id', userId);
    check(error, 'desactivar gasto fijo');
  },

  async saveQuickShortcut(userId, sc, id) {
    const payload = { ...sc, user_id: userId };
    const q = id
      ? supabase.from('quick_shortcuts').update(payload).eq('id', id).eq('user_id', userId).select('*').single()
      : supabase.from('quick_shortcuts').insert(payload).select('*').single();
    const { data, error } = await q;
    check(error, 'guardar atajo');
    return QuickShortcutSchema.parse(data);
  },

  async deleteQuickShortcut(userId, id) {
    const { error } = await supabase.from('quick_shortcuts').delete().eq('id', id).eq('user_id', userId);
    check(error, 'borrar atajo');
  },

  async restoreBackup(userId, backup) {
    // Reinserta datos validados; orden por dependencias. (Importación administrativa local.)
    const tables: [string, unknown[]][] = [
      ['accounts', backup.accounts], ['categories', backup.categories], ['savings_goals', backup.savings_goals],
      ['recurring_expenses', backup.recurring_expenses], ['quick_shortcuts', backup.quick_shortcuts],
      ['receivables', backup.receivables], ['transactions', backup.transactions],
    ];
    // limpia hijos->padres (respeta ON DELETE RESTRICT) y rehace padres->hijos
    const deleteOrder = ['transactions', 'receivables', 'quick_shortcuts', 'recurring_expenses', 'savings_goals', 'categories', 'accounts'];
    for (const table of deleteOrder) { const { error } = await supabase.from(table).delete().eq('user_id', userId); check(error, `limpiar ${table}`); }
    for (const [table, rows] of tables) {
      if (rows.length === 0) continue;
      const payload = (rows as Record<string, unknown>[]).map((r) => ({ ...r, user_id: userId }));
      const { error } = await supabase.from(table).insert(payload);
      check(error, `restaurar ${table}`);
    }
    const { error } = await supabase.from('profiles').update({
      display_name: backup.profile.display_name,
      default_monthly_income: backup.profile.default_monthly_income,
      default_monthly_savings: backup.profile.default_monthly_savings,
      ant_expense_threshold: backup.profile.ant_expense_threshold,
      tracking_start_month: backup.profile.tracking_start_month,
    }).eq('id', userId);
    check(error, 'restaurar perfil');
  },
};

// ---------- ocupación de día de vencimiento (gastos fijos) ----------

export function clampDueDay(month: MonthKey, dueDay: number): IsoDate {
  const m = normalizeMonth(month);
  const dm = daysInMonth(m);
  const day = Math.min(Math.max(1, Math.trunc(dueDay)), dm);
  return `${m}-${String(day).padStart(2, '0')}`;
}

