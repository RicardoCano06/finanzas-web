import { describe, expect, it } from 'vitest';
import { exportTransactionsCsv } from '../backup.ts';
import type {
  Account,
  Category,
  FinanceSnapshot,
  Profile,
  Receivable,
  RecurringExpense,
  SavingsGoal,
  Transaction,
} from '../types.ts';

const uuid = (n: number): string => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const EPOCH = '2026-01-01T00:00:00.000Z';

function makeProfile(): Profile {
  return {
    id: uuid(1),
    display_name: 'Ricardo',
    default_monthly_income: 1_000_000,
    default_monthly_savings: 100_000,
    ant_expense_threshold: 50_000,
    tracking_start_month: '2026-01-01',
    role: 'admin',
    onboarding_completed: true,
    pink_mode: false,
    created_at: EPOCH,
    updated_at: EPOCH,
  };
}

function account(id: number, name: string): Account {
  return {
    id: uuid(id), user_id: uuid(1), name, kind: 'cash', initial_balance: 0, icon: 'wallet',
    color: '#000000', sort_order: 0, is_archived: false, created_at: EPOCH, updated_at: EPOCH,
  };
}

function category(id: number, name: string, kind: 'expense' | 'income' = 'expense'): Category {
  return {
    id: uuid(id), user_id: uuid(1), name, kind, icon: 'tag', color: '#000000',
    sort_order: 0, is_archived: false, created_at: EPOCH,
  };
}

function goal(id: number, title: string): SavingsGoal {
  return {
    id: uuid(id), user_id: uuid(1), title, target_amount: 1_000_000, target_date: null,
    status: 'active', is_primary: false, created_at: EPOCH, updated_at: EPOCH,
  };
}

function recurringExpense(id: number, title: string): RecurringExpense {
  return {
    id: uuid(id), user_id: uuid(1), account_id: uuid(10), category_id: uuid(20), title,
    amount: 50_000, due_day: 1, is_active: true, created_at: EPOCH, updated_at: EPOCH,
  };
}

function receivable(id: number, debtor: string, description: string): Receivable {
  return {
    id: uuid(id), user_id: uuid(1), debtor_name: debtor, description, amount: 10_000,
    occurred_on: '2026-12-01', status: 'pending', settled_on: null, settled_account_id: null,
    created_at: EPOCH, updated_at: EPOCH,
  };
}

function tx(input: Partial<Transaction> & Pick<Transaction, 'type' | 'amount' | 'occurred_on'>): Transaction {
  return {
    id: uuid(99),
    user_id: uuid(1),
    account_id: uuid(10),
    destination_account_id: null,
    category_id: null,
    savings_goal_id: null,
    recurring_expense_id: null,
    receivable_id: null,
    note: null,
    tags: [],
    is_monthly_salary: false,
    created_at: '2026-12-10T00:00:00.000Z',
    updated_at: '2026-12-10T00:00:00.000Z',
    ...input,
  };
}

function makeSnapshot(input: {
  accounts?: Account[];
  categories?: Category[];
  savings_goals?: SavingsGoal[];
  recurring_expenses?: RecurringExpense[];
  receivables?: Receivable[];
  transactions?: Transaction[];
}): FinanceSnapshot {
  return {
    profile: makeProfile(),
    accounts: input.accounts ?? [],
    categories: input.categories ?? [],
    savings_goals: input.savings_goals ?? [],
    recurring_expenses: input.recurring_expenses ?? [],
    quick_shortcuts: [],
    receivables: input.receivables ?? [],
    transactions: input.transactions ?? [],
  };
}

/** Divide el CSV en filas (sin BOM) y una fila en celdas. */
function parseRows(csv: string): string[][] {
  return csv
    .split('\r\n')
    .filter(Boolean)
    .map((line) => line.replace(/^\uFEFF/, '').split(';'));
}

