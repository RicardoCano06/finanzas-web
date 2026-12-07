-- =============================================================
-- 007_rate_limits_and_quotas.sql (idempotente)
-- Límites de frecuencia y cuotas por usuario aplicados en PostgreSQL.
-- Requiere 001 a 006 aplicadas.
--
-- Las operaciones de servidor (service_role, migraciones, seed, SQL directo
-- sin JWT) quedan exentas para no bloquear procesos administrativos.
-- =============================================================

-- 1. Función trigger común. SECURITY DEFINER para poder contar filas de
--    cualquier usuario sin depender de la RLS del llamante.
CREATE OR REPLACE FUNCTION public.enforce_user_rate_limit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user uuid;
  v_count bigint;
  v_total bigint;
BEGIN
  -- Exención segura: service_role y ejecuciones sin JWT (migraciones, seed,
  -- tareas administrativas). Un usuario autenticado normal nunca cae acá.
  IF coalesce(auth.role(), '') = 'service_role' OR auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  IF TG_TABLE_NAME = 'invite_codes' THEN
    v_user := auth.uid();
  ELSE
    v_user := NEW.user_id;
  END IF;

  -- Serializa inserciones concurrentes del mismo usuario/tabla para que dos
  -- requests simultáneos no puedan pasar ambos el mismo límite.
  PERFORM pg_advisory_xact_lock(hashtextextended(v_user::text || ':' || TG_TABLE_NAME, 0));

  IF TG_TABLE_NAME = 'transactions' THEN
    SELECT count(*) INTO v_count
    FROM public.transactions
    WHERE user_id = v_user AND created_at >= now() - interval '1 minute';
    IF v_count >= 25 THEN
      RAISE EXCEPTION 'RATE_LIMIT: Demasiadas operaciones en poco tiempo. Esperá unos segundos e intentá de nuevo.'
        USING ERRCODE = 'P0001';
    END IF;

    SELECT count(*) INTO v_count
    FROM public.transactions
    WHERE user_id = v_user AND created_at >= date_trunc('day', now());
    IF v_count >= 250 THEN
      RAISE EXCEPTION 'RATE_LIMIT: Demasiadas operaciones en poco tiempo. Esperá unos segundos e intentá de nuevo.'
        USING ERRCODE = 'P0001';
    END IF;

  ELSIF TG_TABLE_NAME = 'documents' THEN
    IF NEW.file_size_bytes > 5242880 THEN
      RAISE EXCEPTION 'QUOTA_EXCEEDED: Alcanzaste el límite permitido para este recurso. El comprobante supera los 5 MB.'
        USING ERRCODE = 'P0001';
    END IF;

    SELECT coalesce(sum(file_size_bytes), 0) INTO v_total
    FROM public.documents
    WHERE user_id = v_user;
    IF v_total + NEW.file_size_bytes > 52428800 THEN
      RAISE EXCEPTION 'QUOTA_EXCEEDED: Alcanzaste el límite permitido para este recurso. Cuota máxima de 50 MB en comprobantes.'
        USING ERRCODE = 'P0001';
    END IF;

    SELECT count(*) INTO v_count
    FROM public.documents
    WHERE user_id = v_user;
    IF v_count >= 150 THEN
      RAISE EXCEPTION 'QUOTA_EXCEEDED: Alcanzaste el límite permitido para este recurso. Máximo de 150 comprobantes.'
        USING ERRCODE = 'P0001';
    END IF;

    SELECT count(*) INTO v_count
    FROM public.documents
    WHERE user_id = v_user AND created_at >= now() - interval '1 minute';
    IF v_count >= 8 THEN
      RAISE EXCEPTION 'RATE_LIMIT: Demasiadas operaciones en poco tiempo. Esperá unos segundos e intentá de nuevo.'
        USING ERRCODE = 'P0001';
    END IF;

    SELECT count(*) INTO v_count
    FROM public.documents
    WHERE user_id = v_user AND created_at >= date_trunc('day', now());
    IF v_count >= 25 THEN
      RAISE EXCEPTION 'RATE_LIMIT: Demasiadas operaciones en poco tiempo. Esperá unos segundos e intentá de nuevo.'
        USING ERRCODE = 'P0001';
    END IF;

  ELSIF TG_TABLE_NAME = 'receivables' THEN
    SELECT count(*) INTO v_count
    FROM public.receivables
    WHERE user_id = v_user AND created_at >= now() - interval '1 minute';
    IF v_count >= 15 THEN
      RAISE EXCEPTION 'RATE_LIMIT: Demasiadas operaciones en poco tiempo. Esperá unos segundos e intentá de nuevo.'
        USING ERRCODE = 'P0001';
    END IF;

    SELECT count(*) INTO v_count
    FROM public.receivables
    WHERE user_id = v_user AND created_at >= date_trunc('day', now());
    IF v_count >= 100 THEN
      RAISE EXCEPTION 'RATE_LIMIT: Demasiadas operaciones en poco tiempo. Esperá unos segundos e intentá de nuevo.'
        USING ERRCODE = 'P0001';
    END IF;

  ELSIF TG_TABLE_NAME = 'accounts' THEN
    SELECT count(*) INTO v_count
    FROM public.accounts
    WHERE user_id = v_user;
    IF v_count >= 15 THEN
      RAISE EXCEPTION 'QUOTA_EXCEEDED: Alcanzaste el límite permitido para este recurso. Máximo de 15 billeteras.'
        USING ERRCODE = 'P0001';
    END IF;

    SELECT count(*) INTO v_count
    FROM public.accounts
    WHERE user_id = v_user AND created_at >= now() - interval '1 minute';
    IF v_count >= 10 THEN
      RAISE EXCEPTION 'RATE_LIMIT: Demasiadas operaciones en poco tiempo. Esperá unos segundos e intentá de nuevo.'
        USING ERRCODE = 'P0001';
    END IF;

  ELSIF TG_TABLE_NAME = 'categories' THEN
    SELECT count(*) INTO v_count
    FROM public.categories
    WHERE user_id = v_user;
    IF v_count >= 40 THEN
      RAISE EXCEPTION 'QUOTA_EXCEEDED: Alcanzaste el límite permitido para este recurso. Máximo de 40 categorías.'
        USING ERRCODE = 'P0001';
    END IF;

    SELECT count(*) INTO v_count
    FROM public.categories
    WHERE user_id = v_user AND created_at >= now() - interval '1 minute';
    IF v_count >= 15 THEN
      RAISE EXCEPTION 'RATE_LIMIT: Demasiadas operaciones en poco tiempo. Esperá unos segundos e intentá de nuevo.'
        USING ERRCODE = 'P0001';
    END IF;

  ELSIF TG_TABLE_NAME = 'savings_goals' THEN
    SELECT count(*) INTO v_count
    FROM public.savings_goals
    WHERE user_id = v_user;
    IF v_count >= 15 THEN
      RAISE EXCEPTION 'QUOTA_EXCEEDED: Alcanzaste el límite permitido para este recurso. Máximo de 15 metas.'
        USING ERRCODE = 'P0001';
    END IF;

    SELECT count(*) INTO v_count
    FROM public.savings_goals
    WHERE user_id = v_user AND created_at >= now() - interval '1 minute';
    IF v_count >= 10 THEN
      RAISE EXCEPTION 'RATE_LIMIT: Demasiadas operaciones en poco tiempo. Esperá unos segundos e intentá de nuevo.'
        USING ERRCODE = 'P0001';
    END IF;

  ELSIF TG_TABLE_NAME = 'recurring_expenses' THEN
    SELECT count(*) INTO v_count
    FROM public.recurring_expenses
    WHERE user_id = v_user;
    IF v_count >= 30 THEN
      RAISE EXCEPTION 'QUOTA_EXCEEDED: Alcanzaste el límite permitido para este recurso. Máximo de 30 gastos fijos.'
        USING ERRCODE = 'P0001';
    END IF;

    SELECT count(*) INTO v_count
    FROM public.recurring_expenses
    WHERE user_id = v_user AND created_at >= now() - interval '1 minute';
    IF v_count >= 15 THEN
      RAISE EXCEPTION 'RATE_LIMIT: Demasiadas operaciones en poco tiempo. Esperá unos segundos e intentá de nuevo.'
        USING ERRCODE = 'P0001';
    END IF;

  ELSIF TG_TABLE_NAME = 'quick_shortcuts' THEN
    SELECT count(*) INTO v_count
    FROM public.quick_shortcuts
    WHERE user_id = v_user;
    IF v_count >= 20 THEN
      RAISE EXCEPTION 'QUOTA_EXCEEDED: Alcanzaste el límite permitido para este recurso. Máximo de 20 atajos rápidos.'
        USING ERRCODE = 'P0001';
    END IF;

    SELECT count(*) INTO v_count
    FROM public.quick_shortcuts
    WHERE user_id = v_user AND created_at >= now() - interval '1 minute';
    IF v_count >= 15 THEN
      RAISE EXCEPTION 'RATE_LIMIT: Demasiadas operaciones en poco tiempo. Esperá unos segundos e intentá de nuevo.'
        USING ERRCODE = 'P0001';
    END IF;

  ELSIF TG_TABLE_NAME = 'invite_codes' THEN
    SELECT count(*) INTO v_count
    FROM public.invite_codes
    WHERE created_by = v_user
      AND used_by IS NULL
      AND (expires_at IS NULL OR expires_at > now());
    IF v_count >= 10 THEN
      RAISE EXCEPTION 'QUOTA_EXCEEDED: Alcanzaste el límite permitido para este recurso. Máximo de 10 invitaciones activas.'
        USING ERRCODE = 'P0001';
    END IF;

    SELECT count(*) INTO v_count
    FROM public.invite_codes
    WHERE created_by = v_user AND created_at >= now() - interval '1 hour';
    IF v_count >= 10 THEN
      RAISE EXCEPTION 'RATE_LIMIT: Demasiadas operaciones en poco tiempo. Esperá unos segundos e intentá de nuevo.'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- 2. Triggers idempotentes BEFORE INSERT en todas las tablas protegidas.
