import {
  ALLOWED_DOCUMENT_MIME,
  MAX_DOCUMENT_BYTES,
  buildDocumentStoragePath,
  computeDocumentTotals,
  documentExtensionFor,
  formatDocumentSize,
  inspectFileSignature,
  isAllowedDocumentSize,
} from '../fileValidation.ts';

function bytes(...values: number[]): Uint8Array {
  return new Uint8Array(values);
}

const PDF = bytes(0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37);
const JPEG = bytes(0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46);
const PNG = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00);
const WEBP = bytes(0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50);

const USER_ID = '11111111-1111-4111-8111-111111111111';
const DOC_ID = '22222222-2222-4222-8222-222222222222';

describe('inspectFileSignature', () => {
  it('detecta PDF por su firma %PDF', () => {
    expect(inspectFileSignature(PDF)).toEqual({ mime_type: 'application/pdf', extension: 'pdf' });
  });

  it('detecta JPEG por FF D8 FF', () => {
    expect(inspectFileSignature(JPEG)).toEqual({ mime_type: 'image/jpeg', extension: 'jpg' });
  });

  it('detecta PNG por su firma de 8 bytes', () => {
    expect(inspectFileSignature(PNG)).toEqual({ mime_type: 'image/png', extension: 'png' });
  });

  it('detecta WebP solo si RIFF y WEBP coinciden', () => {
    expect(inspectFileSignature(WEBP)).toEqual({ mime_type: 'image/webp', extension: 'webp' });
    const riffOnly = bytes(0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x41, 0x56, 0x49, 0x20);
    expect(inspectFileSignature(riffOnly)).toBeNull();
  });

  it('rechaza ejecutables y archivos renombrados', () => {
    expect(inspectFileSignature(bytes(0x4d, 0x5a, 0x90, 0x00))).toBeNull(); // MZ .exe
    expect(inspectFileSignature(bytes(0x7f, 0x45, 0x4c, 0x46))).toBeNull(); // ELF
    expect(inspectFileSignature(bytes(0x50, 0x4b, 0x03, 0x04))).toBeNull(); // ZIP/docx
    expect(inspectFileSignature(bytes(0x3c, 0x68, 0x74, 0x6d, 0x6c))).toBeNull(); // HTML
    expect(inspectFileSignature(bytes())).toBeNull();
  });

  it('no acepta firmas truncadas', () => {
    expect(inspectFileSignature(bytes(0x25, 0x50))).toBeNull();
    expect(inspectFileSignature(bytes(0xff, 0xd8))).toBeNull();
    expect(inspectFileSignature(bytes(0x89, 0x50, 0x4e, 0x47))).toBeNull();
    expect(inspectFileSignature(bytes(0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0))).toBeNull();
  });
});

describe('limite de tamano', () => {
  it('acepta de 1 byte a 5 MB', () => {
    expect(isAllowedDocumentSize(1)).toBe(true);
    expect(isAllowedDocumentSize(MAX_DOCUMENT_BYTES)).toBe(true);
  });

  it('rechaza vacio, mayor a 5 MB y valores no enteros', () => {
    expect(isAllowedDocumentSize(0)).toBe(false);
    expect(isAllowedDocumentSize(MAX_DOCUMENT_BYTES + 1)).toBe(false);
    expect(isAllowedDocumentSize(1.5)).toBe(false);
    expect(isAllowedDocumentSize(Number.NaN)).toBe(false);
  });

  it('el limite es exactamente 5 MB', () => {
    expect(MAX_DOCUMENT_BYTES).toBe(5 * 1024 * 1024);
  });
});

describe('documentExtensionFor', () => {
  it('mapea cada MIME permitido a su extension', () => {
    expect(documentExtensionFor('application/pdf')).toBe('pdf');
    expect(documentExtensionFor('image/jpeg')).toBe('jpg');
    expect(documentExtensionFor('image/png')).toBe('png');
    expect(documentExtensionFor('image/webp')).toBe('webp');
    expect(ALLOWED_DOCUMENT_MIME).toHaveLength(4);
  });
});

describe('buildDocumentStoragePath', () => {
  it('usa <userId>/<YYYY-MM>/<docId>.<ext>', () => {
    expect(buildDocumentStoragePath(USER_ID, DOC_ID, 'application/pdf', '2026-12-18'))
      .toBe(USER_ID + '/2026-12/' + DOC_ID + '.pdf');
    expect(buildDocumentStoragePath(USER_ID, DOC_ID, 'image/webp', '2027-04-30'))
      .toBe(USER_ID + '/2027-04/' + DOC_ID + '.webp');
  });

  it('la raiz de la ruta es el user_id (politica de Storage)', () => {
    const path = buildDocumentStoragePath(USER_ID, DOC_ID, 'image/jpeg', '2026-01-05');
    expect(path.startsWith(USER_ID + '/')).toBe(true);
  });

  it('rechaza ids con traversal o formato invalido', () => {
    expect(() => buildDocumentStoragePath('../otro', DOC_ID, 'application/pdf', '2026-12-18')).toThrow();
    expect(() => buildDocumentStoragePath(USER_ID, DOC_ID + '/../x', 'application/pdf', '2026-12-18')).toThrow();
    expect(() => buildDocumentStoragePath('', DOC_ID, 'application/pdf', '2026-12-18')).toThrow();
  });

  it('rechaza fechas fuera de YYYY-MM', () => {
    expect(() => buildDocumentStoragePath(USER_ID, DOC_ID, 'application/pdf', '2026-13-01')).toThrow();
    expect(() => buildDocumentStoragePath(USER_ID, DOC_ID, 'application/pdf', '2026-1-01')).toThrow();
    expect(() => buildDocumentStoragePath(USER_ID, DOC_ID, 'application/pdf', '')).toThrow();
  });
});

describe('computeDocumentTotals', () => {
  const docs = [
    { document_date: '2026-12-02', total_amount: 100000, iva_10_amount: 90909, iva_5_amount: null },
    { document_date: '2026-12-20', total_amount: 55000, iva_10_amount: null, iva_5_amount: 26190 },
    { document_date: '2026-11-30', total_amount: 70000, iva_10_amount: 63636, iva_5_amount: null },
    { document_date: '2027-01-02', total_amount: null, iva_10_amount: 10000, iva_5_amount: null },
  ];

  it('suma cantidad, total e IVA del mes pedido', () => {
    expect(computeDocumentTotals(docs, '2026-12')).toEqual({
      count: 2, total: 155000, iva_10: 90909, iva_5: 26190,
    });
  });

  it('sin mes suma todo el historial y trata null como cero', () => {
    expect(computeDocumentTotals(docs)).toEqual({
      count: 4, total: 225000, iva_10: 164545, iva_5: 26190,
    });
  });

  it('devuelve ceros para un mes sin comprobantes', () => {
    expect(computeDocumentTotals(docs, '2025-01')).toEqual({ count: 0, total: 0, iva_10: 0, iva_5: 0 });
  });
});

describe('formatDocumentSize', () => {
  it('muestra B, KB y MB', () => {
    expect(formatDocumentSize(900)).toBe('900 B');
    expect(formatDocumentSize(2048)).toBe('2 KB');
    expect(formatDocumentSize(5 * 1024 * 1024)).toBe('5.0 MB');
  });
});
