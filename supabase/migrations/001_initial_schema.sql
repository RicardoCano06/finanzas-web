-- =============================================================
-- 001_initial_schema.sql  (idempotente)
-- PWA finanzas personales en Guaraníes (₲) — PostgreSQL + Supabase Auth + RLS
-- Aplicar: supabase db push  (o vía MCP de Supabase si está conectado)
-- =============================================================
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Perfil y reglas financieras del usuario
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name text NOT NULL DEFAULT 'Ricardo' CHECK (char_length(trim(display_name)) BETWEEN 1 AND 60),
  default_monthly_income bigint NOT NULL DEFAULT 3185000 CHECK (default_monthly_income >= 0),
  default_monthly_savings bigint NOT NULL DEFAULT 800000 CHECK (default_monthly_savings >= 0),
  ant_expense_threshold bigint NOT NULL DEFAULT 50000 CHECK (ant_expense_threshold >= 0),
  tracking_start_month date NOT NULL DEFAULT '2026-12-01',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Billeteras / Cuentas (Banco/QR, Efectivo, Alcancía)
CREATE TABLE IF NOT EXISTS public.accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 40),
  kind text NOT NULL CHECK (kind IN ('bank_qr', 'cash', 'savings')),
  initial_balance bigint NOT NULL DEFAULT 0,
  icon text NOT NULL DEFAULT 'wallet',
  color text NOT NULL DEFAULT '#10b981',
  sort_order integer NOT NULL DEFAULT 0,
  is_archived boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, name)
);

-- 3. Categorías de ingresos y gastos
CREATE TABLE IF NOT EXISTS public.categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 40),
  kind text NOT NULL CHECK (kind IN ('expense', 'income')),
  icon text NOT NULL DEFAULT 'tag',
  color text NOT NULL DEFAULT '#64748b',
  sort_order integer NOT NULL DEFAULT 0,
  is_archived boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, kind, name)
);

-- 4. Metas de ahorro (ej. Xiaomi POCO F8 Pro)
CREATE TABLE IF NOT EXISTS public.savings_goals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 1 AND 80),
  target_amount bigint NOT NULL CHECK (target_amount > 0),
  target_date date NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'archived')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 5. Gastos fijos mensuales
CREATE TABLE IF NOT EXISTS public.recurring_expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE RESTRICT,
  category_id uuid NOT NULL REFERENCES public.categories(id) ON DELETE RESTRICT,
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 1 AND 80),
  amount bigint NOT NULL CHECK (amount > 0),
  due_day smallint NOT NULL CHECK (due_day BETWEEN 1 AND 31),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 6. Atajos rápidos de 1 toque
CREATE TABLE IF NOT EXISTS public.quick_shortcuts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 1 AND 40),
  amount bigint NULL CHECK (amount IS NULL OR amount > 0),
  account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  category_id uuid NOT NULL REFERENCES public.categories(id) ON DELETE CASCADE,
  note text NULL CHECK (note IS NULL OR char_length(note) <= 120),
  tags text[] NOT NULL DEFAULT '{}' CHECK (cardinality(tags) <= 8),
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 7. Gastos compartidos / Reembolsos pendientes ("Por cobrar")
CREATE TABLE IF NOT EXISTS public.receivables (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  debtor_name text NOT NULL CHECK (char_length(trim(debtor_name)) BETWEEN 1 AND 60),
  description text NOT NULL CHECK (char_length(trim(description)) BETWEEN 1 AND 120),
  amount bigint NOT NULL CHECK (amount > 0),
  occurred_on date NOT NULL DEFAULT CURRENT_DATE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'settled', 'cancelled')),
  settled_on date NULL,
  settled_account_id uuid NULL REFERENCES public.accounts(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT receivables_settled_consistency CHECK (
    (status = 'settled' AND settled_on IS NOT NULL AND settled_account_id IS NOT NULL)
    OR
    (status IN ('pending', 'cancelled'))
  )
);

-- 8. Libro mayor unificado (única fuente de verdad de saldos)
CREATE TABLE IF NOT EXISTS public.transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN (
    'income',
    'expense',
    'transfer',
    'savings_contribution',
    'receivable_outflow',
    'receivable_repayment'
  )),
  amount bigint NOT NULL CHECK (amount > 0),
  occurred_on date NOT NULL DEFAULT CURRENT_DATE,
  account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE RESTRICT,
  destination_account_id uuid NULL REFERENCES public.accounts(id) ON DELETE RESTRICT,
  category_id uuid NULL REFERENCES public.categories(id) ON DELETE RESTRICT,
  savings_goal_id uuid NULL REFERENCES public.savings_goals(id) ON DELETE RESTRICT,
  recurring_expense_id uuid NULL REFERENCES public.recurring_expenses(id) ON DELETE SET NULL,
  receivable_id uuid NULL REFERENCES public.receivables(id) ON DELETE CASCADE,
  note text NULL CHECK (note IS NULL OR char_length(note) <= 160),
  tags text[] NOT NULL DEFAULT '{}' CHECK (cardinality(tags) <= 8),
  is_monthly_salary boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT transactions_shape_consistency CHECK (
    (type IN ('income', 'expense')
      AND category_id IS NOT NULL
      AND destination_account_id IS NULL
      AND savings_goal_id IS NULL
      AND receivable_id IS NULL)
    OR
    (type = 'transfer'
      AND destination_account_id IS NOT NULL
      AND destination_account_id <> account_id
      AND category_id IS NULL
      AND savings_goal_id IS NULL
      AND receivable_id IS NULL)
    OR
    (type = 'savings_contribution'
      AND destination_account_id IS NOT NULL
      AND destination_account_id <> account_id
      AND savings_goal_id IS NOT NULL
      AND category_id IS NULL
      AND receivable_id IS NULL)
    OR
    (type IN ('receivable_outflow', 'receivable_repayment')
      AND receivable_id IS NOT NULL
      AND category_id IS NULL
      AND destination_account_id IS NULL
      AND savings_goal_id IS NULL)
  )
);

