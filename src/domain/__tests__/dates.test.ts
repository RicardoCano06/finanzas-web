import { describe, expect, it } from 'vitest';
import { localDateIso } from '../dates.ts';

describe('localDateIso', () => {
  it('usa America/Asuncion y no el día UTC', () => {
    // 01:30 UTC del 5 = 22:30 del 4 en Asunción.
    expect(localDateIso(new Date('2026-12-05T01:30:00.000Z'))).toBe('2026-12-04');
  });

  it('rellena mes y día con dos dígitos', () => {
    expect(localDateIso(new Date('2026-01-09T11:00:00.000Z'))).toBe('2026-01-09');
  });
});
