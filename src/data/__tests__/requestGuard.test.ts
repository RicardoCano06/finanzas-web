import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  REQUEST_GUARD_MESSAGE,
  assertClientMutationAllowed,
  isRequestGuardError,
  registerServerCooldown,
  resetRequestGuardForTests,
  runSingleFlight,
} from '../requestGuard.ts';

const START = new Date('2026-12-07T12:00:00.000Z');

beforeEach(() => {
  resetRequestGuardForTests();
  vi.useFakeTimers();
  vi.setSystemTime(START);
});

afterEach(() => {
  vi.useRealTimers();
  resetRequestGuardForTests();
});

describe('runSingleFlight', () => {
  it('comparte exactamente la misma promesa y ejecuta fn una sola vez', async () => {
    let calls = 0;
    let resolve!: (value: string) => void;
    const fn = () => {
      calls += 1;
      return new Promise<string>((done) => { resolve = done; });
    };

    const first = runSingleFlight('tx:create', fn);
    const second = runSingleFlight('tx:create', fn);
    expect(first).toBe(second);
    expect(calls).toBe(1);

    resolve('creado');
    await expect(first).resolves.toBe('creado');
    expect(calls).toBe(1);
  });

  it('permite una nueva ejecución después de resolver', async () => {
    let calls = 0;
    await expect(runSingleFlight('doc:upload', async () => { calls += 1; return 'uno'; })).resolves.toBe('uno');
    await expect(runSingleFlight('doc:upload', async () => { calls += 1; return 'dos'; })).resolves.toBe('dos');
    expect(calls).toBe(2);
  });

  it('libera la clave después de un rechazo', async () => {
    await expect(runSingleFlight('invite:create', async () => {
      throw new Error('falló');
    })).rejects.toThrow('falló');

    await expect(runSingleFlight('invite:create', async () => 'reintento')).resolves.toBe('reintento');
  });
});

describe('assertClientMutationAllowed', () => {
  it('permite 20 mutaciones default por minuto y bloquea la 21', () => {
    for (let i = 0; i < 20; i += 1) assertClientMutationAllowed();
    expect(() => assertClientMutationAllowed()).toThrow(REQUEST_GUARD_MESSAGE);
  });

  it('aplica topes separados para upload y auth', () => {
    for (let i = 0; i < 6; i += 1) assertClientMutationAllowed('upload');
    expect(() => assertClientMutationAllowed('upload')).toThrow(REQUEST_GUARD_MESSAGE);
    for (let i = 0; i < 8; i += 1) assertClientMutationAllowed('auth');
    expect(() => assertClientMutationAllowed('auth')).toThrow(REQUEST_GUARD_MESSAGE);
  });

  it('vuelve a permitir cuando la ventana deslizante expira', () => {
    for (let i = 0; i < 20; i += 1) assertClientMutationAllowed();
    expect(() => assertClientMutationAllowed()).toThrow(REQUEST_GUARD_MESSAGE);
    vi.advanceTimersByTime(60_001);
    expect(() => assertClientMutationAllowed()).not.toThrow();
  });

  it('bloquea durante el enfriamiento del servidor y libera al terminar', () => {
    registerServerCooldown(15);
    expect(() => assertClientMutationAllowed('auth')).toThrow(REQUEST_GUARD_MESSAGE);
    vi.advanceTimersByTime(14_999);
    expect(() => assertClientMutationAllowed('auth')).toThrow(REQUEST_GUARD_MESSAGE);
    vi.advanceTimersByTime(1);
    expect(() => assertClientMutationAllowed('auth')).not.toThrow();
  });

  it('resetRequestGuardForTests limpia ventanas y enfriamiento', () => {
    for (let i = 0; i < 8; i += 1) assertClientMutationAllowed('auth');
    expect(() => assertClientMutationAllowed('auth')).toThrow(REQUEST_GUARD_MESSAGE);
    resetRequestGuardForTests();
    expect(() => assertClientMutationAllowed('auth')).not.toThrow();

    registerServerCooldown(15);
    resetRequestGuardForTests();
    expect(() => assertClientMutationAllowed()).not.toThrow();
  });
});

describe('isRequestGuardError', () => {
  it('distingue el bloqueo local de otros errores', () => {
    expect(isRequestGuardError(new Error(REQUEST_GUARD_MESSAGE))).toBe(true);
    expect(isRequestGuardError(new Error('otro'))).toBe(false);
    expect(isRequestGuardError('texto')).toBe(false);
    for (let i = 0; i < 6; i += 1) assertClientMutationAllowed('upload');
    try {
      assertClientMutationAllowed('upload');
    } catch (e) {
      expect(isRequestGuardError(e)).toBe(true);
    }
  });
});
