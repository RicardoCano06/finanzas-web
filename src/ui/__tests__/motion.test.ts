import { describe, expect, it, beforeEach, vi } from 'vitest';
import { animationsDisabled, readMotionPreference, applyMotionPreference } from '../motion.ts';

beforeEach(() => {
  window.localStorage.clear();
  vi.unstubAllGlobals();
  delete document.documentElement.dataset.motion;
});

describe('preferencia de motion', () => {
  it('usa "system" por defecto y respeta el sistema operativo', () => {
    expect(readMotionPreference()).toBe('system');
    vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: true }));
    expect(animationsDisabled()).toBe(true);
    vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: false }));
    expect(animationsDisabled()).toBe(false);
  });

  it('fuerza completas aunque el sistema pida reducidas', () => {
    applyMotionPreference('full');
    expect(document.documentElement.dataset.motion).toBe('full');
    vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: true }));
    expect(animationsDisabled()).toBe(false);
  });

  it('fuerza reducidas aunque el sistema no las pida', () => {
    applyMotionPreference('reduced');
    vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: false }));
    expect(animationsDisabled()).toBe(true);
  });

  it('persiste la elección en localStorage', () => {
    applyMotionPreference('full');
    expect(window.localStorage.getItem('finanzas_motion')).toBe('full');
    expect(readMotionPreference()).toBe('full');
    applyMotionPreference('reduced');
    expect(readMotionPreference()).toBe('reduced');
  });
});
