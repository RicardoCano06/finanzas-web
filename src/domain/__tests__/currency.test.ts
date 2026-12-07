import { describe, it, expect } from 'vitest';
import { formatPyg, evaluatePygExpression, MASKED_PYG } from '../currency.ts';

describe('formatPyg', () => {
  it('formatea enteros con punto de miles y prefijo ₲', () => {
    expect(formatPyg(3185000)).toBe('₲ 3.185.000');
    expect(formatPyg(25000)).toBe('₲ 25.000');
    expect(formatPyg(0)).toBe('₲ 0');
    expect(formatPyg(999)).toBe('₲ 999');
    expect(formatPyg(1000)).toBe('₲ 1.000');
    expect(formatPyg(1000000)).toBe('₲ 1.000.000');
  });
  it('negativos con signo antes de ₲', () => {
    expect(formatPyg(-25000)).toBe('-₲ 25.000');
    expect(formatPyg(-3185000)).toBe('-₲ 3.185.000');
  });
  it('redondea a entero', () => {
    expect(formatPyg(25000.6)).toBe('₲ 25.001');
    expect(formatPyg(25000.4)).toBe('₲ 25.000');
  });
  it('enmascara en modo privacidad', () => {
    expect(formatPyg(3185000, true)).toBe(MASKED_PYG);
    expect(formatPyg(3185000, true)).toBe('₲ ••••••');
    expect(formatPyg(-5, true)).toBe('₲ ••••••');
  });
});

describe('evaluatePygExpression', () => {
  it('suma con puntos de miles', () => {
    expect(evaluatePygExpression('35.000 + 12.000')).toBe(47000);
  });
  it('soporta + - * / y paréntesis', () => {
    expect(evaluatePygExpression('2 + 3 * 4')).toBe(14);
    expect(evaluatePygExpression('(2 + 3) * 4')).toBe(20);
    expect(evaluatePygExpression('100 - 20 - 5')).toBe(75);
    expect(evaluatePygExpression('100 / 4')).toBe(25);
    expect(evaluatePygExpression('10 + (6 / 2)')).toBe(13);
  });
  it('unarios', () => {
    expect(evaluatePygExpression('-5 + 10')).toBe(5); // se redondea a entero positivo
    expect(evaluatePygExpression('3 * -2')).toBe(0); // negativo -> clamp a 0
  });
  it('números con puntos de miles y sufijos locales', () => {
    expect(evaluatePygExpression('1.500.000')).toBe(1500000);
    expect(evaluatePygExpression('28.000')).toBe(28000);
    expect(evaluatePygExpression('28mil')).toBe(28000);
    expect(evaluatePygExpression('28k')).toBe(28000);
    expect(evaluatePygExpression('1.5m')).toBe(1500000);
  });
  it('redondea a entero positivo', () => {
    expect(evaluatePygExpression('7 / 2')).toBe(4); // 3.5 -> 4
    expect(evaluatePygExpression('1 / 4')).toBe(0); // 0.25 -> 0
  });
  it('división por cero -> null', () => {
    expect(evaluatePygExpression('1 / 0')).toBeNull();
    expect(evaluatePygExpression('5 / (2 - 2)')).toBeNull();
  });
  it('entradas inválidas -> null (sin eval)', () => {
    expect(evaluatePygExpression('')).toBeNull();
    expect(evaluatePygExpression('abc')).toBeNull();
    expect(evaluatePygExpression('1 +')).toBeNull();
    expect(evaluatePygExpression('(1 + 2')).toBeNull();
    expect(evaluatePygExpression('1 + 2)')).toBeNull();
    expect(evaluatePygExpression('1..2')).toBeNull();
    expect(evaluatePygExpression('1;2')).toBeNull();
    expect(evaluatePygExpression('process.exit(1)')).toBeNull();
    expect(evaluatePygExpression('2 ** 3')).toBeNull(); // no operador **
  });
});
