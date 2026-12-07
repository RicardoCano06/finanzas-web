/**
 * Guardián en memoria por pestaña para mutaciones contra Supabase.
 *
 * Dos capas independientes:
 *  - single-flight: una sola promesa por clave lógica mientras está en vuelo.
 *  - ráfagas: ventana deslizante de 60 s por bucket, con enfriamiento global
 *    cuando el servidor responde RATE_LIMIT.
 *
 * No persiste en localStorage y no conoce Supabase.
 */

export type MutationBucket = 'default' | 'auth' | 'upload';

const WINDOW_MS = 60_000;
const CLIENT_LIMITS: Record<MutationBucket, number> = {
  default: 20,
  auth: 8,
  upload: 6,
};

export const REQUEST_GUARD_MESSAGE = 'Estás realizando operaciones muy rápido. Esperá unos segundos e intentá de nuevo.';

const inFlight = new Map<string, Promise<unknown>>();
const windows: Record<MutationBucket, number[]> = {
  default: [],
  auth: [],
  upload: [],
};
let cooldownUntil = 0;

function normalizeBucket(bucket?: string): MutationBucket {
  return bucket === 'auth' || bucket === 'upload' ? bucket : 'default';
}

/**
 * Devuelve la promesa en vuelo si la clave ya está activa. La segunda llamada
 * no ejecuta fn y recibe exactamente la misma promesa que la primera.
 */
export function runSingleFlight<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const active = inFlight.get(key);
  if (active) return active as Promise<T>;

  let promise: Promise<T>;
  try {
    promise = Promise.resolve(fn());
  } catch (error) {
    promise = Promise.reject(error);
  }
  inFlight.set(key, promise);
  const cleanup = () => {
    if (inFlight.get(key) === promise) inFlight.delete(key);
  };
  // Se registra antes de devolver para que la limpieza ocurra antes de los
  // consumidores que encadenen .then() sobre esta misma promesa.
  promise.then(cleanup, cleanup);
  return promise;
}

/** true si el error es el bloqueo local del guardián (no un rechazo del servidor). */
export function isRequestGuardError(error: unknown): error is Error {
  return error instanceof Error && error.message === REQUEST_GUARD_MESSAGE;
}

function prune(window: number[], now: number): number[] {
  return window.filter((timestamp) => timestamp > now - WINDOW_MS);
}

/**
 * Registra una mutación y lanza el error local si se superó el tope del bucket
 * o si hay un enfriamiento de servidor activo.
 */
export function assertClientMutationAllowed(bucket: string = 'default'): void {
  const now = Date.now();
  if (now < cooldownUntil) throw new Error(REQUEST_GUARD_MESSAGE);

  const bucketKey = normalizeBucket(bucket);
  const recent = prune(windows[bucketKey], now);
  if (recent.length >= CLIENT_LIMITS[bucketKey]) {
    windows[bucketKey] = recent;
    throw new Error(REQUEST_GUARD_MESSAGE);
  }
  recent.push(now);
  windows[bucketKey] = recent;
}

/**
 * Bloquea nuevas mutaciones locales durante los segundos indicados. Se usa
 * cuando el servidor ya respondió RATE_LIMIT para no seguir golpeando la API.
 */
export function registerServerCooldown(seconds: number = 15): void {
  const safeSeconds = Number.isFinite(seconds) ? Math.max(0, seconds) : 15;
  cooldownUntil = Math.max(cooldownUntil, Date.now() + safeSeconds * 1000);
}

/** Limpia todo el estado en memoria. Solo para pruebas unitarias. */
export function resetRequestGuardForTests(): void {
  inFlight.clear();
  windows.default = [];
  windows.auth = [];
  windows.upload = [];
  cooldownUntil = 0;
}
