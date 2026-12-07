import { describe, expect, it } from 'vitest';
import { FinancialDocumentSchema } from '../schemas.ts';
import { buildDocumentStoragePath } from '../fileValidation.ts';

const USER = '3af85c5c-5755-4dff-8252-2208beb63359';
const DOC = '6198ace5-7e05-4e18-bcb7-65fc2bca3e6b';

function baseRow(storagePath: string) {
  return {
    id: DOC,
    user_id: USER,
    transaction_id: null,
    doc_type: 'invoice' as const,
    title: 'Factura',
    issuer_name: null,
    issuer_ruc: null,
    document_date: '2026-12-05',
    total_amount: 150000,
    iva_10_amount: 13636,
    iva_5_amount: null,
    storage_path: storagePath,
    file_name: 'factura.png',
    mime_type: 'image/png' as const,
    file_size_bytes: 70,
    sha256_hex: 'a'.repeat(64),
    notes: null,
    created_at: '2026-12-05T00:00:00.000Z',
    updated_at: '2026-12-05T00:00:00.000Z',
  };
}

describe('FinancialDocumentSchema.storage_path', () => {
  it('acepta la ruta que genera buildDocumentStoragePath para cada formato', () => {
    for (const mime of ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'] as const) {
      const path = buildDocumentStoragePath(USER, DOC, mime, '2026-12-05');
      expect(FinancialDocumentSchema.safeParse(baseRow(path)).success).toBe(true);
    }
  });

  it('rechaza meses sin dos digitos y rutas fuera de la carpeta del usuario', () => {
    expect(FinancialDocumentSchema.safeParse(baseRow(USER + '/2026-1/' + DOC + '.png')).success).toBe(false);
    expect(FinancialDocumentSchema.safeParse(baseRow('../otro/2026-12/' + DOC + '.png')).success).toBe(false);
  });

  it('rechaza extensiones no permitidas y hashes invalidos', () => {
    expect(FinancialDocumentSchema.safeParse(baseRow(USER + '/2026-12/' + DOC + '.gif')).success).toBe(false);
    expect(FinancialDocumentSchema.safeParse({ ...baseRow(USER + '/2026-12/' + DOC + '.png'), sha256_hex: 'zz' }).success).toBe(false);
  });
});
