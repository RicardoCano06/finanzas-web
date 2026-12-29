/** Tema visual persistido: oscuro por defecto, claro y rosa (rosita) opcionales. */
export type Theme = 'dark' | 'light' | 'rosa';

const STORAGE_KEY = 'finanzas_theme';
const THEME_COLORS: Record<Theme, string> = {
  dark: '#0A0B0D',
  light: '#F7F6F2',
  rosa: '#FDEFF3',
};
const listeners = new Set<() => void>();

function isTheme(value: unknown): value is Theme {
  return value === 'dark' || value === 'light' || value === 'rosa';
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
  document.documentElement.style.colorScheme = theme === 'dark' ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLORS[theme]);
  if (persist) {
    try { window.localStorage.setItem(STORAGE_KEY, theme); } catch { /* ignorar */ }
  }
  for (const listener of listeners) listener();
}

export function initTheme(): void {
  applyTheme(readTheme(), false);
}

/** Alterna entre los temas habilitados: oscuro/claro siempre; rosa solo con permiso. */
export function cycleTheme(allowPink = false): void {
  const order: Theme[] = allowPink ? ['dark', 'light', 'rosa'] : ['dark', 'light'];
  const current = readTheme();
  const next = order[(order.indexOf(current) + 1) % order.length] ?? 'dark';
  applyTheme(next);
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
