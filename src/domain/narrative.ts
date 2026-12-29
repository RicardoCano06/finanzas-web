/**
 * Voz editorial del sistema: una frase verídica por período, computada solo
 * con datos del libro mayor. Nunca inventa números ni promesas; el juicio
 * sobre el ritmo vive en el badge de pacing del dashboard, no acá.
 */
import { formatGuarani } from './formatters.ts';
import type { Pyg } from './types.ts';

export interface MonthNarrativeInput {
  /** 'Diciembre 2026'. */
  monthLabel: string;
  /** Etiqueta del período anterior ('Noviembre 2026'). */
  previousLabel: string;
  /** El período ya cerró (mes pasado) o sigue abierto (mes en curso). */
  closed: boolean;
  /** Gasto del período. */
  expense: Pyg;
  /** Gasto del período anterior; null o 0 si no hay con qué comparar. */
  previousExpense: Pyg | null;
  /** Cantidad de movimientos del período. */
  count: number;
}

export function buildMonthNarrative(input: MonthNarrativeInput): string {
  const { monthLabel, previousLabel, closed, expense, previousExpense, count } = input;
  const open = closed ? monthLabel + ' cerró' : monthLabel + ' va';

  if (count === 0 && expense === 0) return monthLabel + ': sin movimientos todavía.';
  if (!previousExpense) return open + ' en ' + formatGuarani(expense) + '.';

  const delta = Math.round(((expense - previousExpense) / previousExpense) * 100);
  const amount = formatGuarani(expense);
  if (Math.abs(delta) < 1) return open + ' en ' + amount + ', prácticamente igual que ' + previousLabel + '.';
  if (delta < 0) return open + ' en ' + amount + ' — un ' + Math.abs(delta) + ' % menos que ' + previousLabel + '.';
  return open + ' en ' + amount + ' — un ' + delta + ' % más que ' + previousLabel + '.';
}
