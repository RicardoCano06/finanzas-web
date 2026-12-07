import { describe, it, expect } from 'vitest';
import { parseSmartEntry } from '../smartInput.ts';
import type { Account, Category } from '../types.ts';

const U1 = '00000000-0000-4000-8000-000000000001';
const U2 = '00000000-0000-4000-8000-000000000002';
const A_BANK = '00000000-0000-4000-8000-0000000000a1';
const A_CASH = '00000000-0000-4000-8000-0000000000a2';
const C_COMIDA = '00000000-0000-4000-8000-0000000000c1';
const C_EXTRA = '00000000-0000-4000-8000-0000000000c2';
const C_GYM = '00000000-0000-4000-8000-0000000000c3';

const categories: Category[] = [
  { id: C_COMIDA, user_id: U1, name: 'Comida', kind: 'expense', icon: 'utensils', color: '#f59e0b', sort_order: 1, is_archived: false, created_at: '2026-01-01T00:00:00Z' },
  { id: C_EXTRA, user_id: U1, name: 'Ingreso Extra', kind: 'income', icon: 'plus-circle', color: '#34d399', sort_order: 2, is_archived: false, created_at: '2026-01-01T00:00:00Z' },
  { id: C_GYM, user_id: U1, name: 'Gym / Salud', kind: 'expense', icon: 'dumbbell', color: '#14b8a6', sort_order: 3, is_archived: false, created_at: '2026-01-01T00:00:00Z' },
];

const accounts: Account[] = [
  { id: A_BANK, user_id: U2, name: 'Banco / QR', kind: 'bank_qr', initial_balance: 0, icon: 'landmark', color: '#10b981', sort_order: 1, is_archived: false, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' },
  { id: A_CASH, user_id: U2, name: 'Efectivo', kind: 'cash', initial_balance: 0, icon: 'banknote', color: '#f59e0b', sort_order: 2, is_archived: false, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' },
];

describe('parseSmartEntry', () => {
  it('"28k almuerzo qr #oficina"', () => {
    const r = parseSmartEntry('28k almuerzo qr #oficina', categories, accounts);
    expect(r.amount).toBe(28000);
    expect(r.accountKind).toBe('bank_qr');
    expect(r.accountId).toBe(A_BANK);
    expect(r.tags).toEqual(['oficina']);
    expect(r.note).toContain('almuerzo');
  });

  it('"1.5m ingreso extra banco"', () => {
    const r = parseSmartEntry('1.5m ingreso extra banco', categories, accounts);
    expect(r.amount).toBe(1500000);
    expect(r.accountKind).toBe('bank_qr');
    expect(r.categoryId).toBe(C_EXTRA);
    expect(r.type).toBe('income');
  });

  it('miles con punto sin sufijo', () => {
    expect(parseSmartEntry('28.000 almuerzo', categories, accounts).amount).toBe(28000);
    expect(parseSmartEntry('1.500 comida', categories, accounts).amount).toBe(1500);
  });

  it('k, m y mil', () => {
    expect(parseSmartEntry('28k', categories, accounts).amount).toBe(28000);
    expect(parseSmartEntry('28mil', categories, accounts).amount).toBe(28000);
    expect(parseSmartEntry('28 mil', categories, accounts).amount).toBe(28000);
    expect(parseSmartEntry('1.5m', categories, accounts).amount).toBe(1500000);
    expect(parseSmartEntry('2M', categories, accounts).amount).toBe(2000000);
  });

  it('detecta efectivo/cash', () => {
    expect(parseSmartEntry('5000 comida efectivo', categories, accounts).accountKind).toBe('cash');
    expect(parseSmartEntry('5000 comida cash', categories, accounts).accountKind).toBe('cash');
    expect(parseSmartEntry('5000 comida cash', categories, accounts).accountId).toBe(A_CASH);
  });

  it('transf/qr/banco -> banco QR', () => {
    expect(parseSmartEntry('5000 qr', categories, accounts).accountKind).toBe('bank_qr');
    expect(parseSmartEntry('5000 banco', categories, accounts).accountKind).toBe('bank_qr');
    expect(parseSmartEntry('5000 transf', categories, accounts).accountKind).toBe('bank_qr');
  });

  it('empareja categoría sin acentos', () => {
    const r = parseSmartEntry('1000 gym', categories, accounts);
    expect(r.categoryId).toBe(C_GYM); // 'Gym / Salud' contiene 'gym'
  });

  it('tags en minúsculas', () => {
    const r = parseSmartEntry('1000 comida #Oficina #VIAJE', categories, accounts);
    expect(r.tags).toEqual(['oficina', 'viaje']);
  });
});
