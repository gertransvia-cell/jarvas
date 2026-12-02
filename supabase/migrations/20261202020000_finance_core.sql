-- JARVAS Finance Core: accounts, cards, categories, movements and Open Finance evidence.
-- Native schema; no legacy financial tables or migrations are reused.

create table public.finance_accounts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  account_kind text not null check (account_kind in ('cash','wallet','checking','savings','investment','credit_card','other')),
  origin text not null default 'manual' check (origin in ('manual','open_finance')),
  name text not null check (length(trim(name)) between 1 and 140),
  institution text not null default '' check (length(institution) <= 140),
  currency_code text not null default 'BRL' check (currency_code ~ '^[A-Z]{3}$'),
  number_masked text not null default '' check (length(number_masked) <= 40),
  opening_balance_cents bigint not null default 0,
  opening_balance_date date,
  is_active boolean not null default true,
  notes text not null default '' check (length(notes) <= 2000),
  created_by uuid not null references public.profiles(id) on delete restrict,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id)
);

create index finance_accounts_workspace_active_idx on public.finance_accounts(workspace_id, is_active, account_kind);

create table public.finance_cards (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  account_id uuid not null,
  card_kind text not null default 'credit' check (card_kind in ('credit','charge')),
  brand text not null default 'OTHER' check (brand in ('VISA','MASTERCARD','ELO','AMEX','HIPERCARD','OTHER')),
  holder_name text not null default '' check (length(holder_name) <= 140),
  last_four text not null default '' check (last_four = '' or last_four ~ '^[0-9]{4}$'),
  credit_limit_cents bigint not null default 0 check (credit_limit_cents >= 0),
  closing_day smallint check (closing_day between 1 and 31),
  due_day smallint check (due_day between 1 and 31),
  payment_account_id uuid,
  is_active boolean not null default true,
  created_by uuid not null references public.profiles(id) on delete restrict,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id),
  unique (workspace_id, account_id),
  foreign key (workspace_id, account_id) references public.finance_accounts(workspace_id, id) on delete cascade,
  foreign key (workspace_id, payment_account_id) references public.finance_accounts(workspace_id, id) on delete set null
);

create index finance_cards_workspace_active_idx on public.finance_cards(workspace_id, is_active);

create table public.finance_categories (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  category_kind text not null check (category_kind in ('income','expense')),
  name text not null check (length(trim(name)) between 1 and 100),
  parent_id uuid,
  color text not null default '' check (length(color) <= 24),
  position integer not null default 0,
  archived_at timestamptz,
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  unique (workspace_id, id),
  foreign key (workspace_id, parent_id) references public.finance_categories(workspace_id, id) on delete restrict,
  check (parent_id is null or parent_id <> id)
);

create unique index finance_categories_workspace_name_idx
  on public.finance_categories(workspace_id, category_kind, coalesce(parent_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(name))
  where archived_at is null;
create index finance_categories_workspace_kind_idx on public.finance_categories(workspace_id, category_kind, position)
  where archived_at is null;

create table public.finance_provider_items (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  provider text not null check (provider in ('pluggy')),
  external_item_id text not null check (length(external_item_id) between 1 and 200),
  connection_name text not null default '' check (length(connection_name) <= 140),
  connection_slot text not null default 'primary' check (connection_slot in ('primary','secondary')),
  status text not null default 'active' check (status in ('active','pending','error','disabled')),
  connected_at timestamptz not null default now(),
  last_sync_at timestamptz,
  last_error text not null default '' check (length(last_error) <= 1000),
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id),
  unique (workspace_id, provider, external_item_id)
);

create table public.finance_provider_accounts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  provider_item_id uuid not null,
  external_account_id text not null check (length(external_account_id) between 1 and 200),
  account_id uuid not null,
  external_type text not null default '' check (length(external_type) <= 40),
  external_name text not null default '' check (length(external_name) <= 140),
  last_sync_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id),
  unique (workspace_id, provider_item_id, external_account_id),
  foreign key (workspace_id, provider_item_id) references public.finance_provider_items(workspace_id, id) on delete cascade,
  foreign key (workspace_id, account_id) references public.finance_accounts(workspace_id, id) on delete cascade
);

create unique index finance_provider_accounts_account_idx
  on public.finance_provider_accounts(workspace_id, account_id, provider_item_id);

