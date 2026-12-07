/** Compatibilidad: la fecha local del producto es la de Paraguay. */
import { todayAsuncionIso } from './formatters.ts';

/** Fecha YYYY-MM-DD en America/Asuncion. */
export function localDateIso(date: Date = new Date()): string {
  return todayAsuncionIso(date);
}
