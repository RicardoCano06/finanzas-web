import { describe, expect, it } from 'vitest';
import { buildMonthNarrative } from '../narrative.ts';

const base = { monthLabel: 'Diciembre 2026', previousLabel: 'Noviembre 2026', closed: false };

describe('buildMonthNarrative (voz editorial, siempre verídica)', () => {
  it('mes sin movimientos: lo dice directo', () => {
    expect(buildMonthNarrative({ ...base, expense: 0, previousExpense: 500_000, count: 0 }))
      .toBe('Diciembre 2026: sin movimientos todavía.');
  });

  it('sin período anterior comparable: solo el monto', () => {
    expect(buildMonthNarrative({ ...base, expense: 300_000, previousExpense: null, count: 4 }))
      .toBe('Diciembre 2026 va en ₲ 300.000.');
    expect(buildMonthNarrative({ ...base, expense: 300_000, previousExpense: 0, count: 4 }))
      .toBe('Diciembre 2026 va en ₲ 300.000.');
  });

  it('gasto estable frente al mes anterior', () => {
    expect(buildMonthNarrative({ ...base, expense: 1_000_000, previousExpense: 1_002_000, count: 10 }))
      .toBe('Diciembre 2026 va en ₲ 1.000.000, prácticamente igual que Noviembre 2026.');
  });

  it('baja moderada y fuerte', () => {
    expect(buildMonthNarrative({ ...base, expense: 800_000, previousExpense: 1_000_000, count: 10 }))
      .toBe('Diciembre 2026 va en ₲ 800.000 — un 20 % menos que Noviembre 2026.');
    expect(buildMonthNarrative({ ...base, expense: 500_000, previousExpense: 1_000_000, count: 10 }))
      .toBe('Diciembre 2026 va en ₲ 500.000 — un 50 % menos que Noviembre 2026.');
  });

  it('subida frente al mes anterior', () => {
    expect(buildMonthNarrative({ ...base, expense: 1_250_000, previousExpense: 1_000_000, count: 10 }))
      .toBe('Diciembre 2026 va en ₲ 1.250.000 — un 25 % más que Noviembre 2026.');
  });

  it('mes cerrado usa "cerró"', () => {
    expect(buildMonthNarrative({ ...base, monthLabel: 'Noviembre 2026', previousLabel: 'Octubre 2026', closed: true, expense: 700_000, previousExpense: 1_000_000, count: 9 }))
      .toBe('Noviembre 2026 cerró en ₲ 700.000 — un 30 % menos que Octubre 2026.');
  });

  it('redondea el porcentaje sin fingir precisión', () => {
    expect(buildMonthNarrative({ ...base, expense: 666_667, previousExpense: 1_000_000, count: 3 }))
      .toBe('Diciembre 2026 va en ₲ 666.667 — un 33 % menos que Noviembre 2026.');
  });
});