-- Índices de consulta y unicidad mensual
CREATE INDEX IF NOT EXISTS idx_transactions_user_date ON public.transactions (user_id, occurred_on DESC);
CREATE INDEX IF NOT EXISTS idx_transactions_account ON public.transactions (user_id, account_id);
CREATE INDEX IF NOT EXISTS idx_transactions_goal ON public.transactions (user_id, savings_goal_id) WHERE savings_goal_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_transactions_tags ON public.transactions USING GIN (tags);
CREATE INDEX IF NOT EXISTS idx_receivables_user_status ON public.receivables (user_id, status, occurred_on DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_transactions_unique_monthly_salary
  ON public.transactions (user_id, ((EXTRACT(YEAR FROM occurred_on))::int), ((EXTRACT(MONTH FROM occurred_on))::int))
  WHERE is_monthly_salary = true;

CREATE UNIQUE INDEX IF NOT EXISTS idx_transactions_unique_recurring_month
  ON public.transactions (user_id, recurring_expense_id, ((EXTRACT(YEAR FROM occurred_on))::int), ((EXTRACT(MONTH FROM occurred_on))::int))
  WHERE recurring_expense_id IS NOT NULL;

-- Trigger genérico de updated_at
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_accounts_updated_at ON public.accounts;
CREATE TRIGGER trg_accounts_updated_at BEFORE UPDATE ON public.accounts FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_savings_goals_updated_at ON public.savings_goals;
CREATE TRIGGER trg_savings_goals_updated_at BEFORE UPDATE ON public.savings_goals FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_recurring_expenses_updated_at ON public.recurring_expenses;
CREATE TRIGGER trg_recurring_expenses_updated_at BEFORE UPDATE ON public.recurring_expenses FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_receivables_updated_at ON public.receivables;
CREATE TRIGGER trg_receivables_updated_at BEFORE UPDATE ON public.receivables FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_transactions_updated_at ON public.transactions;
CREATE TRIGGER trg_transactions_updated_at BEFORE UPDATE ON public.transactions FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Bootstrap inicial al crear el usuario en auth.users
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_bank_id uuid;
  v_cash_id uuid;
  v_savings_id uuid;
  v_cat_comida uuid;
  v_cat_transporte uuid;
BEGIN
  INSERT INTO public.profiles (id) VALUES (NEW.id) ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.accounts (user_id, name, kind, icon, color, sort_order)
  VALUES (NEW.id, 'Banco / QR', 'bank_qr', 'landmark', '#10b981', 1)
  RETURNING id INTO v_bank_id;

  INSERT INTO public.accounts (user_id, name, kind, icon, color, sort_order)
  VALUES (NEW.id, 'Efectivo', 'cash', 'banknote', '#f59e0b', 2)
  RETURNING id INTO v_cash_id;

  INSERT INTO public.accounts (user_id, name, kind, icon, color, sort_order)
  VALUES (NEW.id, 'Alcancía', 'savings', 'piggy-bank', '#3b82f6', 3)
  RETURNING id INTO v_savings_id;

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

  INSERT INTO public.savings_goals (user_id, title, target_amount, target_date, status)
  VALUES (NEW.id, 'Xiaomi POCO F8 Pro (256 GB)', 3200000, '2027-04-30', 'active');

  INSERT INTO public.quick_shortcuts (user_id, title, amount, account_id, category_id, note, sort_order) VALUES
    (NEW.id, 'Almuerzo', 25000, v_bank_id, v_cat_comida, 'Almuerzo', 1),
    (NEW.id, 'Bolt', NULL, v_bank_id, v_cat_transporte, 'Viaje Bolt', 2),
    (NEW.id, 'Combustible', 50000, v_bank_id, v_cat_transporte, 'Carga combustible', 3);

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Row Level Security (RLS) forzado en todas las tablas
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles FORCE ROW LEVEL SECURITY;

ALTER TABLE public.accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounts FORCE ROW LEVEL SECURITY;

ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories FORCE ROW LEVEL SECURITY;

ALTER TABLE public.savings_goals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.savings_goals FORCE ROW LEVEL SECURITY;

ALTER TABLE public.recurring_expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recurring_expenses FORCE ROW LEVEL SECURITY;

ALTER TABLE public.quick_shortcuts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quick_shortcuts FORCE ROW LEVEL SECURITY;

ALTER TABLE public.receivables ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.receivables FORCE ROW LEVEL SECURITY;

ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "profiles_owner_all" ON public.profiles;
CREATE POLICY "profiles_owner_all" ON public.profiles
  FOR ALL USING ((SELECT auth.uid()) = id) WITH CHECK ((SELECT auth.uid()) = id);

DROP POLICY IF EXISTS "accounts_owner_all" ON public.accounts;
CREATE POLICY "accounts_owner_all" ON public.accounts
  FOR ALL USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "categories_owner_all" ON public.categories;
CREATE POLICY "categories_owner_all" ON public.categories
  FOR ALL USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "savings_goals_owner_all" ON public.savings_goals;
CREATE POLICY "savings_goals_owner_all" ON public.savings_goals
  FOR ALL USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "recurring_expenses_owner_all" ON public.recurring_expenses;
CREATE POLICY "recurring_expenses_owner_all" ON public.recurring_expenses
  FOR ALL USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "quick_shortcuts_owner_all" ON public.quick_shortcuts;
CREATE POLICY "quick_shortcuts_owner_all" ON public.quick_shortcuts
  FOR ALL USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "receivables_owner_all" ON public.receivables;
CREATE POLICY "receivables_owner_all" ON public.receivables
  FOR ALL USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "transactions_owner_all" ON public.transactions;
CREATE POLICY "transactions_owner_all" ON public.transactions
  FOR ALL USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);

