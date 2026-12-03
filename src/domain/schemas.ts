/** Esquemas Zod (fuente única de verdad para validación en bordes). Zod v4. */
import { z } from 'zod';

export const UuidSchema = z.uuid();
export const PygSchema = z.number().int(); // Guaraníes enteros
export const PositivePygSchema = z.number().int().positive();
export const NonNegativePygSchema = z.number().int().nonnegative();
export const IsoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'fecha ISO YYYY-MM-DD');
export const MonthKeySchema = z.string().regex(/^\d{4}-\d{2}$/, 'mes YYYY-MM');
export const IsoDateTimeSchema = z.string().min(1);
export const TagsSchema = z.array(z.string().trim().min(1).max(32)).max(8);

export const AccountKindSchema = z.enum(['bank_qr', 'cash', 'savings']);
export const CategoryKindSchema = z.enum(['expense', 'income']);
export const SavingsGoalStatusSchema = z.enum(['active', 'completed', 'archived']);
export const ReceivableStatusSchema = z.enum(['pending', 'settled', 'cancelled']);
export const TransactionTypeSchema = z.enum([
  'income',
  'expense',
  'transfer',
  'savings_contribution',
  'receivable_outflow',
  'receivable_repayment',
]);

export const ProfileSchema = z.object({
  id: UuidSchema,
  display_name: z.string().trim().min(1).max(60),
  default_monthly_income: NonNegativePygSchema,
  default_monthly_savings: NonNegativePygSchema,
  ant_expense_threshold: NonNegativePygSchema,
  tracking_start_month: IsoDateSchema,
  created_at: IsoDateTimeSchema,
  updated_at: IsoDateTimeSchema,
});

export const AccountSchema = z.object({
  id: UuidSchema,
  user_id: UuidSchema,
  name: z.string().trim().min(1).max(40),
  kind: AccountKindSchema,
  initial_balance: PygSchema,
  icon: z.string().min(1),
  color: z.string().min(1),
  sort_order: z.number().int(),
  is_archived: z.boolean(),
  created_at: IsoDateTimeSchema,
  updated_at: IsoDateTimeSchema,
});

export const CategorySchema = z.object({
  id: UuidSchema,
  user_id: UuidSchema,
  name: z.string().trim().min(1).max(40),
  kind: CategoryKindSchema,
  icon: z.string().min(1),
  color: z.string().min(1),
  sort_order: z.number().int(),
  is_archived: z.boolean(),
  created_at: IsoDateTimeSchema,
});

export const SavingsGoalSchema = z.object({
  id: UuidSchema,
  user_id: UuidSchema,
  title: z.string().trim().min(1).max(80),
  target_amount: PositivePygSchema,
  target_date: IsoDateSchema.nullable(),
  status: SavingsGoalStatusSchema,
  created_at: IsoDateTimeSchema,
  updated_at: IsoDateTimeSchema,
});

export const RecurringExpenseSchema = z.object({
  id: UuidSchema,
  user_id: UuidSchema,
  account_id: UuidSchema,
  category_id: UuidSchema,
  title: z.string().trim().min(1).max(80),
  amount: PositivePygSchema,
  due_day: z.number().int().min(1).max(31),
  is_active: z.boolean(),
  created_at: IsoDateTimeSchema,
  updated_at: IsoDateTimeSchema,
});

export const QuickShortcutSchema = z.object({
  id: UuidSchema,
  user_id: UuidSchema,
  title: z.string().trim().min(1).max(40),
  amount: PositivePygSchema.nullable(),
  account_id: UuidSchema,
  category_id: UuidSchema,
  note: z.string().max(120).nullable(),
  tags: TagsSchema,
  sort_order: z.number().int(),
  created_at: IsoDateTimeSchema,
});

export const ReceivableSchema = z.object({
  id: UuidSchema,
  user_id: UuidSchema,
  debtor_name: z.string().trim().min(1).max(60),
  description: z.string().trim().min(1).max(120),
  amount: PositivePygSchema,
  occurred_on: IsoDateSchema,
  status: ReceivableStatusSchema,
  settled_on: IsoDateSchema.nullable(),
  settled_account_id: UuidSchema.nullable(),
  created_at: IsoDateTimeSchema,
  updated_at: IsoDateTimeSchema,
});

export const TransactionSchema = z.object({
  id: UuidSchema,
  user_id: UuidSchema,
  type: TransactionTypeSchema,
  amount: PositivePygSchema,
  occurred_on: IsoDateSchema,
  account_id: UuidSchema,
  destination_account_id: UuidSchema.nullable(),
  category_id: UuidSchema.nullable(),
  savings_goal_id: UuidSchema.nullable(),
  recurring_expense_id: UuidSchema.nullable(),
  receivable_id: UuidSchema.nullable(),
  note: z.string().max(160).nullable(),
  tags: TagsSchema,
  is_monthly_salary: z.boolean(),
  created_at: IsoDateTimeSchema,
  updated_at: IsoDateTimeSchema,
});

export type ProfileInput = z.infer<typeof ProfileSchema>;
export type AccountInput = z.infer<typeof AccountSchema>;
export type CategoryInput = z.infer<typeof CategorySchema>;
export type SavingsGoalInput = z.infer<typeof SavingsGoalSchema>;
export type RecurringExpenseInput = z.infer<typeof RecurringExpenseSchema>;
export type QuickShortcutInput = z.infer<typeof QuickShortcutSchema>;
export type ReceivableInput = z.infer<typeof ReceivableSchema>;
export type TransactionInput = z.infer<typeof TransactionSchema>;

// ---- Entrada de formularios / operaciones ----

export const NewTransactionSchema = z.object({
  type: TransactionTypeSchema,
  amount: PositivePygSchema,
  occurred_on: IsoDateSchema,
  account_id: UuidSchema,
  destination_account_id: UuidSchema.nullable().optional(),
  category_id: UuidSchema.nullable().optional(),
  savings_goal_id: UuidSchema.nullable().optional(),
  recurring_expense_id: UuidSchema.nullable().optional(),
  receivable_id: UuidSchema.nullable().optional(),
  note: z.string().max(160).nullable().optional(),
  tags: TagsSchema.optional(),
  is_monthly_salary: z.boolean().optional(),
});

export const SharedExpenseInputSchema = z.object({
  account_id: UuidSchema,
  category_id: UuidSchema,
  occurred_on: IsoDateSchema,
  own_share: NonNegativePygSchema,
  lent_share: PositivePygSchema,
  debtor_name: z.string().trim().min(1).max(60),
  description: z.string().trim().min(1).max(120),
  note: z.string().max(160).nullable().optional(),
  tags: TagsSchema.optional(),
});

// ---- Respaldo JSON (schemaVersion 1) ----

export const BACKUP_SCHEMA_VERSION = 1 as const;

export const BackupSchema = z.object({
  schemaVersion: z.literal(BACKUP_SCHEMA_VERSION),
  exportedAt: IsoDateTimeSchema,
  profile: ProfileSchema,
  accounts: z.array(AccountSchema),
  categories: z.array(CategorySchema),
  savings_goals: z.array(SavingsGoalSchema),
  recurring_expenses: z.array(RecurringExpenseSchema),
  quick_shortcuts: z.array(QuickShortcutSchema),
  receivables: z.array(ReceivableSchema),
  transactions: z.array(TransactionSchema),
});

export type Backup = z.infer<typeof BackupSchema>;
