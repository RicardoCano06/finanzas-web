/** Validación de variables de entorno en arranque (Zod). Sin secretos en URLs. */
import { z } from 'zod';

const EnvSchema = z.object({
  VITE_SUPABASE_URL: z.string().min(1).refine((v) => {
    try { const u = new URL(v); return u.protocol === 'http:' || u.protocol === 'https:'; } catch { return false; }
  }, 'VITE_SUPABASE_URL debe ser una URL http(s) válida'),
  VITE_SUPABASE_ANON_KEY: z.string().min(1),
});

export type Env = z.infer<typeof EnvSchema>;

/** Configuración inyectada en runtime por el Worker de Cloudflare (worker.ts → /__env.js). */
interface InjectedEnv {
  VITE_SUPABASE_URL?: unknown;
  VITE_SUPABASE_ANON_KEY?: unknown;
  VITE_TURNSTILE_SITE_KEY?: unknown;
}

/** Preferí la config runtime inyectada; sin ella (dev local), usá import.meta.env. */
function envSource(): Record<string, unknown> {
  const injected = (globalThis as { __ENV__?: InjectedEnv }).__ENV__;
  if (injected && typeof injected === 'object') return injected as Record<string, unknown>;
  return import.meta.env as unknown as Record<string, unknown>;
}

export function loadEnv(source: Record<string, unknown>): Env {
  const parsed = EnvSchema.safeParse({
    VITE_SUPABASE_URL: source.VITE_SUPABASE_URL,
    VITE_SUPABASE_ANON_KEY: source.VITE_SUPABASE_ANON_KEY,
  });
  if (!parsed.success) {
    const detail = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Configuración de entorno inválida. En Cloudflare configurá las variables del Worker (VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY); en local copiá .env.example a .env. ${detail}`);
  }
  return parsed.data;
}

/** Validado en arranque. */
export const env: Env = loadEnv(envSource());

/** Key opcional de Turnstile (runtime inyectada o Vite); vacía = widget deshabilitado. */
export const turnstileSiteKey: string = (() => {
  const raw = envSource().VITE_TURNSTILE_SITE_KEY;
  return typeof raw === 'string' ? raw.trim() : '';
})();
