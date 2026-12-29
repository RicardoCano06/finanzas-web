/** Esquemas Zod (fuente única de verdad para validación en bordes). Zod v4. */
import { z } from 'zod';
import {
  sanitizeFileName,
  sanitizeMultilineText,
  sanitizePlainText,
  sanitizeTags,
} from './sanitize.ts';

/** Texto obligatorio de una línea: limpia primero y luego exige contenido visible. */
const requiredPlainText = (max: number, message = 'Este campo no puede estar vacío.') =>
  z.string()
    .transform((value) => sanitizePlainText(value, max))
    .pipe(z.string().min(1, message));

/** Texto opcional de una línea; null y undefined se conservan. */
const optionalPlainText = (max: number) =>
  z.string()
    .transform((value) => sanitizePlainText(value, max))
    .nullable()
    .optional();

/** Texto de una línea que admite null (filas de base de datos). */
const nullablePlainText = (max: number) =>
  z.string()
    .transform((value) => sanitizePlainText(value, max))
    .nullable();

/** Texto obligatorio multilínea; conserva saltos de línea y tabulaciones. */
const requiredMultilineText = (max: number, message = 'Este campo no puede estar vacío.') =>
  z.string()
    .transform((value) => sanitizeMultilineText(value, max))
    .pipe(z.string().min(1, message));

/** Texto opcional multilínea; conserva saltos de línea y tabulaciones. */
const optionalMultilineText = (max: number) =>
  z.string()
    .transform((value) => sanitizeMultilineText(value, max))
    .nullable()
    .optional();

/** Texto multilínea que admite null (filas de base de datos). */
const nullableMultilineText = (max: number) =>
  z.string()
    .transform((value) => sanitizeMultilineText(value, max))
    .nullable();

/** RUC paraguayo opcional: vacío se acepta; si hay valor, exige formato. */
const optionalRuc = () =>
  z.string()
    .transform((value) => sanitizePlainText(value, 20))
    .refine(
      (value) => value === '' || /^[0-9]{5,10}-[0-9]$/.test(value),
      'RUC inválido: usá el formato 1234567-8.',
    )
    .nullable()
    .optional();

/** RUC paraguayo de una fila persistida: null o formato válido. */
const nullableRuc = () =>
  z.string()
    .transform((value) => sanitizePlainText(value, 20))
    .refine(
      (value) => /^[0-9]{5,10}-[0-9]$/.test(value),
      'RUC inválido: usá el formato 1234567-8.',
    )
    .nullable();

export const UuidSchema = z.uuid();
export const PygSchema = z.number().int(); // Guaraníes enteros
export const PositivePygSchema = z.number().int().positive();
export const NonNegativePygSchema = z.number().int().nonnegative();
export const HexColorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'color hexadecimal #RRGGBB');
export const IsoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'fecha ISO YYYY-MM-DD');
export const MonthKeySchema = z.string().regex(/^\d{4}-\d{2}$/, 'mes YYYY-MM');
export const IsoDateTimeSchema = z.string().min(1);
export const TagsSchema = z.array(z.string()).transform((tags) => sanitizeTags(tags, 8));
export const TransactionTagsSchema = z.array(z.string()).transform((tags) => sanitizeTags(tags, 10));

export const AccountKindSchema = z.enum(['bank_qr', 'cash', 'savings']);
export const CategoryKindSchema = z.enum(['expense', 'income']);
export const SavingsGoalStatusSchema = z.enum(['active', 'completed', 'archived']);
export const ReceivableStatusSchema = z.enum(['pending', 'settled', 'cancelled']);
export const ProfileRoleSchema = z.enum(['admin', 'member']);
export const DocumentTypeSchema = z.enum(['pay_stub', 'invoice', 'receipt', 'other']);
export const DocumentMimeSchema = z.enum(['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);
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
  display_name: requiredPlainText(60, 'El nombre no puede estar vacío.'),
  default_monthly_income: NonNegativePygSchema,
  default_monthly_savings: NonNegativePygSchema,
  ant_expense_threshold: NonNegativePygSchema,
  tracking_start_month: IsoDateSchema,
  role: ProfileRoleSchema.default('member'),
  onboarding_completed: z.boolean().default(true),
  /** Permite el tema rosa (rosita). Lo concede un administrador; default false para respaldos viejos. */
  pink_mode: z.boolean().default(false),
  created_at: IsoDateTimeSchema,
  updated_at: IsoDateTimeSchema,
});

