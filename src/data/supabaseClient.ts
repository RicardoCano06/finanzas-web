/** Cliente Supabase singleton con sesión persistente. */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { env } from './env.ts';

export const supabase: SupabaseClient = createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
    storageKey: 'finanza-auth',
  },
});
