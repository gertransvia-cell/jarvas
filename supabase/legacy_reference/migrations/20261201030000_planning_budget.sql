-- Planejamento Orçamentário: dados próprios, sem gravar nos módulos financeiros de origem.
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS public.planning_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 100),
  position integer NOT NULL DEFAULT 0,
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, id)
);

CREATE TABLE IF NOT EXISTS public.planning_subcategories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  category_id uuid NOT NULL,
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 100),
  position integer NOT NULL DEFAULT 0,
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, id),
  UNIQUE (user_id, category_id, id),
  CONSTRAINT planning_subcategories_category_owner_fk
    FOREIGN KEY (user_id, category_id) REFERENCES public.planning_categories(user_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public.planning_forecasts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  category_id uuid NOT NULL,
  subcategory_id uuid,
  period text NOT NULL CHECK (period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  title text NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 160),
  planned_cents bigint NOT NULL DEFAULT 0 CHECK (planned_cents >= 0),
  actual_cents bigint CHECK (actual_cents IS NULL OR actual_cents >= 0),
  actual_period text CHECK (actual_period IS NULL OR actual_period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  status text NOT NULL DEFAULT 'estimated'
    CHECK (status IN ('estimated','confirmed','changed','cancelled','realized')),
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, id),
  CONSTRAINT planning_forecasts_category_owner_fk
    FOREIGN KEY (user_id, category_id) REFERENCES public.planning_categories(user_id, id) ON DELETE RESTRICT,
  CONSTRAINT planning_forecasts_subcategory_owner_fk
    FOREIGN KEY (user_id, category_id, subcategory_id)
    REFERENCES public.planning_subcategories(user_id, category_id, id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS public.planning_benefits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 120),
  benefit_type text NOT NULL DEFAULT 'other'
    CHECK (benefit_type IN ('food','gas','transport','social','health','other')),
  provider text NOT NULL DEFAULT '',
  opening_balance_cents bigint NOT NULL DEFAULT 0 CHECK (opening_balance_cents >= 0),
  valid_through text CHECK (valid_through IS NULL OR valid_through ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, id)
);

CREATE TABLE IF NOT EXISTS public.planning_benefit_categories (
  user_id uuid NOT NULL DEFAULT auth.uid(),
  benefit_id uuid NOT NULL,
  category_id uuid NOT NULL,
  PRIMARY KEY (user_id, benefit_id, category_id),
  CONSTRAINT planning_benefit_categories_benefit_owner_fk
    FOREIGN KEY (user_id, benefit_id) REFERENCES public.planning_benefits(user_id, id) ON DELETE CASCADE,
  CONSTRAINT planning_benefit_categories_category_owner_fk
    FOREIGN KEY (user_id, category_id) REFERENCES public.planning_categories(user_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public.planning_benefit_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  benefit_id uuid NOT NULL,
  period text NOT NULL CHECK (period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  actual_period text CHECK (actual_period IS NULL OR actual_period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  movement_type text NOT NULL CHECK (movement_type IN ('credit','use','expiry')),
  category_id uuid,
  planned_cents bigint NOT NULL DEFAULT 0 CHECK (planned_cents >= 0),
  actual_cents bigint CHECK (actual_cents IS NULL OR actual_cents >= 0),
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, id),
  CONSTRAINT planning_benefit_movements_benefit_owner_fk
    FOREIGN KEY (user_id, benefit_id) REFERENCES public.planning_benefits(user_id, id) ON DELETE CASCADE,
  CONSTRAINT planning_benefit_movements_category_owner_fk
    FOREIGN KEY (user_id, category_id) REFERENCES public.planning_categories(user_id, id) ON DELETE RESTRICT,
  CONSTRAINT planning_benefit_movements_use_category_ck
    CHECK (movement_type <> 'use' OR category_id IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS public.planning_credit_uses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  period text NOT NULL CHECK (period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  amount_cents bigint NOT NULL CHECK (amount_cents > 0),
  source text NOT NULL CHECK (source IN ('credit-card','loan','overdraft','other')),
  purpose text NOT NULL CHECK (purpose IN ('cover-month','planned-purchase','other')),
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, id)
);

CREATE UNIQUE INDEX IF NOT EXISTS planning_categories_user_name_idx
  ON public.planning_categories(user_id, lower(name)) WHERE archived_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS planning_subcategories_user_name_idx
  ON public.planning_subcategories(user_id, category_id, lower(name)) WHERE archived_at IS NULL;
CREATE INDEX IF NOT EXISTS planning_categories_user_position_idx
  ON public.planning_categories(user_id, position) WHERE archived_at IS NULL;
CREATE INDEX IF NOT EXISTS planning_subcategories_user_category_idx
  ON public.planning_subcategories(user_id, category_id, position) WHERE archived_at IS NULL;
CREATE INDEX IF NOT EXISTS planning_forecasts_user_period_idx
  ON public.planning_forecasts(user_id, period);
CREATE INDEX IF NOT EXISTS planning_benefit_movements_user_period_idx
  ON public.planning_benefit_movements(user_id, period, benefit_id);
CREATE INDEX IF NOT EXISTS planning_credit_uses_user_period_idx
  ON public.planning_credit_uses(user_id, period);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'planning_categories','planning_subcategories','planning_forecasts',
    'planning_benefits','planning_benefit_categories',
    'planning_benefit_movements','planning_credit_uses'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_own', t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid())',
      t || '_own', t
    );
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';
