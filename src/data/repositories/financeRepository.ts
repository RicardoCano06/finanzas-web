/** Adaptador de persistencia sobre Supabase (PostgreSQL + RLS). Valida respuestas con Zod. */
import { supabase } from '../supabaseClient.ts';
import {
  AccountInputSchema, AccountSchema, CategoryInputSchema, CategorySchema,
  NewTransactionSchema, ProfileSchema, ProfileUpdateInputSchema, QuickShortcutInputSchema, QuickShortcutSchema, ReceivableSchema, ReceivableUpdateInputSchema,
  RecurringExpenseInputSchema, RecurringExpenseSchema, SavingsGoalInputSchema, SavingsGoalSchema,
  SharedExpenseInputSchema, TransactionPatchSchema, TransactionSchema,
  type AccountInput, type Backup, type CategoryInput,
  type QuickShortcutInput, type ReceivableUpdateInput, type RecurringExpenseInput, type SavingsGoalInput,
} from '../../domain/schemas.ts';
import { sweepCarryoverToGoal as computeSweep, daysInMonth, normalizeMonth } from '../../domain/ledger.ts';
import { isRateLimitError, mapDatabaseSecurityError } from '../../domain/rateLimitErrors.ts';
import {
  assertClientMutationAllowed,
  registerServerCooldown,
  runSingleFlight,
  type MutationBucket,
} from '../requestGuard.ts';
import type {
  Account, Category, FinanceSnapshot, IsoDate, MonthKey, Profile, QuickShortcut, Receivable, RecurringExpense, SavingsGoal, Transaction, TransactionDraft, Uuid,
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
  // CRUD auxiliar (entradas validadas con Zod antes de tocar Supabase)
  createAccount(userId: Uuid, input: AccountInput): Promise<Account>;
  updateAccount(userId: Uuid, id: Uuid, input: AccountInput): Promise<Account>;
  deleteAccount(userId: Uuid, id: Uuid): Promise<void>;
  createCategory(userId: Uuid, input: CategoryInput): Promise<Category>;
  updateCategory(userId: Uuid, id: Uuid, input: CategoryInput): Promise<Category>;
  deleteCategory(userId: Uuid, id: Uuid): Promise<void>;
  createGoal(userId: Uuid, input: SavingsGoalInput): Promise<SavingsGoal>;
  updateGoal(userId: Uuid, id: Uuid, input: SavingsGoalInput): Promise<SavingsGoal>;
  deleteGoal(userId: Uuid, id: Uuid): Promise<void>;
  setPrimaryGoal(userId: Uuid, id: Uuid): Promise<void>;
  createRecurringExpense(userId: Uuid, input: RecurringExpenseInput): Promise<RecurringExpense>;
  updateRecurringExpense(userId: Uuid, id: Uuid, input: RecurringExpenseInput): Promise<RecurringExpense>;
  deleteRecurringExpense(userId: Uuid, id: Uuid): Promise<void>;
  updateReceivable(userId: Uuid, id: Uuid, input: ReceivableUpdateInput): Promise<Receivable>;
  deleteReceivable(userId: Uuid, id: Uuid): Promise<void>;
  createShortcut(userId: Uuid, input: QuickShortcutInput): Promise<QuickShortcut>;
  updateShortcut(userId: Uuid, id: Uuid, input: QuickShortcutInput): Promise<QuickShortcut>;
  deleteShortcut(userId: Uuid, id: Uuid): Promise<void>;
  restoreBackup(userId: Uuid, backup: Backup): Promise<void>;
}

// ---------- helpers ----------

function check(error: { message: string; details?: string | null; hint?: string | null; code?: string } | null, ctx: string): void {
  if (!error) return;
  const securityMessage = mapDatabaseSecurityError(error);
  if (securityMessage) {
    if (isRateLimitError(error)) registerServerCooldown(15);
    throw new Error(securityMessage);
  }
  throw new Error('No se pudo completar la operación de ' + ctx + '. Intentá de nuevo.');
}

function guardedMutation<T>(key: string, bucket: MutationBucket, fn: () => Promise<T>): Promise<T> {
  return runSingleFlight(key, async () => {
    assertClientMutationAllowed(bucket);
    return fn();
  });
}