/** Campos editables del perfil. El rol nunca se acepta desde el cliente. */
export const ProfileUpdateInputSchema = z.object({
  display_name: requiredPlainText(60, 'El nombre no puede estar vacío.').optional(),
  default_monthly_income: NonNegativePygSchema.optional(),
  default_monthly_savings: NonNegativePygSchema.optional(),
  ant_expense_threshold: NonNegativePygSchema.optional(),
  tracking_start_month: IsoDateSchema.optional(),
  onboarding_completed: z.boolean().optional(),
});

/** Persona (mínimo de datos) para el panel de administración de temas. */
export const PersonThemeSchema = z.object({
  id: UuidSchema,
  display_name: requiredPlainText(60, 'El nombre no puede estar vacío.'),
  role: ProfileRoleSchema.default('member'),
  pink_mode: z.boolean().default(false),
});

export const AccountSchema = z.object({
  id: UuidSchema,
  user_id: UuidSchema,
  name: requiredPlainText(50),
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
  name: requiredPlainText(50),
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
  title: requiredPlainText(80),
  target_amount: PositivePygSchema,
  target_date: IsoDateSchema.nullable(),
  status: SavingsGoalStatusSchema,
  is_primary: z.boolean().default(false),
  created_at: IsoDateTimeSchema,
  updated_at: IsoDateTimeSchema,
});

export const RecurringExpenseSchema = z.object({
  id: UuidSchema,
  user_id: UuidSchema,
  account_id: UuidSchema,
  category_id: UuidSchema,
  title: requiredPlainText(80),
  amount: PositivePygSchema,
  due_day: z.number().int().min(1).max(31),
  is_active: z.boolean(),
  created_at: IsoDateTimeSchema,
  updated_at: IsoDateTimeSchema,
});

export const QuickShortcutSchema = z.object({
  id: UuidSchema,
  user_id: UuidSchema,
  title: requiredPlainText(50),
  amount: PositivePygSchema.nullable(),
  account_id: UuidSchema,
  category_id: UuidSchema,
  note: nullablePlainText(160),
  tags: TagsSchema,
  sort_order: z.number().int(),
  created_at: IsoDateTimeSchema,
});

export const ReceivableSchema = z.object({
  id: UuidSchema,
  user_id: UuidSchema,
  debtor_name: requiredPlainText(80),
  description: requiredMultilineText(240),
  note: optionalMultilineText(240),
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
  note: nullableMultilineText(240),
  tags: TransactionTagsSchema,
  is_monthly_salary: z.boolean(),
  created_at: IsoDateTimeSchema,
  updated_at: IsoDateTimeSchema,
});

export const AccountInputSchema = z.object({
  name: requiredPlainText(50),
  kind: AccountKindSchema,
  initial_balance: NonNegativePygSchema,
  color: HexColorSchema,
});

export const CategoryInputSchema = z.object({
  name: requiredPlainText(50),
  kind: CategoryKindSchema,
  color: HexColorSchema,
});

export const SavingsGoalInputSchema = z.object({
  title: requiredPlainText(80),
  target_amount: PositivePygSchema,
  target_date: IsoDateSchema.nullable().optional(),
  is_primary: z.boolean().default(false),
});

