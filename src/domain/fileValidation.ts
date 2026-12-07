/**
 * Validacion de comprobantes en el dominio puro: firma binaria (magic bytes),
 * limite de tamano y convencion de ruta en Storage.
 * No confia en el nombre ni en el MIME declarado por el navegador.
 */
import type {
  AllowedDocumentMime, DocumentTotals, FinancialDocument, IsoDate, MonthKey, Pyg, Uuid,
} from './types.ts';

/** 5 MB: mismo limite que el trigger de documents y la politica de Storage. */
export const MAX_DOCUMENT_BYTES = 5 * 1024 * 1024;

export const ALLOWED_DOCUMENT_MIME: readonly AllowedDocumentMime[] = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
];

export type DocumentExtension = 'pdf' | 'jpg' | 'png' | 'webp';

export interface DetectedDocumentType {
  mime_type: AllowedDocumentMime;
  extension: DocumentExtension;
}

const EXTENSION_BY_MIME: Record<AllowedDocumentMime, DocumentExtension> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46]; // %PDF
const JPEG_MAGIC = [0xff, 0xd8, 0xff];
const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const RIFF_MAGIC = [0x52, 0x49, 0x46, 0x46]; // RIFF
const WEBP_MAGIC = [0x57, 0x45, 0x42, 0x50]; // WEBP

function startsWith(bytes: Uint8Array, magic: readonly number[], offset = 0): boolean {
  if (bytes.length < offset + magic.length) return false;
  for (let i = 0; i < magic.length; i++) {
    if (bytes[offset + i] !== magic[i]) return false;
  }
  return true;
}

/**
 * Detecta el tipo real por firma binaria. Devuelve null para cualquier cosa
 * que no sea PDF, JPEG, PNG o WebP (incluye ejecutables renombrados).
 */
export function inspectFileSignature(bytes: Uint8Array): DetectedDocumentType | null {
  if (startsWith(bytes, PDF_MAGIC)) return { mime_type: 'application/pdf', extension: 'pdf' };
  if (startsWith(bytes, JPEG_MAGIC)) return { mime_type: 'image/jpeg', extension: 'jpg' };
  if (startsWith(bytes, PNG_MAGIC)) return { mime_type: 'image/png', extension: 'png' };
  if (startsWith(bytes, RIFF_MAGIC) && startsWith(bytes, WEBP_MAGIC, 8)) {
    return { mime_type: 'image/webp', extension: 'webp' };
  }
  return null;
}

export function isAllowedDocumentSize(bytes: number): boolean {
  return Number.isFinite(bytes) && Number.isInteger(bytes) && bytes >= 1 && bytes <= MAX_DOCUMENT_BYTES;
}

export function documentExtensionFor(mime: AllowedDocumentMime): DocumentExtension {
  return EXTENSION_BY_MIME[mime];
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

/**
 * Ruta canonica: <userId>/<YYYY-MM>/<docId>.<ext>.
 * La carpeta raiz es el user_id, que es lo que valida la politica de Storage.
 */
export function buildDocumentStoragePath(
  userId: Uuid,
  docId: Uuid,
  mime: AllowedDocumentMime,
  documentDate: IsoDate,
): string {
  if (!UUID_RE.test(userId)) throw new Error('userId invalido para la ruta del comprobante.');
  if (!UUID_RE.test(docId)) throw new Error('docId invalido para la ruta del comprobante.');
  const month = documentDate.slice(0, 7);
  if (!MONTH_RE.test(month)) throw new Error('Fecha invalida para la ruta del comprobante.');
  return userId + '/' + month + '/' + docId + '.' + documentExtensionFor(mime);
}

export type DocumentTotalsInput = Pick<
  FinancialDocument,
  'document_date' | 'total_amount' | 'iva_10_amount' | 'iva_5_amount'
>;

/** Cantidad, total y IVA 10/5 de un mes (YYYY-MM); sin mes, de todo el historial. */
export function computeDocumentTotals(
  documents: readonly DocumentTotalsInput[],
  month?: MonthKey,
): DocumentTotals {
  let count = 0;
  let total: Pyg = 0;
  let iva10: Pyg = 0;
  let iva5: Pyg = 0;

  for (const doc of documents) {
    if (month !== undefined && doc.document_date.slice(0, 7) !== month) continue;
    count += 1;
    total += doc.total_amount ?? 0;
    iva10 += doc.iva_10_amount ?? 0;
    iva5 += doc.iva_5_amount ?? 0;
  }

  return { count, total, iva_10: iva10, iva_5: iva5 };
}

/** Etiqueta breve y legible para la UI (no se usa en calculos). */
export function formatDocumentSize(bytes: number): string {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(0) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}
