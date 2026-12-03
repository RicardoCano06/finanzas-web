/** Respaldo JSON validado (schemaVersion 1) + CSV RFC 4180. */
import { BackupSchema, BACKUP_SCHEMA_VERSION, type Backup } from './schemas.ts';
import type { FinanceSnapshot, Transaction } from './types.ts';

export { BACKUP_SCHEMA_VERSION };

export function exportBackup(snapshot: FinanceSnapshot, exportedAt: string): Backup {
  return {
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt,
    profile: snapshot.profile,
    accounts: snapshot.accounts,
    categories: snapshot.categories,
    savings_goals: snapshot.savings_goals,
    recurring_expenses: snapshot.recurring_expenses,
    quick_shortcuts: snapshot.quick_shortcuts,
    receivables: snapshot.receivables,
    transactions: snapshot.transactions,
  };
}

export type ImportBackupResult = { ok: true; data: Backup } | { ok: false; errors: string[] };

/** Valida un respaldo JSON (string ya parseado a unknown). */
export function importBackup(raw: unknown): ImportBackupResult {
  const parsed = BackupSchema.safeParse(raw);
  if (parsed.success) return { ok: true, data: parsed.data };
  const errors = parsed.error.issues.map((i) => `${i.path.join('.') || '(raíz)'}: ${i.message}`);
  return { ok: false, errors };
}

/** Valida un respaldo a partir del texto JSON. */
export function importBackupFromJson(text: string): ImportBackupResult {
  let raw: unknown;
  try { raw = JSON.parse(text); }
  catch { return { ok: false, errors: ['JSON inválido'] }; }
  return importBackup(raw);
}

// ---------- CSV RFC 4180 ----------

export const CSV_TRANSACTION_COLUMNS = [
  'id', 'type', 'amount', 'occurred_on', 'account_id', 'destination_account_id', 'category_id',
  'savings_goal_id', 'recurring_expense_id', 'receivable_id', 'note', 'tags', 'is_monthly_salary',
  'created_at', 'updated_at',
] as const;

function csvCell(value: string | number | boolean | null | undefined): string {
  const s = value === null || value === undefined ? '' : String(value);
  // RFC 4180: entrecomillar si contiene comilla, coma, CR o LF; comillas dobles.
  if (/["\r\n,]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
  return s;
}

export function exportTransactionsCsv(transactions: Transaction[]): string {
  const lines: string[] = [CSV_TRANSACTION_COLUMNS.join(',')];
  for (const tx of transactions) {
    lines.push([
      tx.id, tx.type, tx.amount, tx.occurred_on, tx.account_id, tx.destination_account_id, tx.category_id,
      tx.savings_goal_id, tx.recurring_expense_id, tx.receivable_id, tx.note, tx.tags.join(';'), tx.is_monthly_salary,
      tx.created_at, tx.updated_at,
    ].map(csvCell).join(','));
  }
  return lines.join('\r\n') + '\r\n'; // CRLF por RFC 4180
}
