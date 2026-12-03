/** Autenticación Supabase (acceso único email + contraseña; sin registro público; sin PII en URLs). */
import type { Session } from '@supabase/supabase-js';
import { supabase } from './supabaseClient.ts';

export interface AuthResult { ok: boolean; error: string | null; }

export async function signInWithPassword(email: string, password: string): Promise<AuthResult> {
  try {
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (!error) return { ok: true, error: null };
    return { ok: false, error: traducirError(errorMessage(error)) };
  } catch (e) {
    // nunca rechazar sin resultado: la UI siempre recibe {ok:false,error}
    return { ok: false, error: traducirError(errorMessage(e)) };
  }
}

export async function signOut(): Promise<void> {
  await supabase.auth.signOut();
}

export async function getSession(): Promise<Session | null> {
  const { data } = await supabase.auth.getSession();
  return data.session;
}

export function onAuthStateChange(cb: (session: Session | null) => void): () => void {
  const { data } = supabase.auth.onAuthStateChange((_event, session) => cb(session));
  return () => data.subscription.unsubscribe();
}

function errorMessage(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (typeof e === 'string') return e;
  if (e && typeof e === 'object' && 'message' in e && typeof (e as { message?: unknown }).message === 'string') return (e as { message: string }).message;
  return String(e);
}

function traducirError(msg: string): string {
  const m = msg.toLowerCase();
  if (m.includes('invalid login credentials') || m.includes('invalid_credentials') || m.includes('invalid credentials')) return 'Correo o contraseña incorrectos.';
  if (m.includes('user not found') || m.includes('no user')) return 'Correo o contraseña incorrectos.';
  if (m.includes('email not confirmed') || m.includes('email_not_confirmed') || m.includes('not confirmed')) return 'El correo no está confirmado.';
  if (m.includes('too many requests') || m.includes('rate limit') || m.includes('over_request_rate_limit')) return 'Demasiados intentos. Espera un momento.';
  if (m.includes('network') || m.includes('fetch') || m.includes('failed to fetch') || m.includes('connection')) return 'Sin conexión. Revisa tu red.';
  if (m.includes('invalid email') || m.includes('email_address_invalid') || m.includes('unable to validate email')) return 'Correo inválido.';
  if (m.includes('password')) return 'Contraseña incorrecta.';
  // no ocultar la causa real
  const raw = msg.trim();
  return raw ? 'No se pudo iniciar sesión. (' + raw + ')' : 'No se pudo iniciar sesión.';
}
