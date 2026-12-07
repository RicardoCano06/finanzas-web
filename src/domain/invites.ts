import { InviteCodeSchema } from './schemas.ts';
import type { InviteCode, IsoDateTime, Uuid } from './types.ts';

/**
 * Fila mínima que el cliente puede conocer de una invitación.
 * used_by y created_by existen en la base, pero jamás se seleccionan ni se mapean.
 */
export interface InviteCodeRow {
  id: Uuid;
  code: string;
  note: string | null;
  used_at: IsoDateTime | null;
  expires_at: IsoDateTime | null;
  created_at: IsoDateTime;
  [key: string]: unknown;
}

/** Expone solo datos del código y deriva is_used exclusivamente de used_at. */
export function mapInviteCodeRow(row: InviteCodeRow): InviteCode {
  return InviteCodeSchema.parse(row);
}
