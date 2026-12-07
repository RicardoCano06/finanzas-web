-- =============================================================
-- 004_secondary_crud.sql (idempotente)
-- CRUD de entidades secundarias: meta principal y limites alineados
-- con los esquemas Zod de entrada.
-- Requiere 001_initial_schema.sql y 002_multiuser_and_documents.sql.
-- =============================================================

-- 1. Meta principal: exactamente una por usuario (indice parcial unico) -----
ALTER TABLE public.savings_goals
  ADD COLUMN IF NOT EXISTS is_primary boolean NOT NULL DEFAULT false;

-- 2. Limites de longitud alineados con src/domain/schemas.ts ----------------
ALTER TABLE public.accounts DROP CONSTRAINT IF EXISTS accounts_name_check;
ALTER TABLE public.accounts
  ADD CONSTRAINT accounts_name_check CHECK (char_length(trim(name)) BETWEEN 1 AND 50);

ALTER TABLE public.categories DROP CONSTRAINT IF EXISTS categories_name_check;
ALTER TABLE public.categories
  ADD CONSTRAINT categories_name_check CHECK (char_length(trim(name)) BETWEEN 1 AND 50);

ALTER TABLE public.quick_shortcuts DROP CONSTRAINT IF EXISTS quick_shortcuts_title_check;
ALTER TABLE public.quick_shortcuts
  ADD CONSTRAINT quick_shortcuts_title_check CHECK (char_length(trim(title)) BETWEEN 1 AND 50);

ALTER TABLE public.quick_shortcuts DROP CONSTRAINT IF EXISTS quick_shortcuts_note_check;
ALTER TABLE public.quick_shortcuts
  ADD CONSTRAINT quick_shortcuts_note_check CHECK (note IS NULL OR char_length(note) <= 160);

ALTER TABLE public.receivables DROP CONSTRAINT IF EXISTS receivables_debtor_name_check;
ALTER TABLE public.receivables
  ADD CONSTRAINT receivables_debtor_name_check CHECK (char_length(trim(debtor_name)) BETWEEN 1 AND 80);

ALTER TABLE public.receivables DROP CONSTRAINT IF EXISTS receivables_description_check;
ALTER TABLE public.receivables
  ADD CONSTRAINT receivables_description_check CHECK (char_length(trim(description)) BETWEEN 1 AND 160);

-- 3. Una sola meta principal al restaurar copias antiguas -------------------
-- Si una copia trajera mas de una, conserva la primera creada.
WITH ranked AS (
  SELECT id, row_number() OVER (PARTITION BY user_id ORDER BY created_at, id) AS rn
  FROM public.savings_goals
  WHERE is_primary = true
)
UPDATE public.savings_goals g
SET is_primary = false
FROM ranked r
WHERE g.id = r.id AND r.rn > 1;

CREATE UNIQUE INDEX IF NOT EXISTS idx_savings_goals_one_primary
  ON public.savings_goals (user_id)
  WHERE is_primary = true;
