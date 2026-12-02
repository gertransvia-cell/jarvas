-- Jarvas | Renda Extra | Core schema
-- Versioned on the module branch; intentionally not applied to production in this step.

begin;

insert into public.permissions (key, description)
values
  ('extra_income.read', 'Consultar jornadas, remunerações, despesas e custos de renda extra'),
  ('extra_income.write', 'Criar e editar dados do módulo de renda extra')
on conflict (key) do update set description = excluded.description;

insert into public.role_permissions (role_id, permission_key)
select r.id, p.key
from public.roles r
cross join public.permissions p
where p.key in ('extra_income.read', 'extra_income.write')
  and r.id in ('owner', 'admin', 'editor')
on conflict do nothing;

insert into public.role_permissions (role_id, permission_key)
select 'viewer', 'extra_income.read'
where exists (select 1 from public.roles where id = 'viewer')
on conflict do nothing;

create table public.extra_income_vehicles (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  created_by uuid not null references public.profiles(id),
  updated_by uuid references public.profiles(id),
  name text not null check (char_length(btrim(name)) between 1 and 100),
  vehicle_type text not null default 'car' check (vehicle_type in ('car','motorcycle','van','truck','bicycle','other')),
  brand text not null default '',
  model text not null default '',
  model_year integer check (model_year between 1900 and 2200),
  plate text not null default '',
  acquisition_value_cents bigint not null default 0 check (acquisition_value_cents >= 0),
  residual_value_cents bigint not null default 0 check (residual_value_cents >= 0 and residual_value_cents <= acquisition_value_cents),
  projected_lifetime_km numeric(14,2) not null default 150000 check (projected_lifetime_km > 0),
  annual_estimated_km numeric(14,2) not null default 15000 check (annual_estimated_km > 0),
  fuel_consumption_km_per_unit numeric(10,3) check (fuel_consumption_km_per_unit > 0),
  fuel_unit_price_cents bigint check (fuel_unit_price_cents >= 0),
  is_active boolean not null default true,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id)
);

create table public.extra_income_vehicle_cost_items (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  vehicle_id uuid not null,
  created_by uuid not null references public.profiles(id),
  updated_by uuid references public.profiles(id),
  name text not null check (char_length(btrim(name)) between 1 and 100),
  cost_type text not null check (cost_type in ('variable_per_km','fixed_annual','replacement_per_interval','depreciation','financing','opportunity')),
  amount_cents bigint not null default 0 check (amount_cents >= 0),
  interval_km numeric(14,2) check (interval_km > 0),
  annual_amount_cents bigint check (annual_amount_cents >= 0),
  is_active boolean not null default true,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id),
  foreign key (workspace_id, vehicle_id)
    references public.extra_income_vehicles(workspace_id, id) on delete cascade,
  check (
    (cost_type = 'replacement_per_interval' and interval_km is not null)
    or cost_type <> 'replacement_per_interval'
  ),
  check (
    (cost_type = 'fixed_annual' and annual_amount_cents is not null)
    or cost_type <> 'fixed_annual'
  )
);

create table public.extra_income_platforms (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  created_by uuid not null references public.profiles(id),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (workspace_id, id),
  unique (workspace_id, name)
);

create table public.extra_income_shifts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  vehicle_id uuid,
  platform_id uuid,
  created_by uuid not null references public.profiles(id),
  updated_by uuid references public.profiles(id),
  title text not null default 'Jornada',
  service_date date not null,
  started_at timestamptz,
  ended_at timestamptz,
  status text not null default 'planned' check (status in ('planned','in_progress','completed','cancelled')),
  odometer_start_km numeric(14,2) check (odometer_start_km >= 0),
  odometer_end_km numeric(14,2) check (odometer_end_km >= 0),
  total_km numeric(14,2) not null default 0 check (total_km >= 0),
  paid_km numeric(14,2) not null default 0 check (paid_km >= 0 and paid_km <= total_km),
  packages_count integer not null default 0 check (packages_count >= 0),
  stops_count integer not null default 0 check (stops_count >= 0),
  hours_worked numeric(10,3) not null default 0 check (hours_worked >= 0),
  vehicle_cost_per_km_snapshot_cents numeric(14,4) not null default 0 check (vehicle_cost_per_km_snapshot_cents >= 0),
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id),
  foreign key (workspace_id, vehicle_id)
    references public.extra_income_vehicles(workspace_id, id) on delete restrict,
  foreign key (workspace_id, platform_id)
    references public.extra_income_platforms(workspace_id, id) on delete restrict,
  check (ended_at is null or started_at is null or ended_at >= started_at),
  check (odometer_end_km is null or odometer_start_km is null or odometer_end_km >= odometer_start_km)
);

