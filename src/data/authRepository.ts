/** Autenticacion Supabase: acceso con email + contrasena e invitacion de un solo uso. */
import type { AuthChangeEvent, Session } from '@supabase/supabase-js';
import { supabase } from './supabaseClient.ts';
import { SignUpWithInviteInputSchema, type SignUpWithInviteFormInput } from '../domain/schemas.ts';
import { isRateLimitError, mapDatabaseSecurityError } from '../domain/rateLimitErrors.ts';
import { clearPin } from './pinLock.ts';
import {
  assertClientMutationAllowed,
  isRequestGuardError,
  registerServerCooldown,
  runSingleFlight,
} from './requestGuard.ts';

export interface AuthResult { ok: boolean; error: string | null; needsConfirmation?: boolean; }

export type SignUpInput = SignUpWithInviteFormInput & { captchaToken?: string };

const INVITE_FORMAT = /^[A-Z0-9]{2,12}-[A-Z0-9]{2,12}$/;

export function normalizeInviteCode(raw: string): string {
  return raw.trim().toUpperCase();
}

export function signInWithPassword(email: string, password: string, captchaToken?: string): Promise<AuthResult> {
  return runSingleFlight('auth:signin', () => signInWithPasswordImpl(email, password, captchaToken));
}

async function signInWithPasswordImpl(email: string, password: string, captchaToken?: string): Promise<AuthResult> {
  try {
    assertClientMutationAllowed('auth');
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
      ...(captchaToken ? { options: { captchaToken } } : {}),
    });
    if (!error) return { ok: true, error: null };
    return { ok: false, error: translateAuthError(error) };
  } catch (e) {
    if (isRequestGuardError(e)) return { ok: false, error: e.message };
    // nunca rechazar sin resultado: la UI siempre recibe {ok:false,error}
    return { ok: false, error: translateAuthError(e) };
  }
}

/** Valida la invitacion contra el RPC y crea la cuenta con la metadata que consume el trigger. */
export function signUpWithInvite(input: SignUpInput): Promise<AuthResult> {
  return runSingleFlight('auth:signup', () => signUpWithInviteImpl(input));
}

async function signUpWithInviteImpl(input: SignUpInput): Promise<AuthResult> {
  const parsed = SignUpWithInviteInputSchema.safeParse(input);
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0];
    if (field === 'password') return { ok: false, error: 'La contraseña debe tener entre 6 y 200 caracteres.' };
    if (field === 'displayName') return { ok: false, error: 'El alias debe tener hasta 60 caracteres.' };
    if (field === 'email') return { ok: false, error: 'Revisá el correo.' };
    return { ok: false, error: 'Revisá los datos de la cuenta.' };
  }

  const { email, password, inviteCode, displayName } = parsed.data;
  const captchaToken = input.captchaToken;
  const code = normalizeInviteCode(inviteCode);

  if (!INVITE_FORMAT.test(code)) return { ok: false, error: 'El código de invitación no tiene un formato válido.' };

  try {
    assertClientMutationAllowed('auth');
    const { data: valid, error: rpcError } = await supabase.rpc('validate_invite_code', { p_code: code });
    if (rpcError) return { ok: false, error: translateAuthError(rpcError) };
    if (valid !== true) return { ok: false, error: 'La invitación no es válida, expiró o ya fue utilizada.' };

    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      // displayName ya resolvió a 'Usuario' si el alias llegó vacío. Nunca se usa el correo.
      options: {
        data: { invite_code: code, display_name: displayName },
        ...(captchaToken ? { captchaToken } : {}),
      },
    });
    if (error) return { ok: false, error: translateAuthError(error) };

    // Supabase devuelve un usuario "fake" (identities vacias) si el correo ya existe.
    if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      return { ok: false, error: 'Ese correo ya tiene una cuenta. Iniciá sesión.' };
    }

    if (!data.session) {
      return { ok: true, error: null, needsConfirmation: true };
    }
    return { ok: true, error: null };
  } catch (e) {
    if (isRequestGuardError(e)) return { ok: false, error: e.message };
    return { ok: false, error: translateAuthError(e) };
  }
}

/** Envía el enlace sin revelar si el correo existe (la UI muestra siempre el mensaje neutro). */
export function requestPasswordReset(email: string, captchaToken?: string): Promise<void> {
  return runSingleFlight('auth:recovery', () => requestPasswordResetImpl(email, captchaToken));
}