interface InputSchema<T> {
  safeParse(value: unknown): { success: true; data: T } | { success: false };
}

function parseInput<T>(schema: InputSchema<T>, value: unknown, label: string): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new Error('Revisá los datos de ' + label + '.');
  return parsed.data;
}

function accountIcon(kind: Account['kind']): string {
  return kind === 'bank_qr' ? 'landmark' : kind === 'cash' ? 'banknote' : 'piggy-bank';
}

function categoryIcon(kind: Category['kind']): string {
  return kind === 'income' ? 'plus-circle' : 'tag';
}

async function assertOwnedAccount(userId: Uuid, accountId: Uuid): Promise<void> {
  const { data, error } = await supabase.from('accounts').select('id').eq('id', accountId).eq('user_id', userId).maybeSingle();
  if (error) check(error, 'validar billetera');
  if (!data) throw new Error('La billetera seleccionada no pertenece a tu espacio.');
}

async function assertOwnedCategory(userId: Uuid, categoryId: Uuid, expectedKind?: Category['kind']): Promise<void> {
  const { data, error } = await supabase.from('categories').select('id, kind').eq('id', categoryId).eq('user_id', userId).maybeSingle();
  if (error) check(error, 'validar categoría');
  if (!data) throw new Error('La categoría seleccionada no pertenece a tu espacio.');
  if (expectedKind && data.kind !== expectedKind) throw new Error('La categoría seleccionada no es de gastos.');
}

async function countAccountUsage(userId: Uuid, accountId: Uuid): Promise<{ usage: number; activeAccounts: number }> {
  const [source, destination, recurring, shortcuts, active] = await Promise.all([
    supabase.from('transactions').select('id', { count: 'exact', head: true }).eq('user_id', userId).eq('account_id', accountId),
    supabase.from('transactions').select('id', { count: 'exact', head: true }).eq('user_id', userId).eq('destination_account_id', accountId),
    supabase.from('recurring_expenses').select('id', { count: 'exact', head: true }).eq('user_id', userId).eq('account_id', accountId),
    supabase.from('quick_shortcuts').select('id', { count: 'exact', head: true }).eq('user_id', userId).eq('account_id', accountId),
    supabase.from('accounts').select('id', { count: 'exact', head: true }).eq('user_id', userId).eq('is_archived', false),
  ]);
  for (const result of [source, destination, recurring, shortcuts, active]) check(result.error, 'contar referencias');
  return {
    usage: (source.count ?? 0) + (destination.count ?? 0) + (recurring.count ?? 0) + (shortcuts.count ?? 0),
    activeAccounts: active.count ?? 0,
  };
}

async function countCategoryUsage(userId: Uuid, categoryId: Uuid): Promise<number> {
  const [transactions, recurring, shortcuts] = await Promise.all([
    supabase.from('transactions').select('id', { count: 'exact', head: true }).eq('user_id', userId).eq('category_id', categoryId),
    supabase.from('recurring_expenses').select('id', { count: 'exact', head: true }).eq('user_id', userId).eq('category_id', categoryId),
    supabase.from('quick_shortcuts').select('id', { count: 'exact', head: true }).eq('user_id', userId).eq('category_id', categoryId),
  ]);
  for (const result of [transactions, recurring, shortcuts]) check(result.error, 'contar referencias');
  return (transactions.count ?? 0) + (recurring.count ?? 0) + (shortcuts.count ?? 0);
}

async function clearPrimaryGoal(userId: Uuid, exceptId?: Uuid): Promise<void> {
  let query = supabase.from('savings_goals').update({ is_primary: false }).eq('user_id', userId);
  if (exceptId) query = query.neq('id', exceptId);
  const { error } = await query;
  check(error, 'actualizar meta principal');
}

async function nextSortOrder(table: 'accounts' | 'categories' | 'quick_shortcuts', userId: Uuid): Promise<number> {
  const { count, error } = await supabase.from(table).select('id', { count: 'exact', head: true }).eq('user_id', userId);
  check(error, 'contar registros');
  return (count ?? 0) + 1;
}

// ---------- implementación ----------

