import { normalizeMonth } from '../domain/ledger.ts';
import { todayAsuncionIso } from '../domain/formatters.ts';

export type View = 'dashboard' | 'analytics' | 'history' | 'documents' | 'settings';

export const VIEW_SLUGS: Record<View, string> = {
  dashboard: 'inicio',
  analytics: 'analisis',
  history: 'historial',
  documents: 'documentos',
  settings: 'ajustes',
};

export function viewFromSlug(slug: string | null): View {
  if (slug === 'analisis') return 'analytics';
  if (slug === 'historial') return 'history';
  if (slug === 'documentos') return 'documents';
  if (slug === 'ajustes') return 'settings';
  return 'dashboard';
}

/**
 * Hidrata la vista desde la URL canónica con query (?vista=analisis) y también
 * desde un subpath (/analisis) si el hosting aplica fallback SPA.
 */
export function viewFromLocation(pathname: string, search: string): View {
  const querySlug = new URLSearchParams(search).get('vista');
  if (querySlug) return viewFromSlug(querySlug);
  const segment = pathname.split('/').filter(Boolean)[0] ?? null;
  return viewFromSlug(segment);
}

/** URL canónica de una vista conservando el mes analizado. */
export function buildViewHref(view: View, month: string): string {
  const normalized = normalizeMonth(month);
  const current = todayAsuncionIso().slice(0, 7);
  const params = new URLSearchParams();
  if (view !== 'dashboard') params.set('vista', VIEW_SLUGS[view]);
  if (normalized !== current) params.set('mes', normalized);
  const query = params.toString();
  return '/' + (query ? '?' + query : '');
}

/** Un clic simple debe navegar dentro de la SPA; los modificadores abren pestaña nueva. */
export function isPlainLeftClick(event: {
  button: number;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}): boolean {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}