create table public.finance_account_snapshots (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  account_id uuid not null,
  provider_account_id uuid,
  snapshot_source text not null check (snapshot_source in ('manual','open_finance')),
  balance_cents bigint not null,
  available_cents bigint,
  credit_limit_cents bigint,
  captured_at timestamptz not null default now(),
  created_by uuid references public.profiles(id) on delete set null,
  unique (workspace_id, id),
  foreign key (workspace_id, account_id) references public.finance_accounts(workspace_id, id) on delete cascade,
  foreign key (workspace_id, provider_account_id) references public.finance_provider_accounts(workspace_id, id) on delete set null
);

create index finance_account_snapshots_latest_idx
  on public.finance_account_snapshots(workspace_id, account_id, captured_at desc);

create table public.finance_provider_transactions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  provider_account_id uuid not null,
  external_transaction_id text not null check (length(external_transaction_id) between 1 and 220),
  amount_cents bigint not null,
  currency_code text not null default 'BRL' check (currency_code ~ '^[A-Z]{3}$'),
  direction text not null check (direction in ('debit','credit')),
  provider_status text not null default 'POSTED' check (provider_status in ('PENDING','POSTED','OTHER')),
  description text not null default '' check (length(description) <= 500),
  transaction_date timestamptz not null,
  merchant_name text not null default '' check (length(merchant_name) <= 200),
  category_name text not null default '' check (length(category_name) <= 100),
  bill_external_id text,
  bill_forecast_period text check (bill_forecast_period is null or bill_forecast_period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  installment_number integer check (installment_number is null or installment_number > 0),
  total_installments integer check (total_installments is null or total_installments > 0),
  metadata jsonb not null default '{}'::jsonb,
  captured_at timestamptz not null default now(),
  unique (workspace_id, id),
  unique (workspace_id, provider_account_id, external_transaction_id),
  foreign key (workspace_id, provider_account_id) references public.finance_provider_accounts(workspace_id, id) on delete cascade,
  check (total_installments is null or installment_number is null or installment_number <= total_installments)
);

create index finance_provider_transactions_account_date_idx
  on public.finance_provider_transactions(workspace_id, provider_account_id, transaction_date desc);
create index finance_provider_transactions_status_idx
  on public.finance_provider_transactions(workspace_id, provider_status, transaction_date desc);

create table public.finance_movements (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  movement_type text not null check (movement_type in ('income','expense','transfer','card_purchase','card_payment','loan_disbursement','loan_repayment','adjustment')),
  amount_cents bigint not null check (amount_cents > 0),
  currency_code text not null default 'BRL' check (currency_code ~ '^[A-Z]{3}$'),
  occurred_at timestamptz not null,
  due_on date,
  status text not null default 'posted' check (status in ('planned','pending','posted','settled','reconciled','cancelled')),
  source_account_id uuid,
  destination_account_id uuid,
  source_label text not null default '' check (length(source_label) <= 200),
  destination_label text not null default '' check (length(destination_label) <= 200),
  category_id uuid,
  description text not null default '' check (length(description) <= 500),
  notes text not null default '' check (length(notes) <= 4000),
  source_module text not null default 'manual' check (length(source_module) <= 80),
  source_entity_id text check (source_entity_id is null or length(source_entity_id) <= 200),
  idempotency_key text check (idempotency_key is null or length(idempotency_key) <= 200),
  settled_at timestamptz,
  created_by uuid not null references public.profiles(id) on delete restrict,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id),
  foreign key (workspace_id, source_account_id) references public.finance_accounts(workspace_id, id) on delete restrict,
  foreign key (workspace_id, destination_account_id) references public.finance_accounts(workspace_id, id) on delete restrict,
  foreign key (workspace_id, category_id) references public.finance_categories(workspace_id, id) on delete restrict,
  check (source_account_id is null or destination_account_id is null or source_account_id <> destination_account_id),
  check (
    (movement_type = 'transfer' and source_account_id is not null and destination_account_id is not null)
    or (movement_type in ('income','loan_disbursement') and destination_account_id is not null)
    or (movement_type in ('expense','loan_repayment') and source_account_id is not null)
    or (movement_type = 'card_purchase' and source_account_id is not null)
    or (movement_type = 'card_payment' and source_account_id is not null and destination_account_id is not null)
    or movement_type = 'adjustment'
  ),
  check (movement_type not in ('income','loan_disbursement') or source_account_id is null),
  check (movement_type not in ('expense','loan_repayment') or destination_account_id is null),
  check (movement_type not in ('card_purchase') or destination_account_id is null),
  check (movement_type not in ('card_payment') or (source_account_id is not null and destination_account_id is not null)),
  check (status not in ('settled','reconciled') or settled_at is not null)
);

create unique index finance_movements_idempotency_idx
  on public.finance_movements(workspace_id, idempotency_key) where idempotency_key is not null;
