/** Personas y temas: RPC de administración con mínimo de datos. Solo admins (verificado en la función). */
import { supabase } from '../supabaseClient.ts';
import { PersonThemeSchema } from '../../domain/schemas.ts';
import { isRateLimitError, mapDatabaseSecurityError } from '../../domain/rateLimitErrors.ts';
import { registerServerCooldown } from '../requestGuard.ts';
import type { PersonTheme, Uuid } from '../../domain/types.ts';

export async function adminListPeople(): Promise<PersonTheme[]> {
  const { data, error } = await supabase.rpc('admin_list_people');
  if (error) throw new Error('No se pudieron cargar las personas. Intentá de nuevo.');
  const people: PersonTheme[] = [];
  for (const row of data ?? []) {
    const parsed = PersonThemeSchema.safeParse(row);
    if (parsed.success) people.push(parsed.data);
  }
  return people;
}

export async function adminSetPinkMode(personId: Uuid, enabled: boolean): Promise<boolean> {
  try {
    const { data, error } = await supabase.rpc('admin_set_pink_mode', { target: personId, enabled });
    if (error) throw error;
    return data === true;
  } catch (e) {
    const securityMessage = mapDatabaseSecurityError(e);
    if (securityMessage) {
      if (isRateLimitError(e)) registerServerCooldown(15);
      throw new Error(securityMessage);
    }
    throw new Error('No se pudo actualizar el modo rosita. Intentá de nuevo.');
  }
}
