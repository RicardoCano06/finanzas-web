/**
 * Traducción de errores de seguridad de PostgreSQL/PostgREST/Storage.
 *
 * Los triggers de límites lanzan mensajes con los prefijos RATE_LIMIT: y
 * QUOTA_EXCEEDED:. Supabase Storage rechaza tamaños o tipos con errores de
 * status 413/403. Esta capa pura convierte esos rechazos en mensajes es-PY
 * listos para mostrar en la UI, sin depender de Supabase ni del DOM.
 */

const RATE_LIMIT_PREFIX = 'RATE_LIMIT:';
const QUOTA_PREFIX = 'QUOTA_EXCEEDED:';

const RATE_LIMIT_FALLBACK = 'Estás cargando datos muy rápido. Esperá unos segundos e intentá de nuevo.';
const QUOTA_FALLBACK = 'Alcanzaste el límite máximo permitido para este recurso.';
const STORAGE_LIMIT_MESSAGE = 'El archivo supera el límite de 5 MB o tiene un formato no permitido.';

const TEXT_KEYS = ['message', 'details', 'hint', 'error_description', 'error', 'statusText'] as const;

interface ErrorRecord {
  [key: string]: unknown;
}

function asRecord(error: unknown): ErrorRecord | null {
  return error !== null && typeof error === 'object' ? error as ErrorRecord : null;
}

function textParts(error: unknown): string[] {
  if (typeof error === 'string') return error.trim() ? [error] : [];
  const record = asRecord(error);
  if (!record) return [];
  const parts: string[] = [];
  for (const key of TEXT_KEYS) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) parts.push(value);
  }
  return parts;
}

/** Busca el prefijo en todos los campos y devuelve el primer detalle no vacío. */
function findDetail(parts: readonly string[], prefix: string): { found: boolean; detail: string } {
  let found = false;
  for (const part of parts) {
    const index = part.indexOf(prefix);
    if (index < 0) continue;
    found = true;
    const detail = part.slice(index + prefix.length).trim();
    if (detail) return { found, detail };
  }
  return { found, detail: '' };
}

function statusCodeOf(error: unknown): number | null {
  const record = asRecord(error);
  if (!record) return null;
  for (const key of ['statusCode', 'status'] as const) {
    const value = record[key];
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string' && /^\d{3}$/.test(value)) return Number(value);
  }
  return null;
}

function hasStorageShape(error: unknown): boolean {
  const record = asRecord(error);
  if (!record) return false;
  return typeof record.statusCode !== 'undefined' || typeof record.error !== 'undefined';
}

function isStorageLimitError(error: unknown, parts: readonly string[]): boolean {
  const text = parts.join(' ').toLowerCase();
  const statusCode = statusCodeOf(error);
  if (statusCode === 413) return true;
  if (text.includes('payload too large')) return true;
  if (text.includes('entity too large')) return true;
  if (text.includes('exceeded the maximum allowed size')) return true;

  const mimeProblem = /mime[\s_-]?type/.test(text)
    && /(not supported|not allowed|invalid|permitted)/.test(text);
  if (mimeProblem) return true;

  const rls = /row[\s_-]?level security policy/.test(text);
  if (!rls) return false;

  const storageMention = text.includes('storage')
    || text.includes('objects')
    || text.includes('bucket')
    || text.includes('financial-documents');
  return storageMention || hasStorageShape(error);
}

/** true si el error contiene el prefijo RATE_LIMIT del trigger de PostgreSQL. */
export function isRateLimitError(error: unknown): boolean {
  return findDetail(textParts(error), RATE_LIMIT_PREFIX).found;
}

/**
 * Devuelve el mensaje es-PY para un error de rate limit, cuota o Storage, o
 * null cuando el error no pertenece a esas categorías.
 */
export function mapDatabaseSecurityError(error: unknown): string | null {
  const parts = textParts(error);
  if (parts.length === 0) return null;

  const rateLimit = findDetail(parts, RATE_LIMIT_PREFIX);
  if (rateLimit.found) return rateLimit.detail || RATE_LIMIT_FALLBACK;

  const quota = findDetail(parts, QUOTA_PREFIX);
  if (quota.found) return quota.detail || QUOTA_FALLBACK;

  if (isStorageLimitError(error, parts)) return STORAGE_LIMIT_MESSAGE;

  return null;
}
