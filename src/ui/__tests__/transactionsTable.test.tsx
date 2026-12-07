import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TransactionsTable } from '../components/TransactionsTable.tsx';
import { MonthPicker } from '../components/MonthPicker.tsx';
import type { Transaction } from '../../domain/types.ts';

const USER = '00000000-0000-4000-8000-000000000001';
const ACCOUNT = '00000000-0000-4000-8000-0000000000a1';

function transaction(index: number): Transaction {
  return {
    id: '00000000-0000-4000-8000-' + String(index + 100).padStart(12, '0'),
    user_id: USER,
    type: 'expense',
    amount: 10000 + index,
    occurred_on: '2026-12-01',
    account_id: ACCOUNT,
    destination_account_id: null,
    category_id: null,
    savings_goal_id: null,
    recurring_expense_id: null,
    receivable_id: null,
    note: 'Movimiento ' + index,
    tags: [],
    is_monthly_salary: false,
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-01T00:00:00Z',
  };
}

beforeEach(() => {
  const media = {
    matches: true,
    media: '',
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  };
  vi.stubGlobal('matchMedia', vi.fn(() => media));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('TransactionsTable', () => {
  it('pagina de a 50 filas y solo renderiza la variante de escritorio', () => {
    const rows = Array.from({ length: 60 }, (_, index) => transaction(index));
    render(<TransactionsTable transactions={rows} accounts={[]} categories={[]} privacy={false} />);

    expect(screen.getAllByRole('row')).toHaveLength(51);
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar 50 más' }));
    expect(screen.getAllByRole('row')).toHaveLength(61);
    expect(screen.queryByRole('button', { name: 'Mostrar 50 más' })).toBeNull();
  });
});

describe('MonthPicker', () => {
  it('muestra el mes en español y ofrece opciones es-PY', () => {
    render(<MonthPicker month="2026-12" onChange={() => undefined} />);
    expect(screen.getByText('Diciembre 2026', { selector: 'span' })).toBeTruthy();
    const select = screen.getByRole('combobox', { name: 'Seleccionar mes' }) as HTMLSelectElement;
    expect(select.value).toBe('2026-12');
    expect([...select.options].some((option) => option.textContent === 'Diciembre 2026')).toBe(true);
    expect([...select.options].some((option) => /December/.test(option.textContent ?? ''))).toBe(false);
  });

  it('incluye el mes seleccionado aunque quede fuera de la ventana móvil de meses', () => {
    render(<MonthPicker month="2019-01" onChange={() => undefined} />);
    const select = screen.getByRole('combobox', { name: 'Seleccionar mes' }) as HTMLSelectElement;
    expect(select.value).toBe('2019-01');
    expect([...select.options].some((option) => option.value === '2019-01' && option.textContent === 'Enero 2019')).toBe(true);
    expect(screen.getByText('Enero 2019', { selector: 'span' })).toBeTruthy();
  });
});
