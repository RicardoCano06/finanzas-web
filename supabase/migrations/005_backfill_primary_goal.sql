-- =============================================================
-- 005_backfill_primary_goal.sql (idempotente)
-- Garantiza una meta principal por usuario con metas activas.
-- =============================================================

WITH candidates AS (
  SELECT DISTINCT ON (user_id) id, user_id
  FROM public.savings_goals
  WHERE status = 'active'
  ORDER BY user_id, created_at, id
)
UPDATE public.savings_goals g
SET is_primary = true
FROM candidates c
WHERE g.id = c.id
  AND NOT EXISTS (
    SELECT 1
    FROM public.savings_goals p
    WHERE p.user_id = g.user_id AND p.is_primary = true
  );
