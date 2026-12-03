/** Bloqueo local opcional por PIN de 4 dígitos. Solo se guarda el hash SHA-256. */
const KEY = 'finanza.pin.sha256';
export const PIN_STORAGE_KEY = KEY;

async function sha256Hex(s: string): Promise<string> {
  const data = new TextEncoder().encode(s);
  const buf = await window.crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function isValidPin(pin: string): boolean { return /^\d{4}$/.test(pin); }

export function isPinSet(): boolean {
  try { return window.localStorage.getItem(KEY) !== null; } catch { return false; }
}

export async function setPin(pin: string): Promise<void> {
  if (!isValidPin(pin)) throw new Error('El PIN debe tener exactamente 4 dígitos.');
  const hash = await sha256Hex(pin);
  window.localStorage.setItem(KEY, hash); // solo el hash, nunca el PIN en claro
}

export async function verifyPin(pin: string): Promise<boolean> {
  if (!isValidPin(pin)) return false;
  let stored: string | null;
  try { stored = window.localStorage.getItem(KEY); } catch { return false; }
  if (!stored) return false;
  const hash = await sha256Hex(pin);
  return timingSafeEqual(hash, stored);
}

export function clearPin(): void {
  try { window.localStorage.removeItem(KEY); } catch { /* ignore */ }
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
