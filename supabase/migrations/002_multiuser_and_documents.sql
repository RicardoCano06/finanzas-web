-- =============================================================
-- 002_multiuser_and_documents.sql (idempotente)
-- Multi-usuario con invitaciones de un solo uso + boveda de comprobantes.
-- Requiere 001_initial_schema.sql aplicado.
-- =============================================================

-- 1. Perfiles: rol y onboarding ------------------------------------------------
-- Se detecta si la columna ya existia para que un segundo run NO promueva
-- a "admin" a los miembros creados despues de la migracion (idempotencia real).
DO $migration$
DECLARE
  v_has_role boolean;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = 'role'
  ) INTO v_has_role;

  ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS role text NOT NULL DEFAULT 'member';
  ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS onboarding_completed boolean NOT NULL DEFAULT false;

  IF NOT v_has_role THEN
    -- Solo la primera aplicacion: el fundador (y datos previos) conservan acceso.
    UPDATE public.profiles
    SET onboarding_completed = true,
        role = 'admin'
    WHERE created_at < now();
  END IF;
END
$migration$;

DO $constraints$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'profiles_role_check') THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_role_check CHECK (role IN ('admin', 'member'));
  END IF;
END
$constraints$;

-- El perfil es editable por su dueno, pero el rol NO: sin esto un miembro
-- podria autopromoverse a admin y leer/crear invitaciones (escalada de privilegios).
CREATE OR REPLACE FUNCTION public.protect_profile_role()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.role IS DISTINCT FROM OLD.role THEN
    -- auth.uid() es NULL para el service role, migraciones y SQL directo.
    IF auth.uid() IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.role = 'admin'
    ) THEN
      RAISE EXCEPTION 'Solo un administrador puede cambiar roles.'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_protect_role ON public.profiles;
CREATE TRIGGER trg_profiles_protect_role BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.protect_profile_role();

-- 2. Codigos de invitacion (UNC: solo admins; nunca legible por anon) ---------
CREATE TABLE IF NOT EXISTS public.invite_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE CHECK (code ~ '^[A-Z0-9-]{6,24}$'),
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  note text NULL CHECK (note IS NULL OR char_length(note) <= 80),
  used_by uuid NULL UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL,
  used_at timestamptz NULL,
  expires_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.invite_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invite_codes FORCE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.invite_codes FROM anon;

DROP POLICY IF EXISTS "invite_codes_admin_all" ON public.invite_codes;
CREATE POLICY "invite_codes_admin_all" ON public.invite_codes
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = (SELECT auth.uid()) AND p.role = 'admin'
    )
  )
  WITH CHECK (
    created_by = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = (SELECT auth.uid()) AND p.role = 'admin'
    )
  );

-- Verificacion sin exponer la tabla (solo devuelve boolean).
CREATE OR REPLACE FUNCTION public.validate_invite_code(p_code text)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.invite_codes
    WHERE code = upper(trim(COALESCE(p_code, '')))
      AND used_by IS NULL
      AND (expires_at IS NULL OR expires_at > now())
  );
$$;