create unique index finance_movements_source_entity_idx
  on public.finance_movements(workspace_id, source_module, source_entity_id)
  where source_entity_id is not null;
create index finance_movements_workspace_date_idx
  on public.finance_movements(workspace_id, occurred_at desc, id desc);
create index finance_movements_workspace_due_idx
  on public.finance_movements(workspace_id, due_on) where due_on is not null;
create index finance_movements_source_account_idx
  on public.finance_movements(workspace_id, source_account_id, occurred_at desc) where source_account_id is not null;
create index finance_movements_destination_account_idx
  on public.finance_movements(workspace_id, destination_account_id, occurred_at desc) where destination_account_id is not null;

create table public.finance_movement_allocations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  movement_id uuid not null,
  category_id uuid not null,
  amount_cents bigint not null check (amount_cents > 0),
  created_at timestamptz not null default now(),
  unique (workspace_id, id),
  foreign key (workspace_id, movement_id) references public.finance_movements(workspace_id, id) on delete cascade,
  foreign key (workspace_id, category_id) references public.finance_categories(workspace_id, id) on delete restrict
);

create index finance_movement_allocations_movement_idx
  on public.finance_movement_allocations(workspace_id, movement_id);

create table public.finance_reconciliations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  movement_id uuid not null,
  provider_transaction_id uuid not null,
  allocated_cents bigint not null check (allocated_cents > 0),
  status text not null default 'matched' check (status in ('matched','partial','reversed')),
  matched_by uuid not null references public.profiles(id) on delete restrict,
  matched_at timestamptz not null default now(),
  notes text not null default '' check (length(notes) <= 1000),
  unique (workspace_id, id),
  unique (workspace_id, movement_id, provider_transaction_id),
  foreign key (workspace_id, movement_id) references public.finance_movements(workspace_id, id) on delete restrict,
  foreign key (workspace_id, provider_transaction_id) references public.finance_provider_transactions(workspace_id, id) on delete restrict
);

create index finance_reconciliations_provider_idx
  on public.finance_reconciliations(workspace_id, provider_transaction_id);

create or replace function private.validate_finance_account_kind()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare v_kind text;
begin
  select account_kind into v_kind
  from public.finance_accounts
  where workspace_id = new.workspace_id and id = new.account_id;
  if v_kind is distinct from 'credit_card' then
    raise exception 'A finance card must reference a credit_card account';
  end if;
  if new.payment_account_id is not null and exists (
    select 1 from public.finance_accounts
    where workspace_id = new.workspace_id and id = new.payment_account_id and account_kind = 'credit_card'
  ) then
    raise exception 'A card invoice must be paid from a non-card account';
  end if;
  return new;
end;
$$;

create trigger finance_cards_validate_account
before insert or update on public.finance_cards
for each row execute function private.validate_finance_account_kind();

create or replace function private.validate_finance_movement_accounts()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare v_source_kind text; v_destination_kind text;
begin
  if new.source_account_id is not null then
    select account_kind into v_source_kind from public.finance_accounts
    where workspace_id = new.workspace_id and id = new.source_account_id;
  end if;
  if new.destination_account_id is not null then
    select account_kind into v_destination_kind from public.finance_accounts
    where workspace_id = new.workspace_id and id = new.destination_account_id;
  end if;
  if new.movement_type = 'card_purchase' and v_source_kind is distinct from 'credit_card' then
    raise exception 'A card purchase must originate from a credit card account';
  end if;
  if new.movement_type = 'card_payment' and (v_source_kind = 'credit_card' or v_destination_kind is distinct from 'credit_card') then
    raise exception 'A card payment must move from a bank or wallet account to a credit card account';
  end if;
  if new.movement_type = 'transfer' and (v_source_kind = 'credit_card' or v_destination_kind = 'credit_card') then
    raise exception 'Credit card movements must use card purchase or card payment types';
  end if;
  return new;
end;
$$;

create trigger finance_movements_validate_accounts
before insert or update on public.finance_movements
for each row execute function private.validate_finance_movement_accounts();

create or replace function private.touch_finance_row()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  if auth.uid() is not null then new.updated_by := (select auth.uid()); end if;
  return new;
end;
$$;

create trigger finance_accounts_touch before update on public.finance_accounts
for each row execute function private.touch_finance_row();
create trigger finance_cards_touch before update on public.finance_cards
for each row execute function private.touch_finance_row();
create trigger finance_provider_items_touch before update on public.finance_provider_items
for each row execute function private.touch_finance_row();
create trigger finance_provider_accounts_touch before update on public.finance_provider_accounts
for each row execute function private.touch_finance_row();
create trigger finance_movements_touch before update on public.finance_movements
for each row execute function private.touch_finance_row();