export const RecurringExpenseInputSchema = z.object({
  title: requiredPlainText(80),
  amount: PositivePygSchema,
  due_day: z.number().int().min(1).max(31),
  account_id: UuidSchema,
  category_id: UuidSchema,
  active: z.boolean().default(true),
});

export const ReceivableUpdateInputSchema = z.object({
  debtor_name: requiredPlainText(80),
  amount: PositivePygSchema,
  note: optionalMultilineText(240),
});

export const QuickShortcutInputSchema = z.object({
  title: requiredPlainText(50),
  amount: PositivePygSchema.nullable().optional(),
  account_id: UuidSchema,
  category_id: UuidSchema,
  note: optionalPlainText(160),
});

export const DocumentMetadataUpdateInputSchema = z.object({
  doc_type: DocumentTypeSchema,
  title: requiredPlainText(120),
  issuer_name: optionalPlainText(120),
  issuer_ruc: optionalRuc(),
  document_date: IsoDateSchema,
  total_amount: NonNegativePygSchema.nullable().optional(),
  iva_10_amount: NonNegativePygSchema.nullable().optional(),
  iva_5_amount: NonNegativePygSchema.nullable().optional(),
  transaction_id: UuidSchema.nullable().optional(),
  notes: optionalMultilineText(500),
});

export type ProfileInput = z.infer<typeof ProfileSchema>;
export type ProfileUpdateInput = z.infer<typeof ProfileUpdateInputSchema>;
export type AccountInput = z.infer<typeof AccountInputSchema>;
export type CategoryInput = z.infer<typeof CategoryInputSchema>;
export type SavingsGoalInput = z.infer<typeof SavingsGoalInputSchema>;
export type RecurringExpenseInput = z.infer<typeof RecurringExpenseInputSchema>;
export type ReceivableUpdateInput = z.infer<typeof ReceivableUpdateInputSchema>;
export type QuickShortcutInput = z.infer<typeof QuickShortcutInputSchema>;
export type DocumentMetadataUpdateInput = z.infer<typeof DocumentMetadataUpdateInputSchema>;
export type TransactionInput = z.infer<typeof TransactionSchema>;
export type TransactionPatch = z.infer<typeof TransactionPatchSchema>;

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
  note: optionalMultilineText(240),
  tags: TransactionTagsSchema.optional(),
  is_monthly_salary: z.boolean().optional(),
});

/** Parche parcial de un movimiento: solo se validan los campos presentes. */
export const TransactionPatchSchema = z.object({
  type: TransactionTypeSchema.optional(),
  amount: PositivePygSchema.optional(),
  occurred_on: IsoDateSchema.optional(),
  account_id: UuidSchema.optional(),
  destination_account_id: UuidSchema.nullable().optional(),
  category_id: UuidSchema.nullable().optional(),
  savings_goal_id: UuidSchema.nullable().optional(),
  recurring_expense_id: UuidSchema.nullable().optional(),
  receivable_id: UuidSchema.nullable().optional(),
  note: optionalMultilineText(240),
  tags: TransactionTagsSchema.optional(),
  is_monthly_salary: z.boolean().optional(),
});