create table public.extra_income_earnings (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  shift_id uuid not null,
  created_by uuid not null references public.profiles(id),
  updated_by uuid references public.profiles(id),
  earning_type text not null check (earning_type in ('base','bonus','tip','adjustment','platform_discount','other')),
  description text not null default '',
  amount_cents bigint not null check (amount_cents >= 0),
  occurred_on date not null default current_date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id),
  foreign key (workspace_id, shift_id)
    references public.extra_income_shifts(workspace_id, id) on delete cascade
);

create table public.extra_income_earning_payments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  earning_id uuid not null,
  created_by uuid not null references public.profiles(id),
  amount_cents bigint not null check (amount_cents > 0),
  paid_at timestamptz not null,
  payment_reference text not null default '',
  created_at timestamptz not null default now(),
  unique (workspace_id, id),
  foreign key (workspace_id, earning_id)
    references public.extra_income_earnings(workspace_id, id) on delete restrict
);

create table public.extra_income_expenses (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  shift_id uuid,
  vehicle_id uuid,
  created_by uuid not null references public.profiles(id),
  updated_by uuid references public.profiles(id),
  expense_date date not null,
  category text not null check (category in ('fuel','toll','meal','parking','washing','maintenance','supplies','other')),
  description text not null default '',
  amount_cents bigint not null check (amount_cents > 0),
  payment_method text not null default 'unknown' check (payment_method in ('cash','debit','credit','pix','transfer','unknown')),
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id),
  foreign key (workspace_id, shift_id)
    references public.extra_income_shifts(workspace_id, id) on delete set null (shift_id),
  foreign key (workspace_id, vehicle_id)
    references public.extra_income_vehicles(workspace_id, id) on delete set null (vehicle_id)
);

create table public.extra_income_files (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  shift_id uuid,
  expense_id uuid,
  created_by uuid not null references public.profiles(id),
  storage_path text not null,
  original_name text not null,
  mime_type text not null check (mime_type in ('application/pdf','image/jpeg','image/png','image/webp')),
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 10485760),
  created_at timestamptz not null default now(),
  unique (workspace_id, id),
  unique (storage_path),
  foreign key (workspace_id, shift_id)
    references public.extra_income_shifts(workspace_id, id) on delete cascade,
  foreign key (workspace_id, expense_id)
    references public.extra_income_expenses(workspace_id, id) on delete cascade,
  check (num_nonnulls(shift_id, expense_id) = 1)
);

create index extra_income_vehicles_workspace_active_idx
  on public.extra_income_vehicles(workspace_id, is_active);
create index extra_income_vehicle_cost_items_vehicle_idx
  on public.extra_income_vehicle_cost_items(workspace_id, vehicle_id, is_active);
create index extra_income_platforms_workspace_active_idx
  on public.extra_income_platforms(workspace_id, is_active);
create index extra_income_shifts_workspace_date_idx
  on public.extra_income_shifts(workspace_id, service_date desc);
create index extra_income_shifts_workspace_status_idx
  on public.extra_income_shifts(workspace_id, status, service_date desc);
create index extra_income_earnings_shift_idx
  on public.extra_income_earnings(workspace_id, shift_id);
create index extra_income_earning_payments_earning_idx
  on public.extra_income_earning_payments(workspace_id, earning_id, paid_at);
create index extra_income_expenses_workspace_date_idx
  on public.extra_income_expenses(workspace_id, expense_date desc);
create index extra_income_expenses_shift_idx
  on public.extra_income_expenses(workspace_id, shift_id);
create index extra_income_files_shift_idx
  on public.extra_income_files(workspace_id, shift_id);
create index extra_income_files_expense_idx
  on public.extra_income_files(workspace_id, expense_id);

do $policies$
declare
  t text;
