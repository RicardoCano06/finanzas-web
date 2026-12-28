/**
 * Formateadores deterministas de Paraguay (es-PY, America/Asuncion).
 * No dependen de la configuración regional ni de la zona horaria del navegador.
 */

export const GUARANI_SYMBOL = '₲';
export const MASKED_GUARANI = '₲ ••••••';
export const MASKED_COMPACT = '••••';
export const PARAGUAY_TIME_ZONE = 'America/Asuncion';

const MONTH_NAMES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];

function groupThousands(value: number): string {
  return Math.abs(Math.trunc(value)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/** Importe en guaraníes con punto de miles, sin decimales y con opción de signo. */
export function formatGuarani(amount: number, options: { signed?: boolean; privacy?: boolean } = {}): string {
  if (options.privacy) return MASKED_GUARANI;
  const rounded = Number.isFinite(amount) ? Math.round(amount) : 0;
  const sign = rounded < 0 ? '-' : options.signed && rounded > 0 ? '+' : '';
  return sign + GUARANI_SYMBOL + ' ' + groupThousands(rounded);
}

/** Número entero con separador de miles es-PY (punto), sin símbolo ni signo. */
export function formatThousands(value: number): string {
  const rounded = Number.isFinite(value) ? Math.round(value) : 0;
  return (rounded < 0 ? '-' : '') + groupThousands(rounded);
}

function trimDecimal(value: number): string {
  return value.toFixed(1).replace('.', ',').replace(/,0$/, '');
}

/** Formato compacto para ejes: ₲ 3,2 M · ₲ 450 mil · ₲ 500. */
export function formatGuaraniCompact(amount: number, privacy = false): string {
  if (privacy) return MASKED_COMPACT;
  const rounded = Number.isFinite(amount) ? Math.round(amount) : 0;
  const sign = rounded < 0 ? '-' : '';
  const abs = Math.abs(rounded);
  if (abs >= 1_000_000) return sign + GUARANI_SYMBOL + ' ' + trimDecimal(abs / 1_000_000) + ' M';
  if (abs >= 1_000) return sign + GUARANI_SYMBOL + ' ' + trimDecimal(abs / 1_000) + ' mil';
  return sign + GUARANI_SYMBOL + ' ' + abs;
}

/** Porcentaje con coma decimal y espacio antes del signo %. */
export function formatPercent(value: number, options: { signed?: boolean; decimals?: number } = {}): string {
  if (!Number.isFinite(value)) return '0 %';
  const decimals = options.decimals ?? 1;
  const sign = options.signed && value > 0 ? '+' : value < 0 ? '-' : '';
  let text = Math.abs(value).toFixed(decimals).replace('.', ',');
  if (decimals > 0) text = text.replace(/,0+$/, '');
  return sign + text + ' %';
}

interface DateParts { year: string; month: string; day: string }

function parseTimestamp(input: string): Date {
  if (/^\d{4}-\d{2}-\d{2}$/.test(input)) return new Date(input + 'T00:00:00-03:00');
  const hasZone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(input);
  return new Date(hasZone ? input : input + '-03:00');
}

function partsFromDate(input: string | Date): DateParts | null {
  if (typeof input === 'string') {
    const bare = /^(\d{4})-(\d{2})-(\d{2})$/.exec(input);
    if (bare) return { year: bare[1]!, month: bare[2]!, day: bare[3]! };
  }
  const date = input instanceof Date ? input : parseTimestamp(input);
  if (Number.isNaN(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat('es-PY', {
    timeZone: PARAGUAY_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date);
  const pick = (type: string) => parts.find((part) => part.type === type)?.value;
  const year = pick('year'), month = pick('month'), day = pick('day');
  return year && month && day ? { year, month, day } : null;
}

/** Fecha completa DD/MM/AAAA. Las fechas sin hora no se desplazan de zona horaria. */
export function formatDatePY(isoDate: string): string {
  const parts = partsFromDate(isoDate);
  return parts ? parts.day + '/' + parts.month + '/' + parts.year : isoDate;
}

/** Fecha compacta DD/MM para tablas y ejes. */
export function formatShortDatePY(isoDate: string): string {
  const parts = partsFromDate(isoDate);
  return parts ? parts.day + '/' + parts.month : isoDate;
}

/** Fecha y hora de 24 horas en America/Asuncion: DD/MM/AAAA · HH:MM. */
export function formatDateTimePY(isoTimestamp: string): string {
  const date = parseTimestamp(isoTimestamp);
  if (Number.isNaN(date.getTime())) return isoTimestamp;
  const parts = new Intl.DateTimeFormat('es-PY', {
    timeZone: PARAGUAY_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(date);
  const pick = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  const hour = pick('hour') === '24' ? '00' : pick('hour').padStart(2, '0');
  return pick('day') + '/' + pick('month') + '/' + pick('year') + ' · ' + hour + ':' + pick('minute');
}

/** '2026-12' -> 'Diciembre 2026'. */
export function formatMonthYearPY(yearMonth: string): string {
  const match = /^(\d{4})-(\d{2})/.exec(yearMonth);
  if (!match) return yearMonth;
  const month = Number(match[2]);
  const name = MONTH_NAMES[month - 1];
  return name ? name + ' ' + match[1] : yearMonth;
}

/** Fecha de hoy calculada estrictamente en America/Asuncion. */
export function todayAsuncionIso(now: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: PARAGUAY_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
  });
  const raw = formatter.format(now);
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const parts = formatter.formatToParts(now);
  const pick = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  return pick('year') + '-' + pick('month') + '-' + pick('day');
}
