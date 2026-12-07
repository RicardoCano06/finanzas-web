/**
 * Detecta si la URL actual trae un enlace de recuperación o su error.
 * No expone ni devuelve tokens: solo el estado necesario para la UI.
 */
export interface AuthRecoveryUrl {
  hasRecoveryError: boolean;
  errorMessage?: string;
  hasRecoveryParams: boolean;
  /** true para un enlace PKCE de recuperación (?code= sin state/OAuth). */
  isPkceRecovery: boolean;
}

const EXPIRED_MESSAGE = 'El enlace de recuperación venció o ya fue utilizado. Solicitá uno nuevo.';

export function parseAuthRecoveryUrl(search: string, hash: string): AuthRecoveryUrl {
  const searchParams = new URLSearchParams(search);
  const hashParams = new URLSearchParams(hash.replace(/^#/, ''));
  const sources = [searchParams, hashParams];

  const hasError = sources.some((params) =>
    params.get('error') === 'access_denied'
    || params.get('error_code') === 'otp_expired'
    || params.has('error_description'),
  );
  if (hasError) {
    return {
      hasRecoveryError: true,
      errorMessage: EXPIRED_MESSAGE,
      hasRecoveryParams: true,
      isPkceRecovery: false,
    };
  }

  const explicitType = searchParams.get('type') ?? hashParams.get('type');
  const hasOAuthState = searchParams.has('state') || hashParams.has('state');
  const hasCode = sources.some((params) => params.has('code'));
  const isHashRecovery = hashParams.get('type') === 'recovery';
  // ?code= de Supabase Cloud es PKCE. Se excluye OAuth (state) y tipos
  // explícitos que no sean recuperación (ej. magiclink).
  const isPkceRecovery = hasCode
    && !hasOAuthState
    && (explicitType === null || explicitType === 'recovery');
  const hasRecoveryParams = isHashRecovery || isPkceRecovery;

  return { hasRecoveryError: false, hasRecoveryParams, isPkceRecovery };
}

/**
 * Un enlace PKCE (?code=) puede completar la sesión sin emitir
 * PASSWORD_RECOVERY. Si ya hay sesión inicial, la vista de reset debe activarse.
 */
export function shouldActivateRecoveryAfterSignIn(
  recovery: AuthRecoveryUrl,
  userId: string | null,
): boolean {
  return Boolean(userId) && recovery.isPkceRecovery && !recovery.hasRecoveryError;
}
