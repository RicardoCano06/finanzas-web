/** Respaldo JSON validado (schemaVersion 1) + CSV RFC 4180. */
import { BackupSchema, BACKUP_SCHEMA_VERSION, type Backup } from './schemas.ts';
import { formatThousands } from './formatters.ts';
import { escapeCsvCell } from './sanitize.ts';
import type { FinanceSnapshot, Receivable, Transaction, TransactionType, Uuid } from './types.ts';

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

// ---------- CSV legible para humanos ----------

/**
 * Exportación orientada a lectura: encabezados en español, UUIDs resueltos a
 * nombres del snapshot, montos con separador de miles es-PY y BOM UTF-8 para
 * que Excel muestre ₲ y tildes sin asistente. Delimitador ';' (separador de
 * listas de Excel en es-PY); el quoting de celdas sigue RFC 4180 y neutraliza
 * fórmulas. La fidelidad completa (IDs, auditoría) vive en el respaldo JSON.
 */
export const CSV_TRANSACTION_COLUMNS = [
  'Fecha', 'Tipo', 'Monto (₲)', 'Detalle', 'Categoría', 'Cuenta', 'Cuenta destino', 'Etiquetas', '¿Salario mensual?',
] as const;

const CSV_SEPARATOR = ';';
const CSV_BOM = '\uFEFF';

const TRANSACTION_TYPE_LABEL: Record<TransactionType, string> = {
  income: 'Ingreso',
  expense: 'Gasto',
  transfer: 'Transferencia',
  savings_contribution: 'Aporte a meta',
  receivable_outflow: 'Préstamo otorgado',
  receivable_repayment: 'Cobro de préstamo',
};

const MISSING_ACCOUNT = 'Billetera eliminada';
const MISSING_CATEGORY = 'Categoría eliminada';
const MISSING_GOAL = 'Meta eliminada';
const MISSING_RECURRING = 'Gasto recurrente eliminado';

interface CsvContext {
  accounts: Map<Uuid, string>;
  categories: Map<Uuid, string>;
  goals: Map<Uuid, string>;
  recurring: Map<Uuid, string>;
  receivables: Map<Uuid, Receivable>;
}

function joinDetail(parts: Array<string | null | undefined>): string {
  return parts.filter((part): part is string => Boolean(part)).join(' — ');
}

/** Detalle redactado según el tipo de movimiento. */
function buildDetail(tx: Transaction, ctx: CsvContext): string {
  const note = tx.note || null;
  switch (tx.type) {
    case 'transfer': {
      const from = ctx.accounts.get(tx.account_id) ?? MISSING_ACCOUNT;
      const to = tx.destination_account_id
        ? ctx.accounts.get(tx.destination_account_id) ?? MISSING_ACCOUNT
        : null;
      return joinDetail(['De ' + from + ' a ' + (to ?? MISSING_ACCOUNT), note]);
    }
    case 'savings_contribution': {
      const goal = tx.savings_goal_id ? ctx.goals.get(tx.savings_goal_id) ?? MISSING_GOAL : null;
      return joinDetail([goal ? 'Aporte a «' + goal + '»' : 'Aporte a meta', note]);
    }
    case 'receivable_outflow': {
      const receivable = tx.receivable_id ? ctx.receivables.get(tx.receivable_id) : undefined;
      return joinDetail([
        receivable ? 'Préstamo a ' + receivable.debtor_name : 'Préstamo eliminado',
        receivable?.description || note,
      ]);
    }
    case 'receivable_repayment': {
      const receivable = tx.receivable_id ? ctx.receivables.get(tx.receivable_id) : undefined;
      return joinDetail([
        receivable ? 'Cobro de ' + receivable.debtor_name : 'Cobro de préstamo eliminado',
        receivable?.description || note,
      ]);
    }
    default: {
      const recurringTitle = tx.recurring_expense_id
        ? ctx.recurring.get(tx.recurring_expense_id) ?? MISSING_RECURRING
        : null;
      if (recurringTitle) return joinDetail([recurringTitle, note]);
      return note ?? '';
    }
  }
}

function buildRowCells(tx: Transaction, ctx: CsvContext): string[] {
  const account = ctx.accounts.get(tx.account_id) ?? MISSING_ACCOUNT;
  const destination = tx.destination_account_id
    ? ctx.accounts.get(tx.destination_account_id) ?? MISSING_ACCOUNT
    : '';
  const category = tx.category_id ? ctx.categories.get(tx.category_id) ?? MISSING_CATEGORY : '';
  const salary = tx.type === 'income' ? (tx.is_monthly_salary ? 'Sí' : 'No') : '';
  return [
    tx.occurred_on,
    TRANSACTION_TYPE_LABEL[tx.type],
    formatThousands(tx.amount),
    buildDetail(tx, ctx),
    category,
    account,
    destination,
    tx.tags.join(', ') || '',
    salary,
  ];
}

export function exportTransactionsCsv(snapshot: FinanceSnapshot): string {
  const ctx: CsvContext = {
    accounts: new Map(snapshot.accounts.map((a): [Uuid, string] => [a.id, a.name])),
    categories: new Map(snapshot.categories.map((c): [Uuid, string] => [c.id, c.name])),
    goals: new Map(snapshot.savings_goals.map((g): [Uuid, string] => [g.id, g.title])),
    recurring: new Map(snapshot.recurring_expenses.map((r): [Uuid, string] => [r.id, r.title])),
    receivables: new Map(snapshot.receivables.map((r): [Uuid, Receivable] => [r.id, r])),
  };
  const ordered = [...snapshot.transactions].sort(
    (a, b) => b.occurred_on.localeCompare(a.occurred_on) || b.created_at.localeCompare(a.created_at),
  );
  const lines: string[] = [CSV_TRANSACTION_COLUMNS.join(CSV_SEPARATOR)];
  for (const tx of ordered) {
    lines.push(buildRowCells(tx, ctx).map(escapeCsvCell).join(CSV_SEPARATOR));
  }
  return CSV_BOM + lines.join('\r\n') + '\r\n';
}
