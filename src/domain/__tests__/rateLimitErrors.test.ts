import { describe, expect, it } from 'vitest';
import { isRateLimitError, mapDatabaseSecurityError } from '../rateLimitErrors.ts';

const RATE_FALLBACK = 'Estás cargando datos muy rápido. Esperá unos segundos e intentá de nuevo.';
const QUOTA_FALLBACK = 'Alcanzaste el límite máximo permitido para este recurso.';
const STORAGE_MESSAGE = 'El archivo supera el límite de 5 MB o tiene un formato no permitido.';

describe('isRateLimitError', () => {
  it('distingue RATE_LIMIT de cuota y de errores comunes', () => {
    expect(isRateLimitError({ message: 'RATE_LIMIT: esperá' })).toBe(true);
    expect(isRateLimitError({ details: 'QUOTA_EXCEEDED: cuota' })).toBe(false);
    expect(isRateLimitError({ message: 'network' })).toBe(false);
    expect(isRateLimitError(null)).toBe(false);
  });
});

describe('mapDatabaseSecurityError', () => {
  it('extrae el detalle de RATE_LIMIT desde message', () => {
    expect(mapDatabaseSecurityError({
      message: 'RATE_LIMIT: Demasiadas operaciones en poco tiempo. Esperá unos segundos e intentá de nuevo.',
    })).toBe('Demasiadas operaciones en poco tiempo. Esperá unos segundos e intentá de nuevo.');
  });

  it('extrae el detalle de QUOTA_EXCEEDED desde details si el message es genérico', () => {
    expect(mapDatabaseSecurityError({
      message: 'Database error',
      details: 'QUOTA_EXCEEDED: Alcanzaste el límite permitido para este recurso. Máximo de 15 billeteras.',
    })).toBe('Alcanzaste el límite permitido para este recurso. Máximo de 15 billeteras.');
  });

  it('usa los mensajes de respaldo cuando el prefijo no trae detalle', () => {
    expect(mapDatabaseSecurityError({ message: 'RATE_LIMIT:' })).toBe(RATE_FALLBACK);
    expect(mapDatabaseSecurityError({ message: 'QUOTA_EXCEEDED:' })).toBe(QUOTA_FALLBACK);
  });

  it('acepta errores en forma de string o Error', () => {
    expect(mapDatabaseSecurityError('RATE_LIMIT: Esperá un momento.')).toBe('Esperá un momento.');
    expect(mapDatabaseSecurityError(new Error('QUOTA_EXCEEDED: Cuota de 50 MB.'))).toBe('Cuota de 50 MB.');
  });

  it('traduce rechazos de Storage por tamaño', () => {
    expect(mapDatabaseSecurityError({ message: 'Payload too large' })).toBe(STORAGE_MESSAGE);
    expect(mapDatabaseSecurityError({
      statusCode: '413',
      error: 'Payload too large',
      message: 'The object exceeded the maximum allowed size',
    })).toBe(STORAGE_MESSAGE);
  });

  it('traduce violaciones de política de storage.objects', () => {
    expect(mapDatabaseSecurityError({
      statusCode: '403',
      error: 'Unauthorized',
      message: 'new row violates row-level security policy',
    })).toBe(STORAGE_MESSAGE);
    expect(mapDatabaseSecurityError({
      message: 'new row violates row-level security policy for table "objects"',
    })).toBe(STORAGE_MESSAGE);
  });

  it('traduce rechazos por MIME no permitido', () => {
    expect(mapDatabaseSecurityError({
      statusCode: '400',
      error: 'invalid_mime_type',
      message: 'mime type text/html is not supported',
    })).toBe(STORAGE_MESSAGE);
  });

  it('devuelve null para errores no relacionados', () => {
    expect(mapDatabaseSecurityError(null)).toBeNull();
    expect(mapDatabaseSecurityError(undefined)).toBeNull();
    expect(mapDatabaseSecurityError('')).toBeNull();
    expect(mapDatabaseSecurityError({ message: 'duplicate key value violates unique constraint' })).toBeNull();
    expect(mapDatabaseSecurityError({ message: 'new row violates row-level security policy for table "documents"' })).toBeNull();
    expect(mapDatabaseSecurityError(new Error('network timeout'))).toBeNull();
    expect(mapDatabaseSecurityError('OPERATION_FAILED: sin relación')).toBeNull();
  });
});