REVOKE ALL ON FUNCTION public.validate_invite_code(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.validate_invite_code(text) TO anon, authenticated;

-- 3. Alta de usuario: onboarding neutro + consumo atomico de invitacion ------
-- La invitacion es obligatoria SIEMPRE, sin depender de "Confirm email":
-- el alta solo es posible llamando a auth.signUp con metadata invite_code.
-- Las cuentas creadas desde el panel de Supabase deben enviar esa metadata
-- (o usar el service role para un seed controlado).
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_invite_code text;
  v_invite_id uuid;
  v_display_name text;
  v_bank_id uuid;
  v_cat_comida uuid;
  v_cat_transporte uuid;
BEGIN
  v_invite_code := upper(trim(COALESCE(NEW.raw_user_meta_data->>'invite_code', '')));

  IF v_invite_code <> '' THEN
    UPDATE public.invite_codes
    SET used_by = NEW.id,
        used_at = now()
    WHERE code = v_invite_code
      AND used_by IS NULL
      AND (expires_at IS NULL OR expires_at > now())
    RETURNING id INTO v_invite_id;

    IF v_invite_id IS NULL THEN
      RAISE EXCEPTION 'El codigo de invitacion es invalido, expiro o ya fue utilizado.'
        USING ERRCODE = 'check_violation';
    END IF;
  ELSE
    RAISE EXCEPTION 'Se requiere un codigo de invitacion valido para registrarse.'
      USING ERRCODE = 'check_violation';
  END IF;

  v_display_name := COALESCE(
    NULLIF(trim(NEW.raw_user_meta_data->>'display_name'), ''),
    NULLIF(split_part(COALESCE(NEW.email, ''), '@', 1), ''),
    'Usuario'
  );

  INSERT INTO public.profiles (
    id,
    display_name,
    default_monthly_income,
    default_monthly_savings,
    tracking_start_month,
    role,
    onboarding_completed
  )
  VALUES (
    NEW.id,
    left(v_display_name, 60),
    0,
    0,
    date_trunc('month', CURRENT_DATE)::date,
    'member',
    false
  )
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.accounts (user_id, name, kind, icon, color, sort_order)
  VALUES (NEW.id, 'Banco / QR', 'bank_qr', 'landmark', '#10b981', 1)
  RETURNING id INTO v_bank_id;

  INSERT INTO public.accounts (user_id, name, kind, icon, color, sort_order) VALUES
    (NEW.id, 'Efectivo', 'cash', 'banknote', '#f59e0b', 2),
    (NEW.id, 'Alcancía', 'savings', 'piggy-bank', '#3b82f6', 3);

  INSERT INTO public.categories (user_id, name, kind, icon, color, sort_order) VALUES
    (NEW.id, 'Sueldo', 'income', 'briefcase', '#10b981', 1),
    (NEW.id, 'Ingreso Extra', 'income', 'plus-circle', '#34d399', 2)
  ON CONFLICT (user_id, kind, name) DO NOTHING;

  INSERT INTO public.categories (user_id, name, kind, icon, color, sort_order)
  VALUES (NEW.id, 'Comida', 'expense', 'utensils', '#f59e0b', 1)
  RETURNING id INTO v_cat_comida;

  INSERT INTO public.categories (user_id, name, kind, icon, color, sort_order)
  VALUES (NEW.id, 'Transporte / Bolt', 'expense', 'car', '#3b82f6', 2)
  RETURNING id INTO v_cat_transporte;

  INSERT INTO public.categories (user_id, name, kind, icon, color, sort_order) VALUES
    (NEW.id, 'Servicios / Fijos', 'expense', 'receipt', '#8b5cf6', 3),
    (NEW.id, 'Salidas', 'expense', 'coffee', '#ec4899', 4),
    (NEW.id, 'Gym / Salud', 'expense', 'dumbbell', '#14b8a6', 5),
    (NEW.id, 'Varios', 'expense', 'package', '#64748b', 6)
  ON CONFLICT (user_id, kind, name) DO NOTHING;

  INSERT INTO public.quick_shortcuts (user_id, title, amount, account_id, category_id, note, sort_order) VALUES
    (NEW.id, 'Almuerzo', NULL, v_bank_id, v_cat_comida, 'Almuerzo', 1),
    (NEW.id, 'Bolt', NULL, v_bank_id, v_cat_transporte, 'Viaje Bolt', 2),
    (NEW.id, 'Combustible', NULL, v_bank_id, v_cat_transporte, 'Carga combustible', 3);

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 4. Boveda documental --------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  transaction_id uuid NULL REFERENCES public.transactions(id) ON DELETE SET NULL,
  doc_type text NOT NULL CHECK (doc_type IN ('pay_stub', 'invoice', 'receipt', 'other')),
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 1 AND 100),
  issuer_name text NULL CHECK (issuer_name IS NULL OR char_length(issuer_name) <= 80),
  issuer_ruc text NULL CHECK (issuer_ruc IS NULL OR issuer_ruc ~ '^[0-9]{5,10}-[0-9]$'),
  document_date date NOT NULL DEFAULT CURRENT_DATE,
  total_amount bigint NULL CHECK (total_amount IS NULL OR total_amount >= 0),
  iva_10_amount bigint NULL CHECK (iva_10_amount IS NULL OR iva_10_amount >= 0),
  iva_5_amount bigint NULL CHECK (iva_5_amount IS NULL OR iva_5_amount >= 0),
  storage_path text NOT NULL UNIQUE CHECK (storage_path LIKE (user_id::text || '/%')),
  file_name text NOT NULL CHECK (char_length(trim(file_name)) BETWEEN 1 AND 140),
  mime_type text NOT NULL CHECK (mime_type IN ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')),
  file_size_bytes integer NOT NULL CHECK (file_size_bytes BETWEEN 1 AND 10485760),
  sha256_hex text NOT NULL CHECK (sha256_hex ~ '^[0-9a-f]{64}$'),
  notes text NULL CHECK (notes IS NULL OR char_length(notes) <= 200),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, sha256_hex)
);

CREATE INDEX IF NOT EXISTS idx_documents_user_date ON public.documents (user_id, document_date DESC);
CREATE INDEX IF NOT EXISTS idx_documents_transaction ON public.documents (user_id, transaction_id) WHERE transaction_id IS NOT NULL;

DROP TRIGGER IF EXISTS trg_documents_updated_at ON public.documents;
CREATE TRIGGER trg_documents_updated_at BEFORE UPDATE ON public.documents
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Propiedad del movimiento vinculado: la FK no alcanza (seria cross-tenant).
-- Trigger SECURITY INVOKER: la RLS del llamante restringe transactions a su user_id.
CREATE OR REPLACE FUNCTION public.validate_document_transaction_owner()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.transaction_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.transactions t
    WHERE t.id = NEW.transaction_id AND t.user_id = NEW.user_id
  ) THEN
    RAISE EXCEPTION 'El movimiento vinculado no pertenece al usuario.'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_documents_owner ON public.documents;
CREATE TRIGGER trg_documents_owner BEFORE INSERT OR UPDATE ON public.documents
  FOR EACH ROW EXECUTE FUNCTION public.validate_document_transaction_owner();

ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.documents FORCE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.documents FROM anon;

DROP POLICY IF EXISTS "documents_owner_all" ON public.documents;
CREATE POLICY "documents_owner_all" ON public.documents
  FOR ALL TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.documents TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.invite_codes TO authenticated;

-- 5. Bucket privado y politicas de Storage -----------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'financial-documents',
  'financial-documents',
  false,
  10485760,
  ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "docs_owner_select" ON storage.objects;
CREATE POLICY "docs_owner_select" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'financial-documents' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);

DROP POLICY IF EXISTS "docs_owner_insert" ON storage.objects;
CREATE POLICY "docs_owner_insert" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'financial-documents' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);

DROP POLICY IF EXISTS "docs_owner_update" ON storage.objects;
CREATE POLICY "docs_owner_update" ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'financial-documents' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text)
  WITH CHECK (bucket_id = 'financial-documents' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);

DROP POLICY IF EXISTS "docs_owner_delete" ON storage.objects;
CREATE POLICY "docs_owner_delete" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'financial-documents' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);
