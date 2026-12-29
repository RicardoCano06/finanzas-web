import { describe, expect, it } from 'vitest';
import {
  escapeCsvCell,
  sanitizeFileName,
  sanitizeMultilineText,
  sanitizePlainText,
  sanitizeTag,
  sanitizeTags,
} from '../sanitize.ts';
import { exportTransactionsCsv } from '../backup.ts';
import type { Transaction } from '../types.ts';
import {
  AccountInputSchema,
  CategoryInputSchema,
  DocumentMetadataUpdateInputSchema,
  NewFinancialDocumentSchema,
  NewTransactionSchema,
  ProfileSchema,
  ProfileUpdateInputSchema,
  RecurringExpenseInputSchema,
  SavingsGoalInputSchema,
} from '../schemas.ts';

const UUID = '00000000-0000-4000-8000-000000000001';

describe('sanitizePlainText', () => {
  it('elimina bytes nulos, ancho cero, BOM y controles bidireccionales', () => {
    expect(sanitizePlainText('a\u0000b\u200Bc\uFEFFd\u202Ee', 100)).toBe('abcde');
    expect(sanitizePlainText('\u001F\u007Fvisible', 100)).toBe('visible');
  });

  it('colapsa espacios y saltos de línea, recorta extremos y aplica el tope', () => {
    expect(sanitizePlainText('  hola \n\t mundo  ', 100)).toBe('hola mundo');
    expect(sanitizePlainText('hola\nmundo', 100)).toBe('hola mundo');
    expect(sanitizePlainText('hola\tmundo', 100)).toBe('hola mundo');
    expect(sanitizePlainText('a'.repeat(70), 60)).toHaveLength(60);
    expect(sanitizePlainText('  \u200B  ', 60)).toBe('');
  });
});

describe('sanitizeMultilineText', () => {
  it('normaliza CRLF y CR, y conserva saltos de línea y tabulaciones', () => {
    expect(sanitizeMultilineText('uno\r\ndos\rtres\n\tcuatro', 100)).toBe('uno\ndos\ntres\n\tcuatro');
  });

  it('elimina controles, invisibles y bidi sin perder los \n legítimos', () => {
    expect(sanitizeMultilineText('a\u0000b\u200Bc\u202Ed\u0007\nfin', 100)).toBe('abcd\nfin');
    expect(sanitizeMultilineText('  línea 1\nlínea 2  ', 100)).toBe('línea 1\nlínea 2');
  });

  it('recorta al máximo indicado', () => {
    expect(sanitizeMultilineText('x'.repeat(300), 240)).toHaveLength(240);
  });
});

describe('sanitizeTag y sanitizeTags', () => {
  it('quita los prefijos # y limita cada etiqueta a 24 caracteres', () => {
    expect(sanitizeTag('### oficina')).toBe('oficina');
    expect(sanitizeTag('# ' + 'a'.repeat(40))).toHaveLength(24);
    expect(sanitizeTag('  \u200B  ')).toBe('');
  });

  it('descarta vacías, deduplica sin distinguir mayúsculas y conserva la primera', () => {
    expect(sanitizeTags(['#Food', 'food', '  ', '##Viaje', 'FOOD', '#viaje'])).toEqual(['Food', 'Viaje']);
  });

  it('limita el arreglo a 10 elementos', () => {
    const tags = Array.from({ length: 12 }, (_, i) => 'tag' + i);
    expect(sanitizeTags(tags)).toHaveLength(10);
    expect(sanitizeTags(tags, 3)).toEqual(['tag0', 'tag1', 'tag2']);
  });
});

describe('sanitizeFileName', () => {
  it('neutraliza el control bidi usado para suplantar la extensión', () => {
    expect(sanitizeFileName('factura\u202Egpj.pdf')).toBe('facturagpj.pdf');
  });

  it('elimina separadores de ruta y controles', () => {
    expect(sanitizeFileName('../../etc/passwd')).toBe('....etcpasswd');
    expect(sanitizeFileName('..\\..\\windows\\system32')).toBe('....windowssystem32');
    expect(sanitizeFileName('factura\u0000.pdf')).toBe('factura.pdf');
  });

  it('devuelve comprobante cuando no queda texto visible y respeta el tope', () => {
    expect(sanitizeFileName('   \u200B  ')).toBe('comprobante');
    expect(sanitizeFileName('a'.repeat(400))).toHaveLength(180);
  });
});

describe('escapeCsvCell', () => {
  it('neutraliza fórmulas al inicio de la celda', () => {
    expect(escapeCsvCell('=SUM(A1:A5)')).toBe("'=SUM(A1:A5)");
    expect(escapeCsvCell('+cmd')).toBe("'+cmd");
    expect(escapeCsvCell('-10+20')).toBe("'-10+20");
    expect(escapeCsvCell('@HYPERLINK("http://ejemplo")')).toBe(`"'@HYPERLINK(""http://ejemplo"")"`);
    expect(escapeCsvCell('  =SUM(A1)')).toBe("'  =SUM(A1)");
    expect(escapeCsvCell('\tcmd')).toBe("'\tcmd");
  });

  it('entrecomilla comas, puntos y coma, comillas y saltos de línea', () => {
    expect(escapeCsvCell('hola, mundo')).toBe('"hola, mundo"');
    expect(escapeCsvCell('uno; dos')).toBe('"uno; dos"');
    expect(escapeCsvCell('dice "hola"')).toBe('"dice ""hola"""');
    expect(escapeCsvCell('línea 1\nlínea 2')).toBe('"línea 1\nlínea 2"');
  });

  it('convierte nulos en vacío y elimina bytes nulos', () => {
    expect(escapeCsvCell(null)).toBe('');
    expect(escapeCsvCell(undefined)).toBe('');
    expect(escapeCsvCell('a\u0000b')).toBe('ab');
    expect(escapeCsvCell(42)).toBe('42');
    expect(escapeCsvCell(false)).toBe('false');
  });

  it('no antepone apóstrofo a números negativos, pero sí a texto con signo', () => {
    expect(escapeCsvCell(-50000)).toBe('-50000');
    expect(escapeCsvCell(-0.5)).toBe('-0.5');
    expect(escapeCsvCell('-50000')).toBe("'-50000");
  });

  it('exporta NaN e Infinity como celda vacía', () => {
    expect(escapeCsvCell(Number.NaN)).toBe('');
    expect(escapeCsvCell(Number.POSITIVE_INFINITY)).toBe('');
    expect(escapeCsvCell(Number.NEGATIVE_INFINITY)).toBe('');
  });
});

