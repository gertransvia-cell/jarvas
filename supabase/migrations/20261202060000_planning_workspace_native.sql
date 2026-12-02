-- JARVAS Planning: workspace-native, independent from operational finance records.
create table public.planning_categories (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 100),
  position integer not null default 0 check (position >= 0),
  archived_at timestamptz,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  unique (workspace_id, id)
);
create unique index planning_categories_workspace_name_active_idx on public.planning_categories(workspace_id, lower(name)) where archived_at is null;
create index planning_categories_workspace_position_idx on public.planning_categories(workspace_id, position) where archived_at is null;

create table public.planning_subcategories (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  category_id uuid not null,
  name text not null check (length(trim(name)) between 1 and 100),
  position integer not null default 0 check (position >= 0),
  archived_at timestamptz,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  unique (workspace_id, id),
  unique (workspace_id, category_id, id),
  foreign key (workspace_id, category_id) references public.planning_categories(workspace_id, id) on delete cascade
);
create unique index planning_subcategories_workspace_category_name_active_idx on public.planning_subcategories(workspace_id, category_id, lower(name)) where archived_at is null;
create index planning_subcategories_workspace_category_position_idx on public.planning_subcategories(workspace_id, category_id, position) where archived_at is null;

create table public.planning_forecasts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  category_id uuid not null,
  subcategory_id uuid,
  period text not null check (period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  title text not null check (length(trim(title)) between 1 and 160),
  planned_cents bigint not null default 0 check (planned_cents >= 0),
  actual_cents bigint check (actual_cents is null or actual_cents >= 0),
  actual_period text check (actual_period is null or actual_period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  status text not null default 'estimated' check (status in ('estimated','confirmed','changed','cancelled','realized')),
  note text not null default '',
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id),
  foreign key (workspace_id, category_id) references public.planning_categories(workspace_id, id) on delete restrict,
  foreign key (workspace_id, category_id, subcategory_id) references public.planning_subcategories(workspace_id, category_id, id) on delete restrict
);
create index planning_forecasts_workspace_period_idx on public.planning_forecasts(workspace_id, period);
create index planning_forecasts_workspace_actual_period_idx on public.planning_forecasts(workspace_id, actual_period) where actual_period is not null;

create table public.planning_benefits (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 120),
  benefit_type text not null default 'other' check (benefit_type in ('food','gas','transport','social','health','other')),
  provider text not null default '',
  opening_balance_cents bigint not null default 0 check (opening_balance_cents >= 0),
  valid_through text check (valid_through is null or valid_through ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  active boolean not null default true,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id)
);
create index planning_benefits_workspace_active_idx on public.planning_benefits(workspace_id, active);

create table public.planning_benefit_categories (
  workspace_id uuid not null,
  benefit_id uuid not null,
  category_id uuid not null,
  primary key (workspace_id, benefit_id, category_id),
  foreign key (workspace_id, benefit_id) references public.planning_benefits(workspace_id, id) on delete cascade,
  foreign key (workspace_id, category_id) references public.planning_categories(workspace_id, id) on delete cascade
);

create table public.planning_benefit_movements (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  benefit_id uuid not null,
  period text not null check (period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  actual_period text check (actual_period is null or actual_period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  movement_type text not null check (movement_type in ('credit','use','expiry')),
  category_id uuid,
  planned_cents bigint not null default 0 check (planned_cents >= 0),
  actual_cents bigint check (actual_cents is null or actual_cents >= 0),
  note text not null default '',
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  unique (workspace_id, id),
  foreign key (workspace_id, benefit_id) references public.planning_benefits(workspace_id, id) on delete cascade,
  foreign key (workspace_id, category_id) references public.planning_categories(workspace_id, id) on delete restrict,
  check (movement_type <> 'use' or category_id is not null)
);
create index planning_benefit_movements_workspace_period_idx on public.planning_benefit_movements(workspace_id, period, benefit_id);
create index planning_benefit_movements_workspace_actual_period_idx on public.planning_benefit_movements(workspace_id, actual_period) where actual_period is not null;

create table public.planning_credit_uses (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  period text not null check (period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  amount_cents bigint not null check (amount_cents > 0),
  source text not null check (source in ('credit-card','loan','overdraft','other')),
  purpose text not null check (purpose in ('cover-month','planned-purchase','other')),
  note text not null default '',
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  unique (workspace_id, id)
);
create index planning_credit_uses_workspace_period_idx on public.planning_credit_uses(workspace_id, period);

do $$
declare t text;
begin
  foreach t in array array['planning_categories','planning_subcategories','planning_forecasts','planning_benefits','planning_benefit_categories','planning_benefit_movements','planning_credit_uses'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select to authenticated using (private.has_workspace_permission(workspace_id, ''budget.read''))', t || '_read_workspace', t);
    if t <> 'planning_benefit_categories' then
      execute format('create policy %I on public.%I for insert to authenticated with check (private.has_workspace_permission(workspace_id, ''budget.write'') and created_by = (select auth.uid()))', t || '_insert_workspace', t);
    else
      execute format('create policy %I on public.%I for insert to authenticated with check (private.has_workspace_permission(workspace_id, ''budget.write''))', t || '_insert_workspace', t);
    end if;
    execute format('create policy %I on public.%I for update to authenticated using (private.has_workspace_permission(workspace_id, ''budget.write'')) with check (private.has_workspace_permission(workspace_id, ''budget.write''))', t || '_update_workspace', t);
    execute format('create policy %I on public.%I for delete to authenticated using (private.has_workspace_permission(workspace_id, ''budget.write''))', t || '_delete_workspace', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;
notify pgrst, 'reload schema';