export const SharedExpenseInputSchema = z.object({
  account_id: UuidSchema,
  category_id: UuidSchema,
  occurred_on: IsoDateSchema,
  own_share: NonNegativePygSchema,
  lent_share: PositivePygSchema,
  debtor_name: requiredPlainText(80),
  description: requiredPlainText(160),
  note: optionalMultilineText(240),
  tags: TransactionTagsSchema.optional(),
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

// ---- Multiusuario: invitaciones y comprobantes ----

export const InviteCodeSchema = z.object({
  id: UuidSchema,
  code: z.string().regex(/^[A-Z0-9-]{6,24}$/, 'codigo de 6 a 24 caracteres'),
  note: nullablePlainText(120),
  used_at: IsoDateTimeSchema.nullable(),
  expires_at: IsoDateTimeSchema.nullable(),
  created_at: IsoDateTimeSchema,
  // Se tolera en la entrada, pero SIEMPRE se recalcula desde used_at.
  is_used: z.boolean().optional(),
}).transform((row) => ({
  id: row.id,
  code: row.code,
  note: row.note,
  used_at: row.used_at,
  expires_at: row.expires_at,
  created_at: row.created_at,
  is_used: row.used_at !== null,
}));

/**
 * Alta con invitación. El alias es opcional y NUNCA se deriva del correo:
 * si falta o viene vacío, el perfil usa exactamente 'Usuario'.
 */
export const SignUpWithInviteInputSchema = z.object({
  email: z.string().trim().min(3).max(254),
  password: z.string().min(6).max(200),
  inviteCode: requiredPlainText(24),
  displayName: z.string().transform((value) => sanitizePlainText(value, 60)).optional(),
}).transform((input) => ({
  ...input,
  displayName: input.displayName?.trim() || 'Usuario',
}));

export type SignUpWithInviteFormInput = z.input<typeof SignUpWithInviteInputSchema>;
export type SignUpWithInviteInput = z.output<typeof SignUpWithInviteInputSchema>;

/** Restablecimiento de contraseña desde el enlace de recuperación. */
export const PasswordResetSchema = z
  .object({
    password: z
      .string()
      .min(8, 'La contraseña debe tener al menos 8 caracteres.')
      .max(128, 'La contraseña no puede superar los 128 caracteres.'),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Las contraseñas no coinciden.',
    path: ['confirmPassword'],
  });

export type PasswordResetInput = z.infer<typeof PasswordResetSchema>;

export const FinancialDocumentSchema = z.object({
  id: UuidSchema,
  user_id: UuidSchema,
  transaction_id: UuidSchema.nullable(),
  doc_type: DocumentTypeSchema,
  title: requiredPlainText(120),
  issuer_name: nullablePlainText(120),
  issuer_ruc: nullableRuc(),
  document_date: IsoDateSchema,
  total_amount: NonNegativePygSchema.nullable(),
  iva_10_amount: NonNegativePygSchema.nullable(),
  iva_5_amount: NonNegativePygSchema.nullable(),
  storage_path: z.string().regex(/^[0-9a-f-]{36}\/\d{4}-\d{2}\/[0-9a-f-]{36}\.(pdf|jpg|png|webp)$/),
  file_name: z.string().transform((value) => sanitizeFileName(value, 180)),
  mime_type: DocumentMimeSchema,
  // Compatibilidad de lectura: documentos históricos podían llegar a 10 MB.
  // Las subidas nuevas se limitan a 5 MB en Storage y en el trigger de PostgreSQL.
  file_size_bytes: z.number().int().min(1).max(10485760),
  sha256_hex: z.string().regex(/^[0-9a-f]{64}$/),
  notes: nullableMultilineText(500),
  created_at: IsoDateTimeSchema,
  updated_at: IsoDateTimeSchema,
});

/** Datos que el formulario aporta; el sistema calcula id, hash, ruta y tamano. */
export const NewFinancialDocumentSchema = z.object({
  doc_type: DocumentTypeSchema,
  title: requiredPlainText(120),
  issuer_name: optionalPlainText(120),
  issuer_ruc: optionalRuc(),
  document_date: IsoDateSchema,
  total_amount: NonNegativePygSchema.nullable().optional(),
  iva_10_amount: NonNegativePygSchema.nullable().optional(),
  iva_5_amount: NonNegativePygSchema.nullable().optional(),
  notes: optionalMultilineText(500),
  transaction_id: UuidSchema.nullable().optional(),
});

export type InviteCodeInput = z.infer<typeof InviteCodeSchema>;
export type FinancialDocumentInput = z.infer<typeof FinancialDocumentSchema>;
export type NewFinancialDocumentInput = z.infer<typeof NewFinancialDocumentSchema>;