const baseRepository: FinanceRepository = {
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
    const input = parseInput(NewTransactionSchema, draft, 'el movimiento');
    const { data, error } = await supabase.from('transactions').insert({ ...input, user_id: userId }).select('*').single();
    check(error, 'crear movimiento');
    return TransactionSchema.parse(data);
  },

  async updateTransaction(userId, id, patch) {
    const input = parseInput(TransactionPatchSchema, patch, 'el movimiento');
    const { data, error } = await supabase.from('transactions').update(input).eq('id', id).eq('user_id', userId).select('*').single();
    check(error, 'editar movimiento');
    return TransactionSchema.parse(data);
  },

  async deleteTransaction(userId, id) {
    const { error } = await supabase.from('transactions').delete().eq('id', id).eq('user_id', userId);
    check(error, 'borrar movimiento');
  },

  async createSharedExpense(userId, rawInput) {
    const input = parseInput(SharedExpenseInputSchema, rawInput, 'el gasto compartido');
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
    const input = parseInput(ProfileUpdateInputSchema, patch, 'el perfil');
    const { data, error } = await supabase.from('profiles').update(input).eq('id', userId).select('*').single();
    check(error, 'actualizar perfil');
    return ProfileSchema.parse(data);
  },

  async createAccount(userId, account) {
    const input = parseInput(AccountInputSchema, account, 'la billetera');
    const { data, error } = await supabase.from('accounts').insert({
      user_id: userId,
      name: input.name,
      kind: input.kind,
      initial_balance: input.initial_balance,
      icon: accountIcon(input.kind),
      color: input.color,
      sort_order: await nextSortOrder('accounts', userId),
    }).select('*').single();
    check(error, 'crear billetera');
    return AccountSchema.parse(data);
  },

  async updateAccount(userId, id, account) {
    const input = parseInput(AccountInputSchema, account, 'la billetera');
    const { data, error } = await supabase.from('accounts').update({
      name: input.name,
      kind: input.kind,
      initial_balance: input.initial_balance,
      icon: accountIcon(input.kind),
      color: input.color,
    }).eq('id', id).eq('user_id', userId).select('*').single();
    check(error, 'editar billetera');
    return AccountSchema.parse(data);
  },

  async deleteAccount(userId, id) {
    const { usage, activeAccounts } = await countAccountUsage(userId, id);
    if (usage > 0) throw new Error('No se puede eliminar la billetera: tiene movimientos, gastos fijos o atajos asociados.');
    if (activeAccounts <= 1) throw new Error('No se puede eliminar tu única billetera activa.');
    const { error } = await supabase.from('accounts').delete().eq('id', id).eq('user_id', userId);
    check(error, 'eliminar billetera');
  },

  async createCategory(userId, category) {
    const input = parseInput(CategoryInputSchema, category, 'la categoría');
    const { data, error } = await supabase.from('categories').insert({
      user_id: userId,
      name: input.name,
      kind: input.kind,
      icon: categoryIcon(input.kind),
      color: input.color,
      sort_order: await nextSortOrder('categories', userId),
    }).select('*').single();
    check(error, 'crear categoría');
    return CategorySchema.parse(data);
  },

  async updateCategory(userId, id, category) {
    const input = parseInput(CategoryInputSchema, category, 'la categoría');
    const { data, error } = await supabase.from('categories').update({
      name: input.name,
      kind: input.kind,
      icon: categoryIcon(input.kind),
      color: input.color,
    }).eq('id', id).eq('user_id', userId).select('*').single();
    check(error, 'editar categoría');
    return CategorySchema.parse(data);
  },

  async deleteCategory(userId, id) {
    const usage = await countCategoryUsage(userId, id);
    if (usage > 0) throw new Error('No se puede eliminar la categoría: tiene movimientos, gastos fijos o atajos asociados.');
    const { error } = await supabase.from('categories').delete().eq('id', id).eq('user_id', userId);
    check(error, 'eliminar categoría');
  },

  async createGoal(userId, goal) {
    const input = parseInput(SavingsGoalInputSchema, goal, 'la meta');
    const { count, error: countError } = await supabase
      .from('savings_goals').select('id', { count: 'exact', head: true })
      .eq('user_id', userId).eq('status', 'active');
    check(countError, 'contar metas');
    const isPrimary = input.is_primary || (count ?? 0) === 0;
    if (isPrimary) await clearPrimaryGoal(userId);
    const { data, error } = await supabase.from('savings_goals').insert({
      user_id: userId,
      title: input.title,
      target_amount: input.target_amount,
      target_date: input.target_date ?? null,
      status: 'active',
      is_primary: isPrimary,
    }).select('*').single();
    check(error, 'crear meta');
    return SavingsGoalSchema.parse(data);
  },

  async updateGoal(userId, id, goal) {
    const input = parseInput(SavingsGoalInputSchema, goal, 'la meta');
    const { data: current, error: currentError } = await supabase
      .from('savings_goals').select('id, is_primary').eq('id', id).eq('user_id', userId).single();
    check(currentError, 'leer meta');
    const isPrimary = input.is_primary || Boolean(current?.is_primary);
    if (isPrimary) await clearPrimaryGoal(userId, id);
    const { data, error } = await supabase.from('savings_goals').update({
      title: input.title,
      target_amount: input.target_amount,
      target_date: input.target_date ?? null,
      is_primary: isPrimary,
    }).eq('id', id).eq('user_id', userId).select('*').single();
    check(error, 'editar meta');
    return SavingsGoalSchema.parse(data);
  },

  async deleteGoal(userId, id) {
    const { data: current, error: currentError } = await supabase
      .from('savings_goals').select('id, is_primary').eq('id', id).eq('user_id', userId).single();
    check(currentError, 'leer meta');
    const { error } = await supabase.from('savings_goals')
      .update({ status: 'archived', is_primary: false }).eq('id', id).eq('user_id', userId);
    check(error, 'archivar meta');
    if (current?.is_primary) {
      const { data: next, error: nextError } = await supabase
        .from('savings_goals').select('id').eq('user_id', userId).eq('status', 'active')
        .neq('id', id).order('created_at').limit(1).maybeSingle();
      check(nextError, 'buscar meta principal');
      if (next) {
        const { error: promoteError } = await supabase.from('savings_goals')
          .update({ is_primary: true }).eq('id', next.id).eq('user_id', userId);
        check(promoteError, 'promover meta principal');
      }
    }
  },

  async setPrimaryGoal(userId, id) {
    const { data: goal, error: readError } = await supabase
      .from('savings_goals').select('id, status').eq('id', id).eq('user_id', userId).single();
    check(readError, 'leer meta');
    if (!goal || goal.status !== 'active') throw new Error('Solo una meta activa puede ser la principal.');
    await clearPrimaryGoal(userId);
    const { error } = await supabase.from('savings_goals')
      .update({ is_primary: true }).eq('id', id).eq('user_id', userId);
    check(error, 'marcar meta principal');
  },

  async createRecurringExpense(userId, rec) {
    const input = parseInput(RecurringExpenseInputSchema, rec, 'el gasto fijo');
    await assertOwnedAccount(userId, input.account_id);
    await assertOwnedCategory(userId, input.category_id, 'expense');
    const { data, error } = await supabase.from('recurring_expenses').insert({
      user_id: userId,
      title: input.title,
      amount: input.amount,
      due_day: input.due_day,
      account_id: input.account_id,
      category_id: input.category_id,
      is_active: input.active,
    }).select('*').single();
    check(error, 'crear gasto fijo');
    return RecurringExpenseSchema.parse(data);
  },

  async updateRecurringExpense(userId, id, rec) {
    const input = parseInput(RecurringExpenseInputSchema, rec, 'el gasto fijo');
    await assertOwnedAccount(userId, input.account_id);
    await assertOwnedCategory(userId, input.category_id, 'expense');
    const { data, error } = await supabase.from('recurring_expenses').update({
      title: input.title,
      amount: input.amount,
      due_day: input.due_day,
      account_id: input.account_id,
      category_id: input.category_id,
      is_active: input.active,
    }).eq('id', id).eq('user_id', userId).select('*').single();
    check(error, 'editar gasto fijo');
    return RecurringExpenseSchema.parse(data);
  },

  async deleteRecurringExpense(userId, id) {
    const { error } = await supabase.from('recurring_expenses').delete().eq('id', id).eq('user_id', userId);
    check(error, 'eliminar gasto fijo');
  },

  async updateReceivable(userId, id, receivable) {
    const input = parseInput(ReceivableUpdateInputSchema, receivable, 'la deuda');
    const { data: current, error: readError } = await supabase
      .from('receivables').select('id, status, amount, debtor_name, description').eq('id', id).eq('user_id', userId).single();
    check(readError, 'leer deuda');
    if (!current) throw new Error('No se encontró la deuda.');
    if (current.status === 'settled') {
      if (current.debtor_name !== input.debtor_name || Number(current.amount) !== input.amount) {
        throw new Error('Esta deuda ya fue cobrada. Solo podés editar la nota.');
      }
    }
    const description = input.note?.trim() || current.description || 'Deuda pendiente';
    const payload = current.status === 'settled'
      ? { description }
      : { debtor_name: input.debtor_name, amount: input.amount, description };
    const { data, error } = await supabase.from('receivables').update(payload)
      .eq('id', id).eq('user_id', userId).select('*').single();
    check(error, 'editar deuda');
    return ReceivableSchema.parse(data);
  },

  async deleteReceivable(userId, id) {
    const { error } = await supabase.from('receivables').delete().eq('id', id).eq('user_id', userId);
    check(error, 'eliminar deuda');
  },

  async createShortcut(userId, shortcut) {
    const input = parseInput(QuickShortcutInputSchema, shortcut, 'el atajo');
    await assertOwnedAccount(userId, input.account_id);
    await assertOwnedCategory(userId, input.category_id);
    const { data, error } = await supabase.from('quick_shortcuts').insert({
      user_id: userId,
      title: input.title,
      amount: input.amount ?? null,
      account_id: input.account_id,
      category_id: input.category_id,
      note: input.note?.trim() || null,
      tags: [],
      sort_order: await nextSortOrder('quick_shortcuts', userId),
    }).select('*').single();
    check(error, 'crear atajo');
    return QuickShortcutSchema.parse(data);
  },

  async updateShortcut(userId, id, shortcut) {
    const input = parseInput(QuickShortcutInputSchema, shortcut, 'el atajo');
    await assertOwnedAccount(userId, input.account_id);
    await assertOwnedCategory(userId, input.category_id);
    const { data, error } = await supabase.from('quick_shortcuts').update({
      title: input.title,
      amount: input.amount ?? null,
      account_id: input.account_id,
      category_id: input.category_id,
      note: input.note?.trim() || null,
    }).eq('id', id).eq('user_id', userId).select('*').single();
    check(error, 'editar atajo');
    return QuickShortcutSchema.parse(data);
  },

  async deleteShortcut(userId, id) {
    const { error } = await supabase.from('quick_shortcuts').delete().eq('id', id).eq('user_id', userId);
    check(error, 'eliminar atajo');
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

    // Copias antiguas no traen is_primary: deja una meta principal activa.
    const { data: primary, error: primaryError } = await supabase
      .from('savings_goals').select('id').eq('user_id', userId).eq('status', 'active').eq('is_primary', true).limit(1).maybeSingle();
    check(primaryError, 'verificar meta principal');
    if (!primary) {
      const { data: first, error: firstError } = await supabase
        .from('savings_goals').select('id').eq('user_id', userId).eq('status', 'active').order('created_at').limit(1).maybeSingle();
      check(firstError, 'buscar meta principal');
      if (first) {
        const { error: promoteError } = await supabase.from('savings_goals')
          .update({ is_primary: true }).eq('id', first.id).eq('user_id', userId);
        check(promoteError, 'promover meta principal');
      }
    }
  },
};