DROP TRIGGER IF EXISTS trg_rate_limit_transactions ON public.transactions;
CREATE TRIGGER trg_rate_limit_transactions
  BEFORE INSERT ON public.transactions
  FOR EACH ROW EXECUTE FUNCTION public.enforce_user_rate_limit();

DROP TRIGGER IF EXISTS trg_rate_limit_documents ON public.documents;
CREATE TRIGGER trg_rate_limit_documents
  BEFORE INSERT ON public.documents
  FOR EACH ROW EXECUTE FUNCTION public.enforce_user_rate_limit();

DROP TRIGGER IF EXISTS trg_rate_limit_receivables ON public.receivables;
CREATE TRIGGER trg_rate_limit_receivables
  BEFORE INSERT ON public.receivables
  FOR EACH ROW EXECUTE FUNCTION public.enforce_user_rate_limit();

DROP TRIGGER IF EXISTS trg_rate_limit_accounts ON public.accounts;
CREATE TRIGGER trg_rate_limit_accounts
  BEFORE INSERT ON public.accounts
  FOR EACH ROW EXECUTE FUNCTION public.enforce_user_rate_limit();

DROP TRIGGER IF EXISTS trg_rate_limit_categories ON public.categories;
CREATE TRIGGER trg_rate_limit_categories
  BEFORE INSERT ON public.categories
  FOR EACH ROW EXECUTE FUNCTION public.enforce_user_rate_limit();

