import type { DocumentType } from '../domain/types.ts';
import { formatDatePY } from '../domain/formatters.ts';

export const DOCUMENT_TYPE_LABELS: Record<DocumentType, string> = {
  pay_stub: 'Liquidación de sueldo',
  invoice: 'Factura',
  receipt: 'Recibo',
  other: 'Otro',
};

export const DOCUMENT_TYPE_OPTIONS = (Object.keys(DOCUMENT_TYPE_LABELS) as DocumentType[])
  .map((value) => ({ value, label: DOCUMENT_TYPE_LABELS[value] }));

export function documentTypeLabel(type: DocumentType): string {
  return DOCUMENT_TYPE_LABELS[type];
}

/** Fecha de comprobante en formato paraguayo, sin corrimiento de zona horaria. */
export function formatDocumentDate(iso: string): string {
  return formatDatePY(iso);
}
