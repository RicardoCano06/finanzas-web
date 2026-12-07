-- =============================================================
-- 003_anonymous_profiles_and_invites.sql (idempotente)
-- Registro con alias explícito: nunca deriva el nombre del correo.
-- Requiere 002_multiuser_and_documents.sql.
-- =============================================================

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
  IF v_invite_code = '' THEN
    RAISE EXCEPTION 'Se requiere un código de invitación válido para registrarse.' USING ERRCODE = 'check_violation';
  END IF;

  UPDATE public.invite_codes
  SET used_by = NEW.id,
      used_at = now()
  WHERE code = v_invite_code
    AND used_by IS NULL
    AND (expires_at IS NULL OR expires_at > now())
  RETURNING id INTO v_invite_id;

  IF v_invite_id IS NULL THEN
    RAISE EXCEPTION 'El código de invitación es inválido, expiró o ya fue utilizado.' USING ERRCODE = 'check_violation';
  END IF;

  -- Usar únicamente el alias explícito enviado por el usuario o 'Usuario' por defecto (nunca derivar del correo)
  v_display_name := COALESCE(
    NULLIF(trim(NEW.raw_user_meta_data->>'display_name'), ''),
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
    (NEW.id, 'Ingreso Extra', 'income', 'plus-circle', '#34d399', 2),
    (NEW.id, 'Servicios / Fijos', 'expense', 'receipt', '#8b5cf6', 3),
    (NEW.id, 'Salidas', 'expense', 'coffee', '#ec4899', 4),
    (NEW.id, 'Gym / Salud', 'expense', 'dumbbell', '#14b8a6', 5),
    (NEW.id, 'Varios', 'expense', 'package', '#64748b', 6)
  ON CONFLICT (user_id, kind, name) DO NOTHING;

  INSERT INTO public.categories (user_id, name, kind, icon, color, sort_order)
  VALUES (NEW.id, 'Comida', 'expense', 'utensils', '#f59e0b', 1)
  RETURNING id INTO v_cat_comida;

  INSERT INTO public.categories (user_id, name, kind, icon, color, sort_order)
  VALUES (NEW.id, 'Transporte / Bolt', 'expense', 'car', '#3b82f6', 2)
  RETURNING id INTO v_cat_transporte;

  INSERT INTO public.quick_shortcuts (user_id, title, amount, account_id, category_id, note, sort_order) VALUES
    (NEW.id, 'Almuerzo', NULL, v_bank_id, v_cat_comida, 'Almuerzo', 1),
    (NEW.id, 'Bolt', NULL, v_bank_id, v_cat_transporte, 'Viaje Bolt', 2),
    (NEW.id, 'Combustible', NULL, v_bank_id, v_cat_transporte, 'Carga combustible', 3);

  RETURN NEW;
END;
$$;
