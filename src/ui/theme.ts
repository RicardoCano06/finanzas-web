/** Tema visual persistido: oscuro por defecto, claro opcional. */
export type Theme = 'dark' | 'light';

const STORAGE_KEY = 'finanzas_theme';
const DARK_COLOR = '#09090B';
const LIGHT_COLOR = '#F7F7F5';
const listeners = new Set<() => void>();

function isTheme(value: unknown): value is Theme {
  return value === 'dark' || value === 'light';
}

export function readTheme(): Theme {
  if (typeof document !== 'undefined' && isTheme(document.documentElement.dataset.theme)) {
    return document.documentElement.dataset.theme;
  }
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (isTheme(stored)) return stored;
  } catch { /* almacenamiento no disponible */ }
  return 'dark';
}

export function applyTheme(theme: Theme, persist = true): void {
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? DARK_COLOR : LIGHT_COLOR);
  if (persist) {
    try { window.localStorage.setItem(STORAGE_KEY, theme); } catch { /* ignorar */ }
  }
  for (const listener of listeners) listener();
}

export function initTheme(): void {
  applyTheme(readTheme(), false);
}

export function toggleTheme(): void {
  applyTheme(readTheme() === 'dark' ? 'light' : 'dark');
}

/** Mantiene el tema sincronizado entre pestañas del mismo origen. */
export function syncThemeFromStorage(event: StorageEvent): void {
  if (event.key !== STORAGE_KEY || !isTheme(event.newValue)) return;
  applyTheme(event.newValue, false);
}

export function subscribeTheme(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', syncThemeFromStorage);
}
