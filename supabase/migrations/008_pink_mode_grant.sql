-- =============================================================
-- 008_pink_mode_grant.sql (idempotente)
-- Permiso por persona para elegir el tema rosa (rosita).
-- Solo un administrador lo concede; el usuario nunca puede
-- auto-otorgarselo. Los RPC de administracion exponen el minimo
-- de datos (display_name, role, pink_mode): minimizacion de PII
-- (Ley N. 6534/20).
-- Requiere 002 (protect_profile_role) y 007.
-- =============================================================

-- 1. Columna del permiso -----------------------------------------------------
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS pink_mode boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.profiles.pink_mode IS
  'Permite elegir el tema rosa (rosita) en Apariencia. Lo concede un administrador.';

-- 2. El permiso no es auto-otorgable: igual criterio que el rol --------------
-- El perfil se edita por su dueno (profiles_owner_all), pero el cambio de
-- pink_mode exige rol admin. auth.uid() es NULL para service role y SQL directo.
CREATE OR REPLACE FUNCTION public.protect_profile_pink_mode()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.pink_mode IS DISTINCT FROM OLD.pink_mode THEN
    IF auth.uid() IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.role = 'admin'
    ) THEN
      RAISE EXCEPTION 'Solo un administrador puede conceder o quitar el modo rosita.'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_protect_pink_mode ON public.profiles;
CREATE TRIGGER trg_profiles_protect_pink_mode BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.protect_profile_pink_mode();

-- 3. RPC de administracion (definer: evita politicas amplias sobre profiles) --
-- Lista de personas con el minimo de datos; solo para administradores.
CREATE OR REPLACE FUNCTION public.admin_list_people()
RETURNS TABLE (id uuid, display_name text, role text, pink_mode boolean)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT p.id, p.display_name, p.role, p.pink_mode
  FROM public.profiles p
  WHERE EXISTS (
    SELECT 1 FROM public.profiles a
    WHERE a.id = (SELECT auth.uid()) AND a.role = 'admin'
  )
  ORDER BY p.created_at, p.id;
$$;

REVOKE ALL ON FUNCTION public.admin_list_people() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_people() TO authenticated;

-- Concede o quita el permiso a una persona. Devuelve el estado resultante.
CREATE OR REPLACE FUNCTION public.admin_set_pink_mode(target uuid, enabled boolean)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_updated boolean;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.profiles a
    WHERE a.id = (SELECT auth.uid()) AND a.role = 'admin'
  ) THEN
    RAISE EXCEPTION 'Solo un administrador puede conceder o quitar el modo rosita.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  UPDATE public.profiles
  SET pink_mode = enabled
  WHERE id = target
  RETURNING pink_mode INTO v_updated;

  IF v_updated IS NULL THEN
    RAISE EXCEPTION 'La persona indicada no existe.'
      USING ERRCODE = 'no_data_found';
  END IF;

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_pink_mode(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_pink_mode(uuid, boolean) TO authenticated;