describe('exportTransactionsCsv', () => {
  it('neutraliza fórmulas también en la exportación real de movimientos', () => {
    const tx = {
      id: UUID,
      user_id: UUID,
      type: 'expense',
      amount: 1000,
      occurred_on: '2026-12-07',
      account_id: UUID,
      destination_account_id: null,
      category_id: null,
      savings_goal_id: null,
      recurring_expense_id: null,
      receivable_id: null,
      note: '=SUM(A1:A5)',
      tags: ['@cmd'],
      is_monthly_salary: false,
      created_at: '2026-12-07T00:00:00.000Z',
      updated_at: '2026-12-07T00:00:00.000Z',
    } satisfies Transaction;
    const csv = exportTransactionsCsv({
      profile: {
        id: UUID, display_name: 'X', default_monthly_income: 0, default_monthly_savings: 0,
        ant_expense_threshold: 0, tracking_start_month: '2026-01-01', role: 'admin',
        onboarding_completed: true, pink_mode: false, created_at: tx.created_at, updated_at: tx.updated_at,
      },
      accounts: [], categories: [], savings_goals: [], recurring_expenses: [],
      quick_shortcuts: [], receivables: [], transactions: [tx],
    });
    expect(csv).toContain("'=SUM(A1:A5)");
    expect(csv).toContain("'@cmd");
  });
});

describe('esquemas Zod con texto saneado', () => {
  it('ProfileSchema tolera respaldos viejos sin pink_mode y por defecto es false', () => {
    const legacy = {
      id: UUID, display_name: 'X', default_monthly_income: 0, default_monthly_savings: 0,
      ant_expense_threshold: 0, tracking_start_month: '2026-01-01', role: 'admin',
      onboarding_completed: true, created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-01-01T00:00:00.000Z',
    };
    const parsed = ProfileSchema.parse(legacy);
    expect(parsed.pink_mode).toBe(false);
    const granted = ProfileSchema.parse({ ...legacy, pink_mode: true });
    expect(granted.pink_mode).toBe(true);
    // el parche de perfil nunca transporta pink_mode (Zod la elimina; la DB además lo bloquea)
    const patched = ProfileUpdateInputSchema.parse({ pink_mode: true, display_name: 'X' });
    expect('pink_mode' in patched).toBe(false);
  });

  it('rechazan nombres compuestos solo por espacios o invisibles', () => {
    const blank = '   \u200B  ';
    expect(AccountInputSchema.safeParse({ name: blank, kind: 'cash', initial_balance: 0, color: '#10b981' }).success).toBe(false);
    expect(CategoryInputSchema.safeParse({ name: blank, kind: 'expense', color: '#10b981' }).success).toBe(false);
    expect(SavingsGoalInputSchema.safeParse({ title: blank, target_amount: 1000 }).success).toBe(false);
    expect(RecurringExpenseInputSchema.safeParse({ title: blank, amount: 1000, due_day: 1, account_id: UUID, category_id: UUID }).success).toBe(false);
    expect(DocumentMetadataUpdateInputSchema.safeParse({ doc_type: 'invoice', title: blank, document_date: '2026-12-07' }).success).toBe(false);
  });

  it('sanean nota y etiquetas de un movimiento nuevo', () => {
    const parsed = NewTransactionSchema.parse({
      type: 'expense',
      amount: 1000,
      occurred_on: '2026-12-07',
      account_id: UUID,
      note: '  hola\u200B mundo  ',
      tags: ['#Food', 'food', '  ', '##Viaje'],
    });
    expect(parsed.note).toBe('hola mundo');
    expect(parsed.tags).toEqual(['Food', 'Viaje']);
  });

  it('limitan las etiquetas de un movimiento a 10', () => {
    const parsed = NewTransactionSchema.parse({
      type: 'expense',
      amount: 1000,
      occurred_on: '2026-12-07',
      account_id: UUID,
      tags: Array.from({ length: 12 }, (_, i) => 'tag' + i),
    });
    expect(parsed.tags).toHaveLength(10);
  });

  it('acepta RUC vacío y lo rechaza si el formato es inválido', () => {
    const base = { doc_type: 'invoice' as const, title: 'Factura', document_date: '2026-12-07' };
    expect(DocumentMetadataUpdateInputSchema.safeParse({ ...base, issuer_ruc: '' }).success).toBe(true);
    expect(DocumentMetadataUpdateInputSchema.safeParse({ ...base, issuer_ruc: '123' }).success).toBe(false);
    expect(DocumentMetadataUpdateInputSchema.safeParse({ ...base, issuer_ruc: '1234567-8' }).success).toBe(true);
  });

  it('sanea el nombre de archivo del comprobante', () => {
    const parsed = NewFinancialDocumentSchema.parse({
      doc_type: 'invoice',
      title: '  Factura  ',
      document_date: '2026-12-07',
    });
    expect(parsed.title).toBe('Factura');
    expect(sanitizeFileName('../../etc/passwd')).toBe('....etcpasswd');
  });
});
