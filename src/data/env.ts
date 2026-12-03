/** Validación de variables de entorno en arranque (Zod). Sin secretos en URLs. */
import { z } from 'zod';

const EnvSchema = z.object({
  VITE_SUPABASE_URL: z.string().min(1).refine((v) => {
    try { const u = new URL(v); return u.protocol === 'http:' || u.protocol === 'https:'; } catch { return false; }
  }, 'VITE_SUPABASE_URL debe ser una URL http(s) válida'),
  VITE_SUPABASE_ANON_KEY: z.string().min(1),
});

export type Env = z.infer<typeof EnvSchema>;

export function loadEnv(source: Record<string, unknown>): Env {
  const parsed = EnvSchema.safeParse({
    VITE_SUPABASE_URL: source.VITE_SUPABASE_URL,
    VITE_SUPABASE_ANON_KEY: source.VITE_SUPABASE_ANON_KEY,
  });
  if (!parsed.success) {
    const detail = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Configuración de entorno inválida. Copia .env.example a .env. ${detail}`);
  }
  return parsed.data;
}

/** Validado en arranque. */
export const env: Env = loadEnv(import.meta.env as unknown as Record<string, unknown>);
