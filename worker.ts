/**
 * Worker de entrada para Cloudflare (Static Assets + SPA).
 *
 * Vite hornea `import.meta.env.VITE_*` dentro del bundle en el build; en
 * producción las credenciales viven como variables del Worker en Cloudflare.
 * Este worker resuelve eso en runtime:
 *  1. Sirve `/__env.js` con la configuración (same-origin: el CSP exige
 *     `script-src 'self'`, no se permite un script inline).
 *  2. Inyecta `<script src="/__env.js">` en cada HTML servido, antes del
 *     bundle: los scripts clásicos del <head> son síncronos y corren antes
 *     de cualquier módulo.
 *  3. Todo lo demás (assets hasheados, fallback SPA) sale del binding ASSETS.
 */

interface WorkerEnv {
  ASSETS: { fetch: (request: Request) => Promise<Response> };
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_ANON_KEY?: string;
  VITE_TURNSTILE_SITE_KEY?: string;
}

const ENV_PATH = '/__env.js';

function envScript(env: WorkerEnv): string {
  const config = {
    VITE_SUPABASE_URL: env.VITE_SUPABASE_URL ?? '',
    VITE_SUPABASE_ANON_KEY: env.VITE_SUPABASE_ANON_KEY ?? '',
    VITE_TURNSTILE_SITE_KEY: env.VITE_TURNSTILE_SITE_KEY ?? '',
  };
  // Escapar cierres de etiqueta por si un valor contenido contiene "</".
  const json = JSON.stringify(config).replace(/</g, '\\u003c');
  return 'window.__ENV__=' + json + ';';
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === ENV_PATH) {
      return new Response(envScript(env), {
        headers: { 'content-type': 'application/javascript; charset=utf-8', 'cache-control': 'no-store' },
      });
    }

    const asset = await env.ASSETS.fetch(request);
    if (!(asset.headers.get('content-type') ?? '').includes('text/html')) return asset;

    const html = await asset.text();
    const marker = '<head>';
    const injected = html.includes(marker)
      ? html.replace(marker, marker + '<script src="' + ENV_PATH + '"></script>')
      : html;
    const headers = new Headers(asset.headers);
    headers.delete('content-length'); // el cuerpo cambió de tamaño
    headers.delete('etag'); // ya no representa el cuerpo servido
    return new Response(injected, { status: asset.status, headers });
  },
};
