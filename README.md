# weno vank

PWA mobile-first en español para finanzas personales en **Guaraníes paraguayos (₲)**. React 19 + TypeScript estricto + Supabase (PostgreSQL + Auth + RLS) + Cloudflare Pages.

## Requisitos
Node 24+, un proyecto **Supabase**.

## Setup
```powershell
npm install
copy .env.example .env      # completar VITE_SUPABASE_URL + VITE_SUPABASE_ANON_KEY (anon public, NUNCA service_role)
npx supabase db push        # aplica supabase/migrations/001_initial_schema.sql (idempotente; RLS FORCE; handle_new_user)
```
*Authentication* → desactivar **"Allow new users to sign up"**; crear tu usuario **después** de la migración.

## Calidad
```powershell
npx tsc --noEmit
npx vitest run
npm run build
```

## Deploy (Cloudflare Pages)
Salida `dist`; `public/_redirects` + `public/_headers`; env `VITE_SUPABASE_URL` + `VITE_SUPABASE_ANON_KEY`; CSP `connect-src https://*.supabase.co wss://*.supabase.co`.
```powershell
npx wrangler pages deploy dist
```

## Dominio
`src/domain/` (puro) · `src/data/` (Supabase, puertos) · `src/ui/` (React; `ui/` no importa `data/`).
Ver `GLOSSARY.md`, `docs/adr/`. **₲ enteros**, libro mayor único, saldos derivados. Sin `eval`. RLS + `auth.uid()`.