-- =============================================================
-- Adiciones idempotentes: operaciones atómicas y privilegios
-- (RLS sigue aplicando al llamante: SECURITY INVOKER)
-- =============================================================

-- Privilegios explícitos: solo usuarios autenticados; RLS restringe por propietario.
REVOKE ALL ON public.profiles FROM anon;
REVOKE ALL ON public.accounts FROM anon;
REVOKE ALL ON public.categories FROM anon;
REVOKE ALL ON public.savings_goals FROM anon;
REVOKE ALL ON public.recurring_expenses FROM anon;
REVOKE ALL ON public.quick_shortcuts FROM anon;
REVOKE ALL ON public.receivables FROM anon;
REVOKE ALL ON public.transactions FROM anon;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.accounts TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.categories TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.savings_goals TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.recurring_expenses TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.quick_shortcuts TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.receivables TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.transactions TO authenticated;

-- Gasto compartido atómico:
--   expense (mi parte) + receivable (parte prestada) + receivable_outflow (salida prestada)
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
  IF p_note IS NOT NULL AND char_length(p_note) > 160 THEN RAISE EXCEPTION 'nota demasiado larga'; END IF;
  IF cardinality(p_tags) > 8 THEN RAISE EXCEPTION 'demasiadas tags'; END IF;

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

-- Liquidación de reembolso atómica:
--   receivable -> settled + receivable_repayment
CREATE OR REPLACE FUNCTION public.settle_receivable(
  p_receivable_id uuid,
  p_settled_account_id uuid,
  p_settled_on date DEFAULT CURRENT_DATE
) RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_rec public.receivables%ROWTYPE;
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'no autenticado'; END IF;

  SELECT * INTO v_rec FROM public.receivables
  WHERE id = p_receivable_id AND user_id = v_user
  FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'reembolso no encontrado'; END IF;
  IF v_rec.status <> 'pending' THEN RAISE EXCEPTION 'el reembolso no esta pendiente'; END IF;

  IF NOT EXISTS (SELECT 1 FROM public.accounts WHERE id = p_settled_account_id AND user_id = v_user) THEN
    RAISE EXCEPTION 'billetera no encontrada';
  END IF;

  UPDATE public.receivables
  SET status = 'settled', settled_on = p_settled_on, settled_account_id = p_settled_account_id
  WHERE id = p_receivable_id;

  INSERT INTO public.transactions (user_id, type, amount, occurred_on, account_id, receivable_id, note)
  VALUES (v_rec.user_id, 'receivable_repayment', v_rec.amount, p_settled_on, p_settled_account_id, p_receivable_id,
          'Reembolso: ' || v_rec.description);
END;
$$;

REVOKE ALL ON FUNCTION public.create_shared_expense(uuid, uuid, date, bigint, bigint, text, text, text, text[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.create_shared_expense(uuid, uuid, date, bigint, bigint, text, text, text, text[]) FROM anon;
GRANT EXECUTE ON FUNCTION public.create_shared_expense(uuid, uuid, date, bigint, bigint, text, text, text, text[]) TO authenticated;

REVOKE ALL ON FUNCTION public.settle_receivable(uuid, uuid, date) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.settle_receivable(uuid, uuid, date) FROM anon;
GRANT EXECUTE ON FUNCTION public.settle_receivable(uuid, uuid, date) TO authenticated;