describe('exportTransactionsCsv (CSV legible)', () => {
  it('exporta encabezados en español con BOM UTF-8 y delimitador ;', () => {
    const csv = exportTransactionsCsv(makeSnapshot({}));
    expect(csv.startsWith('\uFEFF')).toBe(true);
    const header = csv.slice(1).split('\r\n')[0];
    expect(header).toBe('Fecha;Tipo;Monto (₲);Detalle;Categoría;Cuenta;Cuenta destino;Etiquetas;¿Salario mensual?');
  });

  it('no incluye ningún UUID en el contenido', () => {
    const csv = exportTransactionsCsv(makeSnapshot({
      accounts: [account(10, 'Efectivo')],
      categories: [category(20, 'Ocio')],
      transactions: [tx({ type: 'expense', amount: 10_000, occurred_on: '2026-12-28', category_id: uuid(20) })],
    }));
    expect(csv).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}/i);
  });

  it('resuelve nombres de cuenta y categoría y formatea el monto en es-PY', () => {
    const csv = exportTransactionsCsv(makeSnapshot({
      accounts: [account(10, 'Efectivo'), account(11, 'Banco Ueno')],
      categories: [category(20, 'Ocio'), category(21, 'Sueldo', 'income')],
      transactions: [tx({
        type: 'expense', amount: 42_480, occurred_on: '2026-12-28', account_id: uuid(11),
        category_id: uuid(20), note: 'HBO', tags: ['max'],
      })],
    }));
    const cells = parseRows(csv)[1];
    expect(cells).toEqual(['2026-12-28', 'Gasto', '42.480', 'HBO', 'Ocio', 'Banco Ueno', '', 'max', '']);
  });

  it('redacta transferencias con origen y destino', () => {
    const csv = exportTransactionsCsv(makeSnapshot({
      accounts: [account(10, 'Efectivo'), account(11, 'Banco Ueno')],
      transactions: [tx({
        type: 'transfer', amount: 25_000, occurred_on: '2026-12-25',
        account_id: uuid(11), destination_account_id: uuid(10),
      })],
    }));
    const cells = parseRows(csv)[1];
    expect(cells).toEqual(['2026-12-25', 'Transferencia', '25.000', 'De Banco Ueno a Efectivo', '', 'Banco Ueno', 'Efectivo', '', '']);
  });

  it('redacta aporte a meta con el título de la meta', () => {
    const csv = exportTransactionsCsv(makeSnapshot({
      accounts: [account(10, 'Efectivo')],
      savings_goals: [goal(30, 'Vacaciones')],
      transactions: [tx({
        type: 'savings_contribution', amount: 50_000, occurred_on: '2026-12-20',
        savings_goal_id: uuid(30), note: 'Diciembre',
      })],
    }));
    const cells = parseRows(csv)[1];
    expect(cells).toEqual(['2026-12-20', 'Aporte a meta', '50.000', 'Aporte a «Vacaciones» — Diciembre', '', 'Efectivo', '', '', '']);
  });

  it('redacta préstamos y cobros con el nombre del deudor', () => {
    const csv = exportTransactionsCsv(makeSnapshot({
      accounts: [account(10, 'Efectivo')],
      receivables: [receivable(40, 'Gustavo', 'Fiesta de fin de año')],
      transactions: [
        tx({ type: 'receivable_outflow', amount: 36_000, occurred_on: '2026-12-17', receivable_id: uuid(40) }),
        tx({ type: 'receivable_repayment', amount: 10_000, occurred_on: '2026-12-22', receivable_id: uuid(40) }),
      ],
    }));
    const rows = parseRows(csv);
    expect(rows[1]).toEqual(['2026-12-22', 'Cobro de préstamo', '10.000', 'Cobro de Gustavo — Fiesta de fin de año', '', 'Efectivo', '', '', '']);
    expect(rows[2]).toEqual(['2026-12-17', 'Préstamo otorgado', '36.000', 'Préstamo a Gustavo — Fiesta de fin de año', '', 'Efectivo', '', '', '']);
  });

  it('resuelve el gasto recurrente vinculado a su título', () => {
    const csv = exportTransactionsCsv(makeSnapshot({
      recurring_expenses: [recurringExpense(50, 'Internet')],
      transactions: [tx({
        type: 'expense', amount: 150_000, occurred_on: '2026-12-05',
        recurring_expense_id: uuid(50), note: 'Pagado con QR',
      })],
    }));
    const cells = parseRows(csv)[1];
    expect(cells![3]).toBe('Internet — Pagado con QR');
  });

  it('usa valores de reserva cuando la entidad vinculada ya no existe', () => {
    const csv = exportTransactionsCsv(makeSnapshot({
      transactions: [
        tx({ type: 'expense', amount: 5_000, occurred_on: '2026-12-14', account_id: uuid(77), category_id: uuid(88) }),
        tx({ type: 'savings_contribution', amount: 1_000, occurred_on: '2026-12-14', savings_goal_id: uuid(88) }),
        tx({ type: 'receivable_outflow', amount: 2_000, occurred_on: '2026-12-14', receivable_id: uuid(88) }),
      ],
    }));
    const rows = parseRows(csv);
    expect(rows[1]![5]).toBe('Billetera eliminada');
    expect(rows[1]![4]).toBe('Categoría eliminada');
    expect(rows[2]![3]).toBe('Aporte a «Meta eliminada»');
    expect(rows[3]![3]).toBe('Préstamo eliminado');
  });

  it('marca el salario mensual solo en ingresos (Sí/No) y deja vacío el resto', () => {
    const csv = exportTransactionsCsv(makeSnapshot({
      transactions: [
        tx({ type: 'income', amount: 835_295, occurred_on: '2026-12-03', is_monthly_salary: true }),
        tx({ type: 'income', amount: 40_000, occurred_on: '2026-12-17', is_monthly_salary: false }),
        tx({ type: 'expense', amount: 1_000, occurred_on: '2026-12-18', is_monthly_salary: false }),
      ],
    }));
    const rows = parseRows(csv);
    expect(rows[1]![8]).toBe('');
    expect(rows[2]![8]).toBe('No');
    expect(rows[3]![8]).toBe('Sí');
  });

  it('ordena de más nuevo a más viejo (fecha y hora de registro)', () => {
    const csv = exportTransactionsCsv(makeSnapshot({
      transactions: [
        tx({ type: 'expense', amount: 1_000, occurred_on: '2026-12-20', created_at: '2026-12-20T10:00:00.000Z' }),
        tx({ type: 'expense', amount: 2_000, occurred_on: '2026-12-25', created_at: '2026-12-25T10:00:00.000Z' }),
      ],
    }));
    const rows = parseRows(csv);
    expect(rows[1]![0]).toBe('2026-12-25');
    expect(rows[2]![0]).toBe('2026-12-20');
  });

  it('cita celdas con separador y neutraliza fórmulas', () => {
    const csv = exportTransactionsCsv(makeSnapshot({
      transactions: [tx({
        type: 'expense', amount: 1_000, occurred_on: '2026-12-07',
        note: '=SUM(A1:A5)', tags: ['a;b'],
      })],
    }));
    expect(csv).toContain("'=SUM(A1:A5)");
    expect(csv).toContain('"a;b"');
  });
});
