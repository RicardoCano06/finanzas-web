import { describe, expect, it } from 'vitest';
import { addMonths } from '../../domain/ledger.ts';
import { todayAsuncionIso } from '../../domain/formatters.ts';
import { buildViewHref, isPlainLeftClick, viewFromLocation, viewFromSlug } from '../navigation.ts';

describe('URLs de navegación', () => {
  const current = todayAsuncionIso().slice(0, 7);

  it('genera URLs con query en la raíz, nunca subpaths', () => {
    expect(buildViewHref('dashboard', current)).toBe('/');
    expect(buildViewHref('analytics', current)).toBe('/?vista=analisis');
    const previous = addMonths(current, -1);
    expect(buildViewHref('history', previous)).toBe('/?vista=historial&mes=' + previous);
    expect(buildViewHref('history', previous).startsWith('/historial')).toBe(false);
  });

  it('hidrata la vista desde query y desde pathname', () => {
    expect(viewFromLocation('/', '?vista=analisis')).toBe('analytics');
    expect(viewFromLocation('/analisis', '')).toBe('analytics');
    expect(viewFromLocation('/historial/', '')).toBe('history');
    expect(viewFromLocation('/', '')).toBe('dashboard');
    expect(viewFromLocation('/documentos', '?vista=ajustes')).toBe('settings');
    expect(viewFromSlug('inicio')).toBe('dashboard');
  });

  it('solo intercepta clics simples', () => {
    const base = { button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false };
    expect(isPlainLeftClick(base)).toBe(true);
    expect(isPlainLeftClick({ ...base, ctrlKey: true })).toBe(false);
    expect(isPlainLeftClick({ ...base, metaKey: true })).toBe(false);
    expect(isPlainLeftClick({ ...base, button: 1 })).toBe(false);
  });
});
