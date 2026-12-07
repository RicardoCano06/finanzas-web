import { describe, expect, it } from 'vitest';
import { PasswordResetSchema } from '../schemas.ts';
import { parseAuthRecoveryUrl, shouldActivateRecoveryAfterSignIn } from '../authRecovery.ts';

describe('PasswordResetSchema', () => {
  it('rechaza contraseñas de menos de 8 caracteres', () => {
    const result = PasswordResetSchema.safeParse({ password: 'corta', confirmPassword: 'corta' });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((issue) => issue.message.includes('al menos 8'))).toBe(true);
    }
  });

  it('rechaza cuando las contraseñas no coinciden', () => {
    const result = PasswordResetSchema.safeParse({ password: 'correcta1', confirmPassword: 'distinta1' });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((issue) => issue.message === 'Las contraseñas no coinciden.')).toBe(true);
    }
  });

  it('acepta contraseñas válidas coincidentes de 8 o más caracteres', () => {
    expect(PasswordResetSchema.safeParse({ password: '12345678', confirmPassword: '12345678' }).success).toBe(true);
    expect(PasswordResetSchema.safeParse({ password: 'unaClaveSegura', confirmPassword: 'unaClaveSegura' }).success).toBe(true);
  });
});

describe('parseAuthRecoveryUrl', () => {
  it('detecta un enlace vencido en el hash', () => {
    const result = parseAuthRecoveryUrl('', '#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired');
    expect(result.hasRecoveryError).toBe(true);
    expect(result.hasRecoveryParams).toBe(true);
    expect(result.isPkceRecovery).toBe(false);
    expect(result.errorMessage).toBe('El enlace de recuperación venció o ya fue utilizado. Solicitá uno nuevo.');
  });

  it('detecta tokens de recuperación en hash y código PKCE en query', () => {
    expect(parseAuthRecoveryUrl('', '#access_token=xxx&type=recovery')).toEqual({
      hasRecoveryError: false,
      hasRecoveryParams: true,
      isPkceRecovery: false,
    });
    expect(parseAuthRecoveryUrl('?code=xxx', '')).toEqual({
      hasRecoveryError: false,
      hasRecoveryParams: true,
      isPkceRecovery: true,
    });
  });

  it('no confunde un código OAuth con recuperación PKCE', () => {
    expect(parseAuthRecoveryUrl('?code=xxx&state=oauth-state', '')).toEqual({
      hasRecoveryError: false,
      hasRecoveryParams: false,
      isPkceRecovery: false,
    });
    expect(parseAuthRecoveryUrl('?code=xxx&type=magiclink', '')).toEqual({
      hasRecoveryError: false,
      hasRecoveryParams: false,
      isPkceRecovery: false,
    });
  });

  it('activa la recuperación PKCE cuando ya existe sesión inicial', () => {
    const recovery = parseAuthRecoveryUrl('?code=xxx', '');
    expect(shouldActivateRecoveryAfterSignIn(recovery, 'user-1')).toBe(true);
    expect(shouldActivateRecoveryAfterSignIn(recovery, null)).toBe(false);
    expect(shouldActivateRecoveryAfterSignIn(parseAuthRecoveryUrl('', ''), 'user-1')).toBe(false);
  });

  it('devuelve sin recuperación en una ruta normal', () => {
    expect(parseAuthRecoveryUrl('', '')).toEqual({
      hasRecoveryError: false,
      hasRecoveryParams: false,
      isPkceRecovery: false,
    });
    expect(parseAuthRecoveryUrl('?vista=analisis&mes=2026-12', '')).toEqual({
      hasRecoveryError: false,
      hasRecoveryParams: false,
      isPkceRecovery: false,
    });
  });
});
