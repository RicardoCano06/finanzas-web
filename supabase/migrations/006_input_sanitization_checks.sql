-- =============================================================
-- 006_input_sanitization_checks.sql (idempotente)
-- Refuerza los topes de longitud canónicos y prohíbe bytes nulos en
-- columnas de texto libre. Requiere 001 a 005 aplicadas.
--
-- Nota: PostgreSQL no permite almacenar chr(0) dentro de text. Para que la
-- prohibición quede explícita en el motor, se inspecciona la representación
-- UTF-8 como bytea y se exige que no contenga el byte 0x00.
-- =============================================================

-- 1. Retirar topes anteriores más estrictos que los nuevos topes canónicos.
--    Sin esto, PostgreSQL seguiría aplicando el CHECK viejo además del nuevo.
ALTER TABLE public.transactions DROP CONSTRAINT IF EXISTS transactions_note_check;
ALTER TABLE public.transactions DROP CONSTRAINT IF EXISTS transactions_tags_check;
ALTER TABLE public.documents DROP CONSTRAINT IF EXISTS documents_title_check;
ALTER TABLE public.documents DROP CONSTRAINT IF EXISTS documents_issuer_name_check;
ALTER TABLE public.documents DROP CONSTRAINT IF EXISTS documents_file_name_check;
ALTER TABLE public.documents DROP CONSTRAINT IF EXISTS documents_notes_check;
ALTER TABLE public.invite_codes DROP CONSTRAINT IF EXISTS invite_codes_note_check;
ALTER TABLE public.receivables DROP CONSTRAINT IF EXISTS receivables_description_check;

-- La tabla histórica de deudas no tenía una columna note; se agrega para
-- alinear la persistencia con ReceivableUpdateInputSchema.note.
ALTER TABLE public.receivables ADD COLUMN IF NOT EXISTS note text NULL;

-- 2. Limpieza preventiva de espacios extremos en datos existentes antes de
--    activar los CHECK nuevos. El byte nulo no puede existir en text.
UPDATE public.profiles
SET display_name = left(trim(display_name), 60)
WHERE display_name IS NOT NULL;

UPDATE public.accounts
SET name = left(trim(name), 50)
WHERE name IS NOT NULL;

UPDATE public.categories
SET name = left(trim(name), 50)
WHERE name IS NOT NULL;

UPDATE public.transactions
SET note = left(trim(note), 240)
WHERE note IS NOT NULL;

UPDATE public.recurring_expenses
SET title = left(trim(title), 80)
WHERE title IS NOT NULL;

UPDATE public.receivables
SET debtor_name = left(trim(debtor_name), 80),
    description = left(trim(description), 240),
    note = left(trim(note), 240);

UPDATE public.savings_goals
SET title = left(trim(title), 80)
WHERE title IS NOT NULL;

UPDATE public.quick_shortcuts
SET title = left(trim(title), 50),
    note = left(trim(note), 160);

UPDATE public.documents
SET title = left(trim(title), 120),
    file_name = left(trim(file_name), 180),
    issuer_name = left(trim(issuer_name), 120),
    issuer_ruc = left(trim(issuer_ruc), 20),
    notes = left(trim(notes), 500);

UPDATE public.invite_codes
SET note = left(trim(note), 120)
WHERE note IS NOT NULL;