DROP TRIGGER IF EXISTS trg_rate_limit_savings_goals ON public.savings_goals;
CREATE TRIGGER trg_rate_limit_savings_goals
  BEFORE INSERT ON public.savings_goals
  FOR EACH ROW EXECUTE FUNCTION public.enforce_user_rate_limit();

DROP TRIGGER IF EXISTS trg_rate_limit_recurring_expenses ON public.recurring_expenses;
CREATE TRIGGER trg_rate_limit_recurring_expenses
  BEFORE INSERT ON public.recurring_expenses
  FOR EACH ROW EXECUTE FUNCTION public.enforce_user_rate_limit();

DROP TRIGGER IF EXISTS trg_rate_limit_quick_shortcuts ON public.quick_shortcuts;
CREATE TRIGGER trg_rate_limit_quick_shortcuts
  BEFORE INSERT ON public.quick_shortcuts
  FOR EACH ROW EXECUTE FUNCTION public.enforce_user_rate_limit();

DROP TRIGGER IF EXISTS trg_rate_limit_invite_codes ON public.invite_codes;
CREATE TRIGGER trg_rate_limit_invite_codes
  BEFORE INSERT ON public.invite_codes
  FOR EACH ROW EXECUTE FUNCTION public.enforce_user_rate_limit();

-- 3. Política restrictiva de Storage: tamaño individual y MIME permitido.
--    Se combina con las políticas permisivas existentes del dueño del bucket.
DROP POLICY IF EXISTS financial_documents_size_mime_restrict ON storage.objects;
CREATE POLICY financial_documents_size_mime_restrict
  ON storage.objects
  AS RESTRICTIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (
    -- La política solo restringe el bucket de comprobantes; otros buckets
    -- conservan sus propias reglas permisivas.
    bucket_id <> 'financial-documents'
    OR (
      -- Storage puede poblar "size" después del INSERT; en esa instancia usa
      -- "contentLength", que ya viaja en el metadata de la subida.
      coalesce(
        (metadata->>'size')::bigint,
        (metadata->>'contentLength')::bigint,
        0
      ) > 0
      AND coalesce(
        (metadata->>'size')::bigint,
        (metadata->>'contentLength')::bigint,
        0
      ) <= 5242880
      AND (metadata->>'mimetype') = ANY (ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
    )
  );
