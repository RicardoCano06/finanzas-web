/** Boveda privada de comprobantes: Supabase Storage + tabla documents con RLS. */
import { supabase } from '../supabaseClient.ts';
import { sanitizeFileName } from '../../domain/sanitize.ts';
import { isRateLimitError, mapDatabaseSecurityError } from '../../domain/rateLimitErrors.ts';
import { assertClientMutationAllowed, registerServerCooldown, runSingleFlight } from '../requestGuard.ts';
import type { DocumentMetadataUpdateInput, NewFinancialDocumentInput } from '../../domain/schemas.ts';
import { DocumentMetadataUpdateInputSchema, FinancialDocumentSchema, NewFinancialDocumentSchema } from '../../domain/schemas.ts';
import {
  buildDocumentStoragePath,
  inspectFileSignature,
  isAllowedDocumentSize,
} from '../../domain/fileValidation.ts';
import type { FinancialDocument, Uuid } from '../../domain/types.ts';

export const DOCUMENTS_BUCKET = 'financial-documents';

export interface UploadDocumentInput extends Omit<NewFinancialDocumentInput, 'transaction_id'> {
  transaction_id?: Uuid | null;
}

async function sha256Hex(buffer: Uint8Array): Promise<string> {
  // Copia a un ArrayBuffer propio: crypto.subtle no acepta un ArrayBufferLike del pool de JS.
  const bytes = new Uint8Array(buffer.byteLength);
  bytes.set(buffer);
  const digest = await crypto.subtle.digest('SHA-256', bytes.buffer);
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

function cleanFileName(name: string, extension: string): string {
  const base = sanitizeFileName(name, 180).replace(/[?%*:|<>"]/g, '_');
  return base === 'comprobante' ? 'comprobante.' + extension : base;
}

function storageError(action: string): Error {
  return new Error('No se pudo ' + action + ' el comprobante. Intentá de nuevo.');
}

export async function listDocuments(userId: Uuid): Promise<FinancialDocument[]> {
  const { data, error } = await supabase
    .from('documents')
    .select('*')
    .eq('user_id', userId)
    .order('document_date', { ascending: false })
    .order('created_at', { ascending: false });
  if (error) throw new Error('No se pudieron cargar los comprobantes. Intentá de nuevo.');
  return (data ?? []).map((row) => FinancialDocumentSchema.parse(row));
}

/**
 * Valida tamano y firma binaria, sube a Storage sin sobreescribir, inserta la
 * fila y revierte el archivo si el INSERT falla (o si el hash ya existe).
 */
export function uploadDocument(
  userId: Uuid,
  file: File,
  rawInput: UploadDocumentInput,
): Promise<FinancialDocument> {
  return runSingleFlight('doc:upload', async () => {
    assertClientMutationAllowed('upload');
    return uploadDocumentImpl(userId, file, rawInput);
  });
}

async function uploadDocumentImpl(
  userId: Uuid,
  file: File,
  rawInput: UploadDocumentInput,
): Promise<FinancialDocument> {
  const parsedInput = NewFinancialDocumentSchema.safeParse(rawInput);
  if (!parsedInput.success) throw new Error('Revisá los datos del comprobante.');
  const input = parsedInput.data;
  if (!isAllowedDocumentSize(file.size)) {
    throw new Error('El comprobante debe pesar entre 1 byte y 5 MB.');
  }

  const buffer = new Uint8Array(await file.arrayBuffer());
  if (buffer.byteLength !== file.size) throw new Error('No se pudo leer el archivo completo.');

  const detected = inspectFileSignature(buffer);
  if (!detected) {
    throw new Error('Formato no válido. Subí un PDF o una imagen JPG, PNG o WebP.');
  }

  const docId = crypto.randomUUID();
  const storagePath = buildDocumentStoragePath(userId, docId, detected.mime_type, input.document_date);
  const sha256 = await sha256Hex(buffer);
  const fileName = cleanFileName(file.name, detected.extension);

  const upload = await supabase.storage.from(DOCUMENTS_BUCKET).upload(storagePath, buffer, {
    contentType: detected.mime_type,
    cacheControl: '3600',
    upsert: false,
  });
  if (upload.error) {
    const securityMessage = mapDatabaseSecurityError(upload.error);
    if (securityMessage) {
      if (isRateLimitError(upload.error)) registerServerCooldown(15);
      throw new Error(securityMessage);
    }
    throw storageError('subir');
  }

  const row = {
    id: docId,
    user_id: userId,
    transaction_id: input.transaction_id ?? null,
    doc_type: input.doc_type,
    title: input.title.trim(),
    issuer_name: input.issuer_name?.trim() || null,
    issuer_ruc: input.issuer_ruc?.trim() || null,
    document_date: input.document_date,
    total_amount: input.total_amount ?? null,
    iva_10_amount: input.iva_10_amount ?? null,
    iva_5_amount: input.iva_5_amount ?? null,
    storage_path: storagePath,
    file_name: fileName,
    mime_type: detected.mime_type,
    file_size_bytes: file.size,
    sha256_hex: sha256,
    notes: input.notes?.trim() || null,
  };

  const { data, error } = await supabase.from('documents').insert(row).select('*').single();
  if (error) {
    // Rollback: nunca dejar un archivo huerfano en Storage.
    await supabase.storage.from(DOCUMENTS_BUCKET).remove([storagePath]);
    const securityMessage = mapDatabaseSecurityError(error);
    if (securityMessage) {
      if (isRateLimitError(error)) registerServerCooldown(15);
      throw new Error(securityMessage);
    }
    if (error.code === '23505') {
      throw new Error('Este comprobante ya fue cargado anteriormente.');
    }
    throw new Error('No se pudo guardar el comprobante. Intentá de nuevo.');
  }

  // Si el registro no valida, se revierte todo: ni fila huerfana ni archivo perdido.
  const parsed = FinancialDocumentSchema.safeParse(data);
  if (!parsed.success) {
    await supabase.storage.from(DOCUMENTS_BUCKET).remove([storagePath]);
    await supabase.from('documents').delete().eq('id', docId).eq('user_id', userId);
    throw new Error('El comprobante se subió, pero no se pudo completar el registro. Intentá de nuevo.');
  }
  return parsed.data;
}

export async function downloadDocument(doc: FinancialDocument): Promise<Blob> {
  const { data, error } = await supabase.storage.from(DOCUMENTS_BUCKET).download(doc.storage_path);
  if (error || !data) throw storageError('abrir');
  return data;
}

export function deleteDocument(userId: Uuid, doc: FinancialDocument): Promise<void> {
  return runSingleFlight('doc:delete:' + doc.id, async () => {
    assertClientMutationAllowed('default');
    return deleteDocumentImpl(userId, doc);
  });
}

async function deleteDocumentImpl(userId: Uuid, doc: FinancialDocument): Promise<void> {
  // Primero el archivo (privacidad), luego la fila.
  const removed = await supabase.storage.from(DOCUMENTS_BUCKET).remove([doc.storage_path]);
  if (removed.error) throw storageError('borrar');

  const { error } = await supabase.from('documents').delete().eq('id', doc.id).eq('user_id', userId);
  if (error) throw new Error('El archivo se borró, pero no se pudo quitar el registro. Intentá de nuevo.');
}

export function linkDocument(userId: Uuid, documentId: Uuid, transactionId: Uuid | null): Promise<FinancialDocument> {
  return runSingleFlight('doc:link:' + documentId, async () => {
    assertClientMutationAllowed('default');
    return linkDocumentImpl(userId, documentId, transactionId);
  });
}

async function linkDocumentImpl(userId: Uuid, documentId: Uuid, transactionId: Uuid | null): Promise<FinancialDocument> {
  const { data, error } = await supabase
    .from('documents')
    .update({ transaction_id: transactionId })
    .eq('id', documentId)
    .eq('user_id', userId)
    .select('*')
    .single();
  if (error) throw new Error('No se pudo vincular el comprobante. Intentá de nuevo.');
  return FinancialDocumentSchema.parse(data);
}

/** Corrige metadatos sin volver a subir el archivo ni tocar Storage. */
export function updateDocumentMetadata(
  userId: Uuid,
  documentId: Uuid,
  input: DocumentMetadataUpdateInput,
): Promise<FinancialDocument> {
  return runSingleFlight('doc:update:' + documentId, async () => {
    assertClientMutationAllowed('default');
    return updateDocumentMetadataImpl(userId, documentId, input);
  });
}

async function updateDocumentMetadataImpl(
  userId: Uuid,
  documentId: Uuid,
  input: DocumentMetadataUpdateInput,
): Promise<FinancialDocument> {
  const parsed = DocumentMetadataUpdateInputSchema.safeParse(input);
  if (!parsed.success) throw new Error('Revisá los datos del comprobante.');
  const value = parsed.data;
  const { data, error } = await supabase
    .from('documents')
    .update({
      doc_type: value.doc_type,
      title: value.title.trim(),
      issuer_name: value.issuer_name?.trim() || null,
      issuer_ruc: value.issuer_ruc?.trim() || null,
      document_date: value.document_date,
      total_amount: value.total_amount ?? null,
      iva_10_amount: value.iva_10_amount ?? null,
      iva_5_amount: value.iva_5_amount ?? null,
      transaction_id: value.transaction_id ?? null,
      notes: value.notes?.trim() || null,
    })
    .eq('id', documentId)
    .eq('user_id', userId)
    .select('*')
    .single();
  if (error) {
    if (error.code === '23503' || error.code === '23514') {
      throw new Error('El movimiento vinculado no pertenece a tu espacio. Elegí otro o dejalo sin vincular.');
    }
    throw new Error('No se pudieron guardar los datos del comprobante. Intentá de nuevo.');
  }
  return FinancialDocumentSchema.parse(data);
}
