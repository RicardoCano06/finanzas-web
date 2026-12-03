\set ON_ERROR_STOP on
\pset null '(null)'

SELECT '=== PUNTO 2: usuario creado DESPUES de la migracion ===' AS check;

INSERT INTO auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at)
VALUES ('11111111-1111-1111-1111-111111111111','00000000-0000-0000-0000-000000000000','authenticated','authenticated','ricardo@example.com','', now(), now(), now());

SELECT 'profile' AS entidad, count(*)::text AS n FROM public.profiles WHERE id='11111111-1111-1111-1111-111111111111'
UNION ALL SELECT 'accounts(3)', count(*)::text FROM public.accounts WHERE user_id='11111111-1111-1111-1111-111111111111'
UNION ALL SELECT 'categories(8)', count(*)::text FROM public.categories WHERE user_id='11111111-1111-1111-1111-111111111111'
UNION ALL SELECT 'savings_goals(1)', count(*)::text FROM public.savings_goals WHERE user_id='11111111-1111-1111-1111-111111111111'
UNION ALL SELECT 'quick_shortcuts(3)', count(*)::text FROM public.quick_shortcuts WHERE user_id='11111111-1111-1111-1111-111111111111';

SELECT 'nombres billeteras' AS check, string_agg(name, ', ' ORDER BY sort_order) FROM public.accounts WHERE user_id='11111111-1111-1111-1111-111111111111';
SELECT 'meta inicial' AS check, title, target_amount::text FROM public.savings_goals WHERE user_id='11111111-1111-1111-1111-111111111111';
SELECT 'sueldo default' AS check, default_monthly_income::text FROM public.profiles WHERE id='11111111-1111-1111-1111-111111111111';

SELECT '=== PUNTO 1: auth.uid() + RPC atomicos + RLS ===' AS check;

-- segundo usuario para probar aislamiento RLS
INSERT INTO auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at)
VALUES ('22222222-2222-2222-2222-222222222222','00000000-0000-0000-0000-000000000000','authenticated','authenticated','otro@example.com','', now(), now(), now());

SET ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', false);

SELECT 'auth.uid()' AS check, auth.uid()::text;

-- create_shared_expense atomico
SELECT 'create_shared_expense receivable_id' AS check,
  public.create_shared_expense(
    (SELECT id FROM public.accounts WHERE user_id='11111111-1111-1111-1111-111111111111' AND kind='bank_qr'),
    (SELECT id FROM public.categories WHERE user_id='11111111-1111-1111-1111-111111111111' AND kind='expense' AND name='Comida'),
    CURRENT_DATE, 25000, 25000, 'Juan', 'Cena', NULL, ARRAY['oficina'])::text;

SELECT 'movimientos tras gasto compartido' AS check,
  (SELECT count(*)::text FROM public.transactions WHERE user_id='11111111-1111-1111-1111-111111111111' AND type='expense') || ' expense, ' ||
  (SELECT count(*)::text FROM public.transactions WHERE user_id='11111111-1111-1111-1111-111111111111' AND type='receivable_outflow') || ' receivable_outflow';
SELECT 'por cobrar pendiente' AS check, amount::text FROM public.receivables WHERE user_id='11111111-1111-1111-1111-111111111111' AND status='pending';

-- settle_receivable atomico
SELECT public.settle_receivable(
  (SELECT id FROM public.receivables WHERE user_id='11111111-1111-1111-1111-111111111111' AND status='pending' LIMIT 1),
  (SELECT id FROM public.accounts WHERE user_id='11111111-1111-1111-1111-111111111111' AND kind='bank_qr'),
  CURRENT_DATE);

SELECT 'receivable settled' AS check, status FROM public.receivables WHERE user_id='11111111-1111-1111-1111-111111111111';
SELECT 'receivable_repayment' AS check, count(*)::text FROM public.transactions WHERE user_id='11111111-1111-1111-1111-111111111111' AND type='receivable_repayment';

-- aislamiento RLS
SELECT 'RLS aislamiento' AS check,
  'user1 ve ' || (SELECT count(*)::text FROM public.transactions WHERE user_id='11111111-1111-1111-1111-111111111111') ||
  ' propios; total visibles=' || (SELECT count(*)::text FROM public.transactions);
RESET ROLE;