create or replace function private.audit_finance_movement()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare v_row jsonb; v_before jsonb; v_after jsonb; v_workspace_id uuid; v_id text;
begin
  v_workspace_id := case when tg_op = 'DELETE' then old.workspace_id else new.workspace_id end;
  v_id := case when tg_op = 'DELETE' then old.id::text else new.id::text end;
  if tg_op in ('UPDATE','DELETE') then
    v_before := to_jsonb(old) - array['notes','source_label','destination_label'];
  end if;
  if tg_op in ('INSERT','UPDATE') then
    v_after := to_jsonb(new) - array['notes','source_label','destination_label'];
  end if;
  insert into public.audit_logs(workspace_id,actor_id,action,resource_type,resource_id,before_data,after_data,metadata)
  values(v_workspace_id,(select auth.uid()),'finance.movement.'||lower(tg_op),'finance_movement',v_id,v_before,v_after,
    jsonb_build_object('source','database_trigger'));
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

create trigger finance_movements_audit
after insert or update or delete on public.finance_movements
for each row execute function private.audit_finance_movement();

create or replace function private.audit_finance_account()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare v_workspace_id uuid; v_id text; v_before jsonb; v_after jsonb;
begin
  v_workspace_id := case when tg_op = 'DELETE' then old.workspace_id else new.workspace_id end;
  v_id := case when tg_op = 'DELETE' then old.id::text else new.id::text end;
  if tg_op in ('UPDATE','DELETE') then v_before := to_jsonb(old) - array['notes']; end if;
  if tg_op in ('INSERT','UPDATE') then v_after := to_jsonb(new) - array['notes']; end if;
  insert into public.audit_logs(workspace_id,actor_id,action,resource_type,resource_id,before_data,after_data,metadata)
  values(v_workspace_id,(select auth.uid()),'finance.account.'||lower(tg_op),tg_table_name,v_id,v_before,v_after,
    jsonb_build_object('source','database_trigger'));
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

create trigger finance_accounts_audit after insert or update or delete on public.finance_accounts
for each row execute function private.audit_finance_account();
create trigger finance_cards_audit after insert or update or delete on public.finance_cards
for each row execute function private.audit_finance_account();

-- Restrict helper functions to trigger execution; application access is through table grants and policies.
revoke all on function private.validate_finance_account_kind() from public, anon, authenticated;
revoke all on function private.validate_finance_movement_accounts() from public, anon, authenticated;
revoke all on function private.touch_finance_row() from public, anon, authenticated;
revoke all on function private.audit_finance_movement() from public, anon, authenticated;
revoke all on function private.audit_finance_account() from public, anon, authenticated;

-- Provider ingestion is server-only; users can inspect normalized evidence but cannot forge it.
alter table public.finance_accounts enable row level security;
alter table public.finance_cards enable row level security;
alter table public.finance_categories enable row level security;
alter table public.finance_provider_items enable row level security;
alter table public.finance_provider_accounts enable row level security;
alter table public.finance_account_snapshots enable row level security;
alter table public.finance_provider_transactions enable row level security;
alter table public.finance_movements enable row level security;
alter table public.finance_movement_allocations enable row level security;
alter table public.finance_reconciliations enable row level security;

create policy finance_accounts_read on public.finance_accounts for select to authenticated
using (private.has_workspace_permission(workspace_id,'finance.read'));
create policy finance_accounts_write on public.finance_accounts for insert to authenticated
with check (private.has_workspace_permission(workspace_id,'finance.write') and created_by = (select auth.uid()));
create policy finance_accounts_update on public.finance_accounts for update to authenticated
using (private.has_workspace_permission(workspace_id,'finance.write'))
with check (private.has_workspace_permission(workspace_id,'finance.write'));

create policy finance_cards_read on public.finance_cards for select to authenticated
using (private.has_workspace_permission(workspace_id,'finance.read'));
create policy finance_cards_write on public.finance_cards for insert to authenticated
with check (private.has_workspace_permission(workspace_id,'finance.write') and created_by = (select auth.uid()));
create policy finance_cards_update on public.finance_cards for update to authenticated
using (private.has_workspace_permission(workspace_id,'finance.write'))
with check (private.has_workspace_permission(workspace_id,'finance.write'));