begin
  foreach t in array array[
    'extra_income_vehicles',
    'extra_income_vehicle_cost_items',
    'extra_income_platforms',
    'extra_income_shifts',
    'extra_income_earnings',
    'extra_income_earning_payments',
    'extra_income_expenses',
    'extra_income_files'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy %I on public.%I for select to authenticated using (private.has_workspace_permission(workspace_id, ''extra_income.read''))',
      t || '_read', t
    );
    execute format(
      'create policy %I on public.%I for insert to authenticated with check (private.has_workspace_permission(workspace_id, ''extra_income.write'') and created_by = (select auth.uid()))',
      t || '_insert', t
    );
    if t <> 'extra_income_earning_payments' then
      execute format(
        'create policy %I on public.%I for update to authenticated using (private.has_workspace_permission(workspace_id, ''extra_income.write'')) with check (private.has_workspace_permission(workspace_id, ''extra_income.write''))',
        t || '_update', t
      );
      execute format(
        'create policy %I on public.%I for delete to authenticated using (private.has_workspace_permission(workspace_id, ''extra_income.write''))',
        t || '_delete', t
      );
      execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    else
      execute format('grant select, insert on public.%I to authenticated', t);
    end if;
  end loop;
end
$policies$;

create or replace function private.guard_extra_income_earning_change()
returns trigger
language plpgsql
set search_path = ''
as $function$
declare
  v_paid bigint;
begin
  select coalesce(sum(p.amount_cents), 0) into v_paid
  from public.extra_income_earning_payments p
  where p.workspace_id = old.workspace_id and p.earning_id = old.id;

  if tg_op = 'DELETE' then
    if v_paid > 0 then
      raise exception 'An earning with confirmed payments cannot be deleted';
    end if;
    return old;
  end if;

  if new.amount_cents < v_paid then
    raise exception 'Earning amount cannot be lower than confirmed payments';
  end if;
  if new.earning_type = 'platform_discount' and v_paid > 0 then
    raise exception 'An earning with payment events cannot become a platform discount';
  end if;
  return new;
end;
$function$;

create trigger extra_income_earnings_guard
before update or delete on public.extra_income_earnings
for each row execute function private.guard_extra_income_earning_change();

create or replace function private.validate_extra_income_payment()
returns trigger
language plpgsql
set search_path = ''
as $function$
declare
  v_amount bigint;
  v_paid bigint;
  v_earning_type text;
begin
  select e.amount_cents, e.earning_type into v_amount, v_earning_type
  from public.extra_income_earnings e
  where e.workspace_id = new.workspace_id and e.id = new.earning_id
  for update;

  if not found then
    raise exception 'Earning does not exist in this workspace';
  end if;
  if v_earning_type = 'platform_discount' then
    raise exception 'Platform discounts cannot receive payment events';
  end if;

  select coalesce(sum(p.amount_cents), 0) into v_paid
  from public.extra_income_earning_payments p
  where p.workspace_id = new.workspace_id and p.earning_id = new.earning_id;

  if v_paid + new.amount_cents > v_amount then
    raise exception 'Recorded payments exceed the earning amount';
  end if;

  return new;
end;
$function$;

create trigger extra_income_earning_payments_validate
before insert on public.extra_income_earning_payments
for each row execute function private.validate_extra_income_payment();

create trigger extra_income_vehicles_touch_updated_at
before update on public.extra_income_vehicles
for each row execute function private.set_updated_at();
create trigger extra_income_vehicle_cost_items_touch_updated_at
before update on public.extra_income_vehicle_cost_items
for each row execute function private.set_updated_at();
create trigger extra_income_shifts_touch_updated_at
before update on public.extra_income_shifts
for each row execute function private.set_updated_at();
create trigger extra_income_earnings_touch_updated_at
before update on public.extra_income_earnings
for each row execute function private.set_updated_at();
create trigger extra_income_expenses_touch_updated_at
before update on public.extra_income_expenses
for each row execute function private.set_updated_at();

