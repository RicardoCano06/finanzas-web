/** Bloqueo local opcional por PIN de 4 digitos, aislado por usuario. Solo se guarda el hash SHA-256. */
import type { Uuid } from '../domain/types.ts';

const PREFIX = 'finanzas_pin_'; // finanzas_pin_<userId>_sha256
const LEGACY_KEY = 'finanza.pin.sha256';

/** Clave de almacenamiento del PIN de un usuario. Exportada para pruebas. */
export function pinStorageKey(userId: Uuid): string {
  if (!userId) throw new Error('userId requerido para el PIN.');
  return PREFIX + userId + '_sha256';
}

async function sha256Hex(s: string): Promise<string> {
  const data = new TextEncoder().encode(s);
  const buf = await window.crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function isValidPin(pin: string): boolean { return /^\d{4}$/.test(pin); }

export function isPinSet(userId: Uuid): boolean {
  try { return window.localStorage.getItem(pinStorageKey(userId)) !== null; } catch { return false; }
}

export async function setPin(userId: Uuid, pin: string): Promise<void> {
  if (!isValidPin(pin)) throw new Error('El PIN debe tener exactamente 4 digitos.');
  const hash = await sha256Hex(pin);
  window.localStorage.setItem(pinStorageKey(userId), hash); // solo el hash, nunca el PIN en claro
}

export async function verifyPin(userId: Uuid, pin: string): Promise<boolean> {
  if (!isValidPin(pin)) return false;
  let stored: string | null;
  try { stored = window.localStorage.getItem(pinStorageKey(userId)); } catch { return false; }
  if (!stored) return false;
  const hash = await sha256Hex(pin);
  return timingSafeEqual(hash, stored);
}

export function clearPin(userId: Uuid): void {
  try { window.localStorage.removeItem(pinStorageKey(userId)); } catch { /* ignore */ }
}

/** Elimina la clave global de versiones anteriores; evita que un usuario herede el PIN de otro. */
export function clearLegacyPin(): void {
  try { window.localStorage.removeItem(LEGACY_KEY); } catch { /* ignore */ }
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
