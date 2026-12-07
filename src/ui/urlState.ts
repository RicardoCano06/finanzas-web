/** Helpers mínimos para espejar filtros no sensibles en la URL. */

export function readUrlParam(key: string): string | null {
  return new URLSearchParams(window.location.search).get(key);
}

export function replaceUrlParams(updates: Record<string, string | null>): void {
  const params = new URLSearchParams(window.location.search);
  for (const [key, value] of Object.entries(updates)) {
    if (value === null || value === '') params.delete(key);
    else params.set(key, value);
  }
  const query = params.toString();
  const url = window.location.pathname + (query ? '?' + query : '') + window.location.hash;
  window.history.replaceState(null, '', url);
}