-- 3. Restricciones CHECK idempotentes de longitud máxima y ausencia de byte nulo.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'profiles_display_name_len_check') THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_display_name_len_check
      CHECK (
        char_length(trim(display_name)) BETWEEN 1 AND 60
        AND position('\x00'::bytea in convert_to(display_name, 'UTF8')) = 0
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'accounts_name_len_check') THEN
    ALTER TABLE public.accounts
      ADD CONSTRAINT accounts_name_len_check
      CHECK (
        char_length(trim(name)) BETWEEN 1 AND 50
        AND position('\x00'::bytea in convert_to(name, 'UTF8')) = 0
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'categories_name_len_check') THEN
    ALTER TABLE public.categories
      ADD CONSTRAINT categories_name_len_check
      CHECK (
        char_length(trim(name)) BETWEEN 1 AND 50
        AND position('\x00'::bytea in convert_to(name, 'UTF8')) = 0
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'transactions_note_len_check') THEN
    ALTER TABLE public.transactions
      ADD CONSTRAINT transactions_note_len_check
      CHECK (
        note IS NULL OR (
          char_length(note) <= 240
          AND position('\x00'::bytea in convert_to(note, 'UTF8')) = 0
        )
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'transactions_tags_count_check') THEN
    ALTER TABLE public.transactions
      ADD CONSTRAINT transactions_tags_count_check
      CHECK (coalesce(array_length(tags, 1), 0) <= 10);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'recurring_expenses_title_len_check') THEN
    ALTER TABLE public.recurring_expenses
      ADD CONSTRAINT recurring_expenses_title_len_check
      CHECK (
        char_length(trim(title)) BETWEEN 1 AND 80
        AND position('\x00'::bytea in convert_to(title, 'UTF8')) = 0
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'receivables_fields_len_check') THEN
    ALTER TABLE public.receivables
      ADD CONSTRAINT receivables_fields_len_check
      CHECK (
        char_length(trim(debtor_name)) BETWEEN 1 AND 80
        AND position('\x00'::bytea in convert_to(debtor_name, 'UTF8')) = 0
        AND char_length(trim(description)) BETWEEN 1 AND 240
        AND position('\x00'::bytea in convert_to(description, 'UTF8')) = 0
        AND (
          note IS NULL OR (
            char_length(trim(note)) <= 240
            AND position('\x00'::bytea in convert_to(note, 'UTF8')) = 0
          )
        )
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'savings_goals_title_len_check') THEN
    ALTER TABLE public.savings_goals
      ADD CONSTRAINT savings_goals_title_len_check
      CHECK (
        char_length(trim(title)) BETWEEN 1 AND 80
        AND position('\x00'::bytea in convert_to(title, 'UTF8')) = 0
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'quick_shortcuts_fields_len_check') THEN
    ALTER TABLE public.quick_shortcuts
      ADD CONSTRAINT quick_shortcuts_fields_len_check
      CHECK (
        char_length(trim(title)) BETWEEN 1 AND 50
        AND position('\x00'::bytea in convert_to(title, 'UTF8')) = 0
        AND (
          note IS NULL OR (
            char_length(note) <= 160
            AND position('\x00'::bytea in convert_to(note, 'UTF8')) = 0
          )
        )
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'documents_fields_len_check') THEN
    ALTER TABLE public.documents
      ADD CONSTRAINT documents_fields_len_check
      CHECK (
        char_length(trim(title)) BETWEEN 1 AND 120
        AND char_length(trim(file_name)) BETWEEN 1 AND 180
        AND (
          issuer_name IS NULL OR (
            char_length(trim(issuer_name)) <= 120
            AND position('\x00'::bytea in convert_to(issuer_name, 'UTF8')) = 0
          )
        )
        AND (
          issuer_ruc IS NULL OR (
            char_length(trim(issuer_ruc)) <= 20
            AND position('\x00'::bytea in convert_to(issuer_ruc, 'UTF8')) = 0
          )
        )
        AND (
          notes IS NULL OR (
            char_length(notes) <= 500
            AND position('\x00'::bytea in convert_to(notes, 'UTF8')) = 0
          )
        )
        AND position('\x00'::bytea in convert_to(title, 'UTF8')) = 0
        AND position('\x00'::bytea in convert_to(file_name, 'UTF8')) = 0
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'invite_codes_note_len_check') THEN
    ALTER TABLE public.invite_codes
      ADD CONSTRAINT invite_codes_note_len_check
      CHECK (
        note IS NULL OR (
          char_length(trim(note)) <= 120
          AND position('\x00'::bytea in convert_to(note, 'UTF8')) = 0
        )
      );
  END IF;
END $$;

-- 4. La nota de una deuda se persiste en description (ver financeRepository);
--    se recrea el tope con el máximo canónico de 240 caracteres.
ALTER TABLE public.receivables
  ADD CONSTRAINT receivables_description_check
  CHECK (
    char_length(trim(description)) BETWEEN 1 AND 240
    AND position('\x00'::bytea in convert_to(description, 'UTF8')) = 0
  );

-- 5. La RPC de gasto compartido también debe aceptar los topes nuevos:
--    nota de movimiento 240 y hasta 10 etiquetas.
CREATE OR REPLACE FUNCTION public.create_shared_expense(
  p_account_id uuid,
  p_category_id uuid,
  p_occurred_on date,
  p_own_share bigint,
  p_lent_share bigint,
  p_debtor_name text,
  p_description text,
  p_note text DEFAULT NULL,
  p_tags text[] DEFAULT '{}'::text[]
) RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_receivable_id uuid;
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'no autenticado'; END IF;
  IF p_own_share < 0 THEN RAISE EXCEPTION 'mi parte no puede ser negativa'; END IF;
  IF p_lent_share <= 0 THEN RAISE EXCEPTION 'la parte prestada debe ser positiva'; END IF;
  IF char_length(trim(p_debtor_name)) = 0 THEN RAISE EXCEPTION 'falta quien debe'; END IF;
  IF char_length(trim(p_description)) = 0 THEN RAISE EXCEPTION 'falta descripcion'; END IF;
  IF p_note IS NOT NULL AND char_length(p_note) > 240 THEN RAISE EXCEPTION 'nota demasiado larga'; END IF;
  IF cardinality(p_tags) > 10 THEN RAISE EXCEPTION 'demasiadas tags'; END IF;

  IF NOT EXISTS (SELECT 1 FROM public.accounts WHERE id = p_account_id AND user_id = v_user) THEN
    RAISE EXCEPTION 'billetera no encontrada';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.categories WHERE id = p_category_id AND user_id = v_user AND kind = 'expense') THEN
    RAISE EXCEPTION 'categoria de gasto no encontrada';
  END IF;

  INSERT INTO public.receivables (user_id, debtor_name, description, amount, occurred_on, status)
  VALUES (v_user, trim(p_debtor_name), trim(p_description), p_lent_share, p_occurred_on, 'pending')
  RETURNING id INTO v_receivable_id;

  IF p_own_share > 0 THEN
    INSERT INTO public.transactions (user_id, type, amount, occurred_on, account_id, category_id, note, tags)
    VALUES (v_user, 'expense', p_own_share, p_occurred_on, p_account_id, p_category_id, p_note, p_tags);
  END IF;

  INSERT INTO public.transactions (user_id, type, amount, occurred_on, account_id, receivable_id, note, tags)
  VALUES (v_user, 'receivable_outflow', p_lent_share, p_occurred_on, p_account_id, v_receivable_id, p_note, p_tags);

  RETURN v_receivable_id;
END;
$$;
