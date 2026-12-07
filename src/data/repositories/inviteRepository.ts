/** Invitaciones de un solo uso. Escritura y lectura solo para administradores (RLS). */
import { supabase } from '../supabaseClient.ts';
import { sanitizePlainText } from '../../domain/sanitize.ts';
import { isRateLimitError, mapDatabaseSecurityError } from '../../domain/rateLimitErrors.ts';
import { assertClientMutationAllowed, registerServerCooldown, runSingleFlight } from '../requestGuard.ts';
import { mapInviteCodeRow, type InviteCodeRow } from '../../domain/invites.ts';
import type { InviteCode, Uuid } from '../../domain/types.ts';

// Alfabeto de 32 caracteres (potencia de 2: sin sesgo con bytes aleatorios) y
// sin caracteres ambiguos (0/O, 1/I/L).
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

// Nunca se selecciona used_by ni created_by: el panel solo ve el código y su estado.
const INVITE_COLUMNS = 'id, code, note, used_at, expires_at, created_at';

/** Genera un codigo canonico XXXX-XXXX con crypto.getRandomValues. */
export function generateInviteCode(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < 8; i++) {
    if (i === 4) out += '-';
    out += ALPHABET.charAt((bytes[i] ?? 0) % ALPHABET.length);
  }
  return out;
}

export function normalizeInviteCode(raw: string): string {
  return raw.trim().toUpperCase();
}

export async function listInviteCodes(): Promise<InviteCode[]> {
  const { data, error } = await supabase
    .from('invite_codes')
    .select(INVITE_COLUMNS)
    .order('created_at', { ascending: false });
  if (error) throw new Error('No se pudieron cargar las invitaciones. Intentá de nuevo.');
  return (data ?? []).map((row) => mapInviteCodeRow(row as InviteCodeRow));
}

export function createInviteCode(note?: string | null): Promise<InviteCode> {
  return runSingleFlight('invite:create', async () => {
    assertClientMutationAllowed('default');
    return createInviteCodeImpl(note);
  });
}

async function createInviteCodeImpl(note?: string | null): Promise<InviteCode> {
  const cleanNote = note ? sanitizePlainText(note, 120) || null : null;

  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) throw new Error('Sesión no válida para crear invitaciones.');

  for (let attempt = 0; attempt < 5; attempt++) {
    const code = generateInviteCode();
    const { data, error } = await supabase
      .from('invite_codes')
      .insert({ code, created_by: authData.user.id, note: cleanNote })
      .select(INVITE_COLUMNS)
      .single();

    if (!error && data) return mapInviteCodeRow(data as InviteCodeRow);
    // 23505 = unique_violation: colision de codigo, reintentar con otro.
    if (error?.code !== '23505') {
      const securityMessage = mapDatabaseSecurityError(error);
      if (securityMessage) {
        if (isRateLimitError(error)) registerServerCooldown(15);
        throw new Error(securityMessage);
      }
      break;
    }
  }

  throw new Error('No se pudo crear la invitación. Intentá de nuevo.');
}

export function revokeInviteCode(id: Uuid): Promise<void> {
  return runSingleFlight('invite:revoke:' + id, async () => {
    assertClientMutationAllowed('default');
    return revokeInviteCodeImpl(id);
  });
}

async function revokeInviteCodeImpl(id: Uuid): Promise<void> {
  const { error } = await supabase.from('invite_codes').delete().eq('id', id);
  if (error) throw new Error('No se pudo revocar la invitación. Intentá de nuevo.');
}

/** Verificacion publica (RPC security definer) sin exponer la tabla. */
export async function validateInviteCode(code: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('validate_invite_code', { p_code: normalizeInviteCode(code) });
  if (error) throw new Error('No se pudo verificar la invitación. Intentá de nuevo.');
  return data === true;
}
