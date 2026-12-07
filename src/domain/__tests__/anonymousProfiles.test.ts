import { describe, expect, it } from 'vitest';
import { InviteCodeSchema, SignUpWithInviteInputSchema } from '../schemas.ts';
import { mapInviteCodeRow } from '../invites.ts';

const INVITE = 'ABCD-2345';
const USER = '00000000-0000-4000-8000-000000000001';

describe('registro con alias opcional', () => {
  const base = {
    email: 'persona@ejemplo.com',
    password: 'secreto1',
    inviteCode: INVITE,
  };

  it('resuelve displayName ausente a Usuario sin usar el correo', () => {
    const parsed = SignUpWithInviteInputSchema.parse(base);
    expect(parsed.displayName).toBe('Usuario');
    expect(parsed.displayName).not.toContain('persona');
  });

  it('resuelve un alias vacío o con espacios a Usuario', () => {
    expect(SignUpWithInviteInputSchema.parse({ ...base, displayName: '' }).displayName).toBe('Usuario');
    expect(SignUpWithInviteInputSchema.parse({ ...base, displayName: '   ' }).displayName).toBe('Usuario');
  });

  it('conserva el alias explícito y recorta espacios', () => {
    expect(SignUpWithInviteInputSchema.parse({ ...base, displayName: '  Ale  ' }).displayName).toBe('Ale');
  });
});

describe('InviteCode sin identificadores de usuario', () => {
  const row = {
    id: USER,
    code: INVITE,
    note: 'Para el equipo',
    used_at: '2026-12-07T10:30:00Z',
    expires_at: null,
    created_at: '2026-12-01T09:00:00Z',
    used_by: '00000000-0000-4000-8000-000000000099',
    created_by: '00000000-0000-4000-8000-000000000098',
  };

  it('deriva is_used exclusivamente de used_at', () => {
    expect(mapInviteCodeRow(row).is_used).toBe(true);
    expect(mapInviteCodeRow({ ...row, used_at: null }).is_used).toBe(false);
  });

  it('no expone used_by ni created_by', () => {
    const mapped = mapInviteCodeRow(row);
    expect('used_by' in mapped).toBe(false);
    expect('created_by' in mapped).toBe(false);
    expect(JSON.stringify(mapped)).not.toContain('000000000099');
    expect(JSON.stringify(mapped)).not.toContain('000000000098');
  });

  it('el esquema también descarta identificadores si llegan desde una fila cruda', () => {
    const parsed = InviteCodeSchema.parse({ ...mapInviteCodeRow(row), used_by: row.used_by, created_by: row.created_by });
    expect(parsed.is_used).toBe(true);
    expect('used_by' in parsed).toBe(false);
    expect('created_by' in parsed).toBe(false);
  });

  it('el esquema deriva is_used de used_at aunque la entrada no lo traiga', () => {
    const raw = {
      id: USER,
      code: INVITE,
      note: null,
      used_at: null,
      expires_at: null,
      created_at: '2026-12-01T09:00:00Z',
    };
    expect(InviteCodeSchema.parse(raw).is_used).toBe(false);
    expect(InviteCodeSchema.parse({ ...raw, used_at: row.used_at, is_used: false }).is_used).toBe(true);
  });
});
