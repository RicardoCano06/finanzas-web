/** Guaraníes paraguayos (PYG) enteros. Sin centavos. */
import { formatGuarani, MASKED_GUARANI } from './formatters.ts';

export const PYG_CURRENCY_SYMBOL = '₲';
export const MASKED_PYG = MASKED_GUARANI;

/** Compatibilidad: usá formatGuarani para código nuevo. */
export function formatPyg(amount: number, masked = false): string {
  return formatGuarani(amount, { privacy: masked });
}

function isDigit(c: string): boolean {
  return c >= '0' && c <= '9';
}

/** Parsea un número con puntos de miles estilo es-PY: '35.000'->35000, '1.500.000'->1500000, '1.5'->1.5. */
export function parsePygNumber(token: string): number | null {
  if (/^\d+$/.test(token)) return Number.parseInt(token, 10);
  if (/^\d{1,3}(\.\d{3})+$/.test(token)) return Number.parseInt(token.replace(/\./g, ''), 10);
  if (/^\d+\.\d+$/.test(token)) return Number.parseFloat(token);
  return null;
}

type Token =
  | { kind: 'num'; value: number }
  | { kind: 'op'; op: '+' | '-' | '*' | '/' }
  | { kind: 'lparen' }
  | { kind: 'rparen' };

function tokenize(expr: string): Token[] | null {
  const tokens: Token[] = [];
  let i = 0;
  while (i < expr.length) {
    const c = expr.charAt(i);
    if (c === ' ' || c === '\t' || c === '\n' || c === '\r') { i++; continue; }
    if (c === '(') { tokens.push({ kind: 'lparen' }); i++; continue; }
    if (c === ')') { tokens.push({ kind: 'rparen' }); i++; continue; }
    if (c === '+' || c === '-' || c === '*' || c === '/') { tokens.push({ kind: 'op', op: c }); i++; continue; }
    if (isDigit(c) || c === '.') {
      let j = i;
      let s = '';
      while (j < expr.length) {
        const d = expr.charAt(j);
        if (isDigit(d) || d === '.') { s += d; j++; } else break;
      }
      let suffix = '';
      while (j < expr.length && /[a-zA-Z]/.test(expr.charAt(j))) { suffix += expr.charAt(j).toLowerCase(); j++; }
      if (suffix && suffix !== 'k' && suffix !== 'm' && suffix !== 'mil') return null;
      const base = parsePygNumber(s);
      if (base === null) return null;
      const num = suffix === 'k' || suffix === 'mil' ? base * 1000 : suffix === 'm' ? base * 1_000_000 : base;
      tokens.push({ kind: 'num', value: num });
      i = j;
      continue;
    }
    return null;
  }
  return tokens;
}

class Parser {
  private pos = 0;
  constructor(private readonly tokens: Token[]) {}

  private peek(): Token | undefined { return this.tokens[this.pos]; }

  get consumedAll(): boolean { return this.pos === this.tokens.length; }

  parseExpression(): number | null {
    let value = this.parseTerm();
    if (value === null) return null;
    for (;;) {
      const t = this.peek();
      if (t && t.kind === 'op' && (t.op === '+' || t.op === '-')) {
        this.pos++;
        const rhs = this.parseTerm();
        if (rhs === null) return null;
        value = t.op === '+' ? value + rhs : value - rhs;
      } else break;
    }
    return value;
  }

  parseTerm(): number | null {
    let value = this.parseFactor();
    if (value === null) return null;
    for (;;) {
      const t = this.peek();
      if (t && t.kind === 'op' && (t.op === '*' || t.op === '/')) {
        this.pos++;
        const rhs = this.parseFactor();
        if (rhs === null) return null;
        if (t.op === '/') {
          if (rhs === 0) return null; // división por cero
          value = value / rhs;
        } else {
          value = value * rhs;
        }
      } else break;
    }
    return value;
  }

  parseFactor(): number | null {
    const t = this.peek();
    if (!t) return null;
    if (t.kind === 'op' && (t.op === '+' || t.op === '-')) {
      this.pos++;
      const inner = this.parseFactor();
      if (inner === null) return null;
      return t.op === '-' ? -inner : inner;
    }
    if (t.kind === 'num') { this.pos++; return t.value; }
    if (t.kind === 'lparen') {
      this.pos++;
      const inner = this.parseExpression();
      if (inner === null) return null;
      const close = this.peek();
      if (!close || close.kind !== 'rparen') return null;
      this.pos++;
      return inner;
    }
    return null;
  }
}

/**
 * Evalúa una expresión aritmética determinista sobre Guaraníes.
 * Soporta + - * /, paréntesis, unarios y números con puntos de miles.
 * Devuelve entero >= 0 redondeado, o null si es inválida / división por cero.
 * NO usa eval ni new Function.
 */
export function evaluatePygExpression(expr: string): number | null {
  if (typeof expr !== 'string') return null;
  const tokens = tokenize(expr);
  if (!tokens || tokens.length === 0) return null;
  const parser = new Parser(tokens);
  const value = parser.parseExpression();
  if (value === null || !parser.consumedAll) return null;
  if (!Number.isFinite(value)) return null;
  const rounded = Math.round(value);
  return rounded < 0 ? 0 : rounded;
}
