/**
 * Sanitización pura de entradas de texto.
 *
 * No depende de React, Supabase ni del DOM. Las funciones recortan a un tope
 * canónico y eliminan caracteres que no aportan información visible: bytes
 * nulos, controles ASCII, marcas de ancho cero y controles bidireccionales.
 */

const PLAIN_CONTROL = /[\u0000-\u001F\u007F]/g;
const MULTILINE_CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const INVISIBLE = /[\u200B-\u200D\uFEFF\u202A-\u202E\u2066-\u2069]/g;
const WHITESPACE = /\s+/g;
const PATH_SEPARATOR = /[\\/]/g;
const CSV_FORMULA_PREFIX = /^[=+\-@\t\r]/;
const CSV_QUOTE_TRIGGER = /[";,\n\r]/;

/** Texto de una línea: sin controles ni invisibles, espacios colapsados y recortado. */
export function sanitizePlainText(input: string, maxLength: number): string {
  const cleaned = input
    .replace(/\u0000/g, '')
    .replace(INVISIBLE, '')
    .replace(WHITESPACE, ' ')
    .replace(PLAIN_CONTROL, '')
    .trim();
  return cleaned.slice(0, Math.max(0, maxLength));
}

/** Texto multilínea: conserva \n y \t legítimos, elimina el resto de controles. */
export function sanitizeMultilineText(input: string, maxLength: number): string {
  const cleaned = input
    .replace(/\r\n?/g, '\n')
    .replace(/\u0000/g, '')
    .replace(MULTILINE_CONTROL, '')
    .replace(INVISIBLE, '')
    .trim();
  return cleaned.slice(0, Math.max(0, maxLength));
}

/** Etiqueta canónica: sin prefijos #, sin invisibles y con tope de 24 caracteres. */
export function sanitizeTag(input: string): string {
  const withoutPrefix = sanitizePlainText(input, Number.MAX_SAFE_INTEGER).replace(/^[#\s]+/, '');
  return sanitizePlainText(withoutPrefix, 24);
}

/** Etiquetas limpias, sin vacías, deduplicadas sin distinguir mayúsculas y con tope. */
export function sanitizeTags(tags: string[], maxCount = 10): string[] {
  const limit = Math.max(0, maxCount);
  if (limit === 0) return [];
  const result: string[] = [];
  const seen = new Set<string>();
  for (const tag of tags) {
    const clean = sanitizeTag(tag);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(clean);
    if (result.length === limit) break;
  }
  return result;
}

/** Nombre de archivo seguro: sin rutas, controles ni bidi; nunca queda vacío. */
export function sanitizeFileName(input: string, maxLength = 180): string {
  const withoutPath = input.replace(PATH_SEPARATOR, '').replace(INVISIBLE, '');
  const clean = sanitizePlainText(withoutPath, maxLength);
  return clean || 'comprobante';
}

/**
 * Celda CSV segura (RFC 4180) y neutralizada contra inyección de fórmulas.
 * Antepone un apóstrofo si, tras recortar espacios iniciales, la celda podría
 * interpretarse como fórmula al abrirla en una hoja de cálculo.
 */
export function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  // Un número debe conservar su tipo en la hoja de cálculo; además, NaN e
  // Infinity no son valores CSV válidos y se exportan como celda vacía.
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '';
  const isText = typeof value === 'string';
  let text = value === null || value === undefined ? '' : String(value).replace(/\u0000/g, '');
  // Solo el texto puede transportar una fórmula; un number negativo debe seguir
  // siendo numérico en la hoja de cálculo (ej. -50000, no '-50000).
  if (isText && (CSV_FORMULA_PREFIX.test(text) || CSV_FORMULA_PREFIX.test(text.trimStart()))) {
    text = "'" + text;
  }
  if (CSV_QUOTE_TRIGGER.test(text)) return '"' + text.replace(/"/g, '""') + '"';
  return text;
}