create view public.extra_income_shift_totals
with (security_invoker = true)
as
select
  s.workspace_id,
  s.id as shift_id,
  s.service_date,
  s.status,
  s.vehicle_id,
  s.platform_id,
  s.total_km,
  s.paid_km,
  s.hours_worked,
  s.vehicle_cost_per_km_snapshot_cents,
  coalesce(sum(case when e.earning_type <> 'platform_discount' then e.amount_cents else 0 end), 0)::bigint as gross_cents,
  coalesce(sum(case when e.earning_type = 'platform_discount' then e.amount_cents else 0 end), 0)::bigint as platform_discounts_cents,
  coalesce(sum(case when e.earning_type <> 'platform_discount' then e.amount_cents else -e.amount_cents end), 0)::bigint as net_earnings_before_expenses_cents,
  coalesce(x.direct_expenses_cents, 0)::bigint as direct_expenses_cents,
  round(s.total_km * s.vehicle_cost_per_km_snapshot_cents)::bigint as vehicle_cost_cents,
  (
    coalesce(sum(case when e.earning_type <> 'platform_discount' then e.amount_cents else -e.amount_cents end), 0)
    - coalesce(x.direct_expenses_cents, 0)
    - round(s.total_km * s.vehicle_cost_per_km_snapshot_cents)
  )::bigint as net_result_cents,
  case when s.hours_worked > 0 then round((
    coalesce(sum(case when e.earning_type <> 'platform_discount' then e.amount_cents else -e.amount_cents end), 0)
    - coalesce(x.direct_expenses_cents, 0)
    - round(s.total_km * s.vehicle_cost_per_km_snapshot_cents)
  ) / s.hours_worked)::bigint else null end as net_per_hour_cents,
  case when s.total_km > 0 then round((
    coalesce(sum(case when e.earning_type <> 'platform_discount' then e.amount_cents else -e.amount_cents end), 0)
    - coalesce(x.direct_expenses_cents, 0)
    - round(s.total_km * s.vehicle_cost_per_km_snapshot_cents)
  ) / s.total_km)::bigint else null end as net_per_km_cents,
  coalesce(p.paid_cents, 0)::bigint as paid_cents
from public.extra_income_shifts s
left join public.extra_income_earnings e
  on e.workspace_id = s.workspace_id and e.shift_id = s.id
left join lateral (
  select sum(ex.amount_cents) as direct_expenses_cents
  from public.extra_income_expenses ex
  where ex.workspace_id = s.workspace_id and ex.shift_id = s.id
) x on true
left join lateral (
  select sum(pay.amount_cents) as paid_cents
  from public.extra_income_earnings en
  join public.extra_income_earning_payments pay
    on pay.workspace_id = en.workspace_id and pay.earning_id = en.id
  where en.workspace_id = s.workspace_id and en.shift_id = s.id
) p on true
group by s.workspace_id, s.id, x.direct_expenses_cents, p.paid_cents;

grant select on public.extra_income_shift_totals to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'extra-income-files',
  'extra-income-files',
  false,
  10485760,
  array['application/pdf','image/jpeg','image/png','image/webp']
)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy extra_income_files_storage_read
on storage.objects for select to authenticated
using (
  bucket_id = 'extra-income-files'
  and private.has_workspace_permission(((storage.foldername(name))[1])::uuid, 'extra_income.read')
);

create policy extra_income_files_storage_insert
on storage.objects for insert to authenticated
with check (
  bucket_id = 'extra-income-files'
  and private.has_workspace_permission(((storage.foldername(name))[1])::uuid, 'extra_income.write')
  and (storage.foldername(name))[2] = (select auth.uid())::text
);

create policy extra_income_files_storage_update
on storage.objects for update to authenticated
using (
  bucket_id = 'extra-income-files'
  and private.has_workspace_permission(((storage.foldername(name))[1])::uuid, 'extra_income.write')
  and (storage.foldername(name))[2] = (select auth.uid())::text
)
with check (
  bucket_id = 'extra-income-files'
  and private.has_workspace_permission(((storage.foldername(name))[1])::uuid, 'extra_income.write')
  and (storage.foldername(name))[2] = (select auth.uid())::text
);

create policy extra_income_files_storage_delete
on storage.objects for delete to authenticated
using (
  bucket_id = 'extra-income-files'
  and private.has_workspace_permission(((storage.foldername(name))[1])::uuid, 'extra_income.write')
  and (storage.foldername(name))[2] = (select auth.uid())::text
);

commit;

notify pgrst, 'reload schema';
