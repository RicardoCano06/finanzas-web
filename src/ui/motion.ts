/**
 * Preferencia de animaciones del usuario: 'system' (por defecto, respeta el
 * sistema operativo), 'full' (fuerza animaciones completas) o 'reduced'.
 * Persistida por dispositivo y reflejada en <html data-motion>, que el CSS
 * consume para habilitar o colapsar el sistema de motion completo.
 */
export type MotionPreference = 'system' | 'full' | 'reduced';

const STORAGE_KEY = 'finanzas_motion';
const listeners = new Set<() => void>();

function isMotionPreference(value: unknown): value is MotionPreference {
  return value === 'system' || value === 'full' || value === 'reduced';
}

export function readMotionPreference(): MotionPreference {
  if (typeof document !== 'undefined' && isMotionPreference(document.documentElement.dataset.motion)) {
    return document.documentElement.dataset.motion;
  }
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (isMotionPreference(stored)) return stored;
  } catch { /* almacenamiento no disponible */ }
  return 'system';
}

export function applyMotionPreference(preference: MotionPreference, persist = true): void {
  document.documentElement.dataset.motion = preference;
  if (persist) {
    try { window.localStorage.setItem(STORAGE_KEY, preference); } catch { /* ignorar */ }
  }
  for (const listener of listeners) listener();
}

export function initMotion(): void {
  applyMotionPreference(readMotionPreference(), false);
}

/** ¿Las animaciones están efectivamente desactivadas? Igual criterio que el CSS. */
export function animationsDisabled(): boolean {
  const preference = readMotionPreference();
  if (preference === 'full') return false;
  if (preference === 'reduced') return true;
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function subscribeMotion(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** Mantiene la preferencia sincronizada entre pestañas del mismo origen. */
function syncMotionFromStorage(event: StorageEvent): void {
  if (event.key !== STORAGE_KEY || !isMotionPreference(event.newValue)) return;
  applyMotionPreference(event.newValue, false);
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', syncMotionFromStorage);
}
