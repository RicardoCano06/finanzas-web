import { describe, expect, it } from 'vitest';
import {
  formatDatePY, formatDateTimePY, formatGuarani, formatGuaraniCompact,
  formatMonthYearPY, formatPercent, formatShortDatePY, todayAsuncionIso,
} from '../formatters.ts';

describe('formatGuarani', () => {
  it('usa punto de miles, espacio tras ₲ y sin decimales', () => {
    expect(formatGuarani(3185000)).toBe('₲ 3.185.000');
    expect(formatGuarani(25000)).toBe('₲ 25.000');
    expect(formatGuarani(25000.6)).toBe('₲ 25.001');
    expect(formatGuarani(0)).toBe('₲ 0');
    expect(formatGuarani(3185000)).not.toContain(',');
  });

  it('firma los importes solo cuando se pide', () => {
    expect(formatGuarani(800000, { signed: true })).toBe('+₲ 800.000');
    expect(formatGuarani(-25000)).toBe('-₲ 25.000');
    expect(formatGuarani(-25000, { signed: true })).toBe('-₲ 25.000');
  });

  it('enmascara en privacidad', () => {
    expect(formatGuarani(3185000, { privacy: true })).toBe('₲ ••••••');
    expect(formatGuarani(-5, { privacy: true })).toBe('₲ ••••••');
  });
});

describe('formatGuaraniCompact', () => {
  it('usa mil y M con coma decimal', () => {
    expect(formatGuaraniCompact(450000)).toBe('₲ 450 mil');
    expect(formatGuaraniCompact(3200000)).toBe('₲ 3,2 M');
    expect(formatGuaraniCompact(1000000)).toBe('₲ 1 M');
    expect(formatGuaraniCompact(500)).toBe('₲ 500');
    expect(formatGuaraniCompact(3185000, true)).toBe('••••');
  });
});

describe('formatPercent', () => {
  it('usa coma decimal y espacio antes de %', () => {
    expect(formatPercent(78.4)).toBe('78,4 %');
    expect(formatPercent(100)).toBe('100 %');
    expect(formatPercent(12.5, { signed: true })).toBe('+12,5 %');
    expect(formatPercent(-3.25, { decimals: 2 })).toBe('-3,25 %');
  });
});

describe('fechas de Paraguay', () => {
  it('formatea fechas sin desfase UTC', () => {
    expect(formatDatePY('2026-12-07')).toBe('07/12/2026');
    expect(formatDatePY('2026-12-08T02:00:00.000Z')).toBe('07/12/2026');
    expect(formatShortDatePY('2026-12-07')).toBe('07/12');
  });

  it('formatea fecha y hora en 24 h y America/Asuncion', () => {
    expect(formatDateTimePY('2026-12-07T17:30:00.000Z')).toBe('07/12/2026 · 14:30');
    expect(formatDateTimePY('2026-12-07T03:05:00.000Z')).toBe('07/12/2026 · 00:05');
  });

  it('formatea mes y año en español', () => {
    expect(formatMonthYearPY('2026-12')).toBe('Diciembre 2026');
    expect(formatMonthYearPY('2026-01')).toBe('Enero 2026');
  });

  it('calcula el día actual en Asuncion', () => {
    expect(todayAsuncionIso(new Date('2026-12-08T02:00:00.000Z'))).toBe('2026-12-07');
    expect(todayAsuncionIso(new Date('2026-12-07T12:00:00.000Z'))).toBe('2026-12-07');
  });
});