async function requestPasswordResetImpl(email: string, captchaToken?: string): Promise<void> {
  const trimmed = email.trim();
  try {
    assertClientMutationAllowed('auth');
    const { error } = await supabase.auth.resetPasswordForEmail(trimmed, {
      redirectTo: window.location.origin,
      ...(captchaToken ? { captchaToken } : {}),
    });
    if (error) throw error;
  } catch (e) {
    if (isRequestGuardError(e)) throw e;

    const securityMessage = mapDatabaseSecurityError(e);
    if (securityMessage) {
      if (isRateLimitError(e)) registerServerCooldown(15);
      throw new Error(securityMessage);
    }

    const status = (e as { status?: number }).status;
    const code = (e as { code?: string }).code;
    const message = errorMessage(e);
    if (status === 429 || code === 'over_email_send_rate_limit') {
      registerServerCooldown(15);
      throw new Error('Se realizaron demasiados intentos. Esperá unos minutos antes de volver a solicitar el enlace.');
    }
    if (/network|fetch|connection|offline/i.test(message)) {
      throw new Error('No se pudo conectar con el servidor. Revisá tu conexión e intentá de nuevo.');
    }
    throw new Error('No se pudo enviar el enlace. Intentá de nuevo.');
  }
}

/** Actualiza la clave de la sesión de recuperación y borra el PIN local de ese usuario. */
export function updateRecoveredPassword(newPassword: string): Promise<void> {
  return runSingleFlight('auth:update-password', () => updateRecoveredPasswordImpl(newPassword));
}

async function updateRecoveredPasswordImpl(newPassword: string): Promise<void> {
  try {
    assertClientMutationAllowed('auth');
    const { data, error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) throw error;
    if (data.user?.id) clearPin(data.user.id);
  } catch (e) {
    if (isRequestGuardError(e)) throw e;
    const securityMessage = mapDatabaseSecurityError(e);
    if (securityMessage) {
      if (isRateLimitError(e)) registerServerCooldown(15);
      throw new Error(securityMessage);
    }
    if (e instanceof Error && e.message.startsWith('No se pudo actualizar la contraseña.')) throw e;
    throw new Error('No se pudo actualizar la contraseña. Solicitá un nuevo enlace e intentá otra vez.');
  }
}

export async function signOut(): Promise<void> {
  await supabase.auth.signOut();
}

export async function getSession(): Promise<Session | null> {
  const { data } = await supabase.auth.getSession();
  return data.session;
}

export function onAuthStateChange(cb: (session: Session | null, event: AuthChangeEvent) => void): () => void {
  const { data } = supabase.auth.onAuthStateChange((event, session) => cb(session, event));
  return () => data.subscription.unsubscribe();
}

function errorMessage(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (typeof e === 'string') return e;
  if (e && typeof e === 'object' && 'message' in e && typeof (e as { message?: unknown }).message === 'string') return (e as { message: string }).message;
  return String(e);
}

function translateAuthError(error: unknown): string {
  const securityMessage = mapDatabaseSecurityError(error);
  if (securityMessage) {
    if (isRateLimitError(error)) registerServerCooldown(15);
    return securityMessage;
  }
  return traducirError(errorMessage(error));
}

function traducirError(msg: string): string {
  const m = msg.toLowerCase();
  if (m.includes('invalid login credentials') || m.includes('invalid_credentials') || m.includes('invalid credentials')) return 'Correo o contraseña incorrectos.';
  if (m.includes('user already registered') || m.includes('already been registered')) return 'Ese correo ya tiene una cuenta. Inicia sesion.';
  if (m.includes('database error saving new user') || m.includes('check_violation')) return 'La invitacion no es valida, expiro o ya fue utilizada.';
  if (m.includes('user not found') || m.includes('no user')) return 'Correo o contrasena incorrectos.';
  if (m.includes('email not confirmed') || m.includes('email_not_confirmed') || m.includes('not confirmed')) return 'El correo no está confirmado.';
  if (m.includes('jwt') || m.includes('refresh token') || m.includes('session') || m.includes('token')) return 'Tu sesión venció. Volvé a ingresar.';
  if (m.includes('too many requests') || m.includes('rate limit') || m.includes('over_request_rate_limit')) return 'Demasiados intentos. Esperá un momento.';
  if (m.includes('network') || m.includes('fetch') || m.includes('failed to fetch') || m.includes('connection')) return 'Sin conexión. Revisá tu red.';
  if (m.includes('invalid email') || m.includes('email_address_invalid') || m.includes('unable to validate email')) return 'Correo inválido.';
  if (m.includes('password')) return 'Contraseña incorrecta.';
  return 'No se pudo completar la operación. Intentá de nuevo.';
}