create policy finance_categories_read on public.finance_categories for select to authenticated
using (private.has_workspace_permission(workspace_id,'finance.read'));
create policy finance_categories_write on public.finance_categories for insert to authenticated
with check (private.has_workspace_permission(workspace_id,'finance.write') and created_by = (select auth.uid()));
create policy finance_categories_update on public.finance_categories for update to authenticated
using (private.has_workspace_permission(workspace_id,'finance.write'))
with check (private.has_workspace_permission(workspace_id,'finance.write'));

create policy finance_provider_items_read on public.finance_provider_items for select to authenticated
using (private.has_workspace_permission(workspace_id,'finance.read'));
create policy finance_provider_accounts_read on public.finance_provider_accounts for select to authenticated
using (private.has_workspace_permission(workspace_id,'finance.read'));
create policy finance_provider_transactions_read on public.finance_provider_transactions for select to authenticated
using (private.has_workspace_permission(workspace_id,'finance.read'));
create policy finance_account_snapshots_read on public.finance_account_snapshots for select to authenticated
using (private.has_workspace_permission(workspace_id,'finance.read'));

create policy finance_movements_read on public.finance_movements for select to authenticated
using (private.has_workspace_permission(workspace_id,'finance.read'));
create policy finance_movements_write on public.finance_movements for insert to authenticated
with check (private.has_workspace_permission(workspace_id,'finance.write') and created_by = (select auth.uid()));
create policy finance_movements_update on public.finance_movements for update to authenticated
using (private.has_workspace_permission(workspace_id,'finance.write'))
with check (private.has_workspace_permission(workspace_id,'finance.write'));

create policy finance_movement_allocations_read on public.finance_movement_allocations for select to authenticated
using (private.has_workspace_permission(workspace_id,'finance.read'));
create policy finance_movement_allocations_write on public.finance_movement_allocations for all to authenticated
using (private.has_workspace_permission(workspace_id,'finance.write'))
with check (private.has_workspace_permission(workspace_id,'finance.write'));

create policy finance_reconciliations_read on public.finance_reconciliations for select to authenticated
using (private.has_workspace_permission(workspace_id,'finance.read'));
create policy finance_reconciliations_write on public.finance_reconciliations for insert to authenticated
with check (private.has_workspace_permission(workspace_id,'finance.write') and matched_by = (select auth.uid()));

revoke all on public.finance_accounts, public.finance_cards, public.finance_categories,
  public.finance_provider_items, public.finance_provider_accounts, public.finance_account_snapshots,
  public.finance_provider_transactions, public.finance_movements, public.finance_movement_allocations,
  public.finance_reconciliations from anon, authenticated;

grant select, insert on public.finance_accounts to authenticated;
grant update (account_kind, origin, name, institution, currency_code, number_masked, opening_balance_cents,
  opening_balance_date, is_active, notes) on public.finance_accounts to authenticated;

grant select, insert on public.finance_cards to authenticated;
grant update (card_kind, brand, holder_name, last_four, credit_limit_cents, closing_day, due_day,
  payment_account_id, is_active) on public.finance_cards to authenticated;

grant select, insert on public.finance_categories to authenticated;
grant update (category_kind, name, parent_id, color, position, archived_at) on public.finance_categories to authenticated;

grant select on public.finance_provider_items, public.finance_provider_accounts,
  public.finance_account_snapshots, public.finance_provider_transactions to authenticated;
grant select, insert on public.finance_movements to authenticated;
grant update (movement_type, amount_cents, currency_code, occurred_at, due_on, status, source_account_id,
  destination_account_id, source_label, destination_label, category_id, description, notes, settled_at)
  on public.finance_movements to authenticated;
grant select, insert, delete on public.finance_movement_allocations to authenticated;
grant select, insert on public.finance_reconciliations to authenticated;

grant all on public.finance_accounts, public.finance_cards, public.finance_categories,
  public.finance_provider_items, public.finance_provider_accounts, public.finance_account_snapshots,
  public.finance_provider_transactions, public.finance_movements, public.finance_movement_allocations,
  public.finance_reconciliations to service_role;

comment on table public.finance_accounts is 'Workspace-owned financial accounts, wallets, cash and credit-card account identities.';
comment on table public.finance_cards is 'Manual or Open Finance credit-card profile linked to a stable JARVAS account.';
comment on table public.finance_movements is 'Canonical money movements with explicit source and destination; card settlement is not a second expense.';
comment on table public.finance_provider_transactions is 'Normalized immutable evidence imported from Open Finance providers; not itself a classified movement.';
comment on table public.finance_reconciliations is 'Explicit technical links between canonical JARVAS movements and provider evidence.';