export const financeRepository: FinanceRepository = {
  ...baseRepository,
  createTransaction: (userId, draft) =>
    guardedMutation('tx:create', 'default', () => baseRepository.createTransaction(userId, draft)),
  updateTransaction: (userId, id, patch) =>
    guardedMutation('tx:update:' + id, 'default', () => baseRepository.updateTransaction(userId, id, patch)),
  deleteTransaction: (userId, id) =>
    guardedMutation('tx:delete:' + id, 'default', () => baseRepository.deleteTransaction(userId, id)),
  createSharedExpense: (userId, input) =>
    guardedMutation('tx:shared', 'default', () => baseRepository.createSharedExpense(userId, input)),
  settleReceivable: (userId, receivableId, settledAccountId, settledOn) =>
    guardedMutation('receivable:collect:' + receivableId, 'default', () =>
      baseRepository.settleReceivable(userId, receivableId, settledAccountId, settledOn)),
  createTransfer: (userId, input) =>
    guardedMutation('tx:transfer', 'default', () => baseRepository.createTransfer(userId, input)),
  createSavingsContribution: (userId, input) =>
    guardedMutation('tx:contribute', 'default', () => baseRepository.createSavingsContribution(userId, input)),
  sweepCarryoverToGoal: (userId, input) =>
    guardedMutation('goal:sweep', 'default', () => baseRepository.sweepCarryoverToGoal(userId, input)),
  markRecurringPaid: (userId, rec, occurredOn) =>
    guardedMutation('recurring:pay:' + rec.id, 'default', () => baseRepository.markRecurringPaid(userId, rec, occurredOn)),
  updateProfile: (userId, patch) =>
    guardedMutation('profile:update', 'default', () => baseRepository.updateProfile(userId, patch)),
  createAccount: (userId, input) =>
    guardedMutation('account:create', 'default', () => baseRepository.createAccount(userId, input)),
  updateAccount: (userId, id, input) =>
    guardedMutation('account:update:' + id, 'default', () => baseRepository.updateAccount(userId, id, input)),
  deleteAccount: (userId, id) =>
    guardedMutation('account:delete:' + id, 'default', () => baseRepository.deleteAccount(userId, id)),
  createCategory: (userId, input) =>
    guardedMutation('category:create', 'default', () => baseRepository.createCategory(userId, input)),
  updateCategory: (userId, id, input) =>
    guardedMutation('category:update:' + id, 'default', () => baseRepository.updateCategory(userId, id, input)),
  deleteCategory: (userId, id) =>
    guardedMutation('category:delete:' + id, 'default', () => baseRepository.deleteCategory(userId, id)),
  createGoal: (userId, input) =>
    guardedMutation('goal:create', 'default', () => baseRepository.createGoal(userId, input)),
  updateGoal: (userId, id, input) =>
    guardedMutation('goal:update:' + id, 'default', () => baseRepository.updateGoal(userId, id, input)),
  deleteGoal: (userId, id) =>
    guardedMutation('goal:delete:' + id, 'default', () => baseRepository.deleteGoal(userId, id)),
  setPrimaryGoal: (userId, id) =>
    guardedMutation('goal:primary:' + id, 'default', () => baseRepository.setPrimaryGoal(userId, id)),
  createRecurringExpense: (userId, input) =>
    guardedMutation('recurring:create', 'default', () => baseRepository.createRecurringExpense(userId, input)),
  updateRecurringExpense: (userId, id, input) =>
    guardedMutation('recurring:update:' + id, 'default', () => baseRepository.updateRecurringExpense(userId, id, input)),
  deleteRecurringExpense: (userId, id) =>
    guardedMutation('recurring:delete:' + id, 'default', () => baseRepository.deleteRecurringExpense(userId, id)),
  updateReceivable: (userId, id, input) =>
    guardedMutation('receivable:update:' + id, 'default', () => baseRepository.updateReceivable(userId, id, input)),
  deleteReceivable: (userId, id) =>
    guardedMutation('receivable:delete:' + id, 'default', () => baseRepository.deleteReceivable(userId, id)),
  createShortcut: (userId, input) =>
    guardedMutation('shortcut:create', 'default', () => baseRepository.createShortcut(userId, input)),
  updateShortcut: (userId, id, input) =>
    guardedMutation('shortcut:update:' + id, 'default', () => baseRepository.updateShortcut(userId, id, input)),
  deleteShortcut: (userId, id) =>
    guardedMutation('shortcut:delete:' + id, 'default', () => baseRepository.deleteShortcut(userId, id)),
  restoreBackup: (userId, backup) =>
    guardedMutation('backup:restore', 'default', () => baseRepository.restoreBackup(userId, backup)),
};

// ---------- ocupación de día de vencimiento (gastos fijos) ----------

export function clampDueDay(month: MonthKey, dueDay: number): IsoDate {
  const m = normalizeMonth(month);
  const dm = daysInMonth(m);
  const day = Math.min(Math.max(1, Math.trunc(dueDay)), dm);
  return `${m}-${String(day).padStart(2, '0')}`;
}

