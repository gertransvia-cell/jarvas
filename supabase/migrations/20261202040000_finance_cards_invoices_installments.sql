-- JARVAS Finance: credit cards, invoices, purchase installments and projections.

create table public.finance_card_invoices (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  card_id uuid not null,
  period text not null check (period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  closing_on date,
  due_on date not null,
  total_cents bigint not null check (total_cents >= 0),
  origin text not null check (origin in ('manual','open_finance')),
  status text not null default 'closed' check (status in ('open','closed','paid','cancelled')),
  provider_bill_id text,
  captured_at timestamptz,
  notes text not null default '' check (length(notes) <= 2000),
  created_by uuid not null references public.profiles(id) on delete restrict,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id,id),
  unique (workspace_id,card_id,period),
  foreign key (workspace_id,card_id) references public.finance_cards(workspace_id,id) on delete restrict,
  check (origin <> 'open_finance' or provider_bill_id is not null)
);

create index finance_card_invoices_due_idx on public.finance_card_invoices(workspace_id,due_on,status);
create index finance_card_invoices_period_idx on public.finance_card_invoices(workspace_id,card_id,period);

create table public.finance_card_purchases (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  card_id uuid not null,
  provider_transaction_id uuid,
  description text not null check (length(trim(description)) between 1 and 300),
  merchant_name text not null default '' check (length(merchant_name) <= 200),
  purchase_on date not null,
  total_cents bigint not null check (total_cents > 0),
  installment_count integer not null default 1 check (installment_count between 1 and 120),
  origin text not null default 'manual' check (origin in ('manual','open_finance')),
  status text not null default 'active' check (status in ('active','cancelled')),
  created_by uuid not null references public.profiles(id) on delete restrict,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id,id),
  foreign key (workspace_id,card_id) references public.finance_cards(workspace_id,id) on delete restrict,
  foreign key (workspace_id,provider_transaction_id) references public.finance_provider_transactions(workspace_id,id) on delete restrict,
  check ((origin='manual' and provider_transaction_id is null) or (origin='open_finance' and provider_transaction_id is not null))
);

create unique index finance_card_purchases_provider_tx_idx
  on public.finance_card_purchases(workspace_id,provider_transaction_id) where provider_transaction_id is not null;
create index finance_card_purchases_card_date_idx on public.finance_card_purchases(workspace_id,card_id,purchase_on desc);

create table public.finance_card_installments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  card_id uuid not null,
  purchase_id uuid,
  provider_transaction_id uuid,
  invoice_id uuid,
  installment_number integer not null check (installment_number > 0),
  total_installments integer not null check (total_installments > 0 and total_installments <= 120),
  period text not null check (period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  due_on date not null,
  amount_cents bigint not null check (amount_cents > 0),
  status text not null default 'planned' check (status in ('planned','posted','settled','cancelled')),
  origin text not null check (origin in ('manual','open_finance')),
  created_at timestamptz not null default now(),
  unique (workspace_id,id),
  foreign key (workspace_id,card_id) references public.finance_cards(workspace_id,id) on delete restrict,
  foreign key (workspace_id,purchase_id) references public.finance_card_purchases(workspace_id,id) on delete cascade,
  foreign key (workspace_id,provider_transaction_id) references public.finance_provider_transactions(workspace_id,id) on delete restrict,
  foreign key (workspace_id,invoice_id) references public.finance_card_invoices(workspace_id,id) on delete set null,
  check ((origin='manual' and purchase_id is not null and provider_transaction_id is null)
    or (origin='open_finance' and provider_transaction_id is not null)),
  check (installment_number <= total_installments)
);

create unique index finance_card_installments_purchase_number_idx
  on public.finance_card_installments(workspace_id,purchase_id,installment_number) where purchase_id is not null;
create unique index finance_card_installments_provider_number_idx
  on public.finance_card_installments(workspace_id,provider_transaction_id,installment_number) where provider_transaction_id is not null;
create index finance_card_installments_card_period_idx
  on public.finance_card_installments(workspace_id,card_id,period,status);
create index finance_card_installments_invoice_idx
  on public.finance_card_installments(workspace_id,invoice_id) where invoice_id is not null;

create table public.finance_card_invoice_payments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  invoice_id uuid not null,
  movement_id uuid not null,
  amount_cents bigint not null check (amount_cents > 0),
  paid_at timestamptz not null,
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  unique (workspace_id,id),
  foreign key (workspace_id,invoice_id) references public.finance_card_invoices(workspace_id,id) on delete restrict,
  foreign key (workspace_id,movement_id) references public.finance_movements(workspace_id,id) on delete restrict
);

create index finance_card_invoice_payments_invoice_idx on public.finance_card_invoice_payments(workspace_id,invoice_id,paid_at);
create index finance_card_invoice_payments_movement_idx on public.finance_card_invoice_payments(workspace_id,movement_id);
create index finance_card_invoice_payments_created_by_idx on public.finance_card_invoice_payments(created_by);

create table public.finance_card_liability_links (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  card_id uuid not null,
  obligation_id uuid not null,
  linked_cents bigint not null check (linked_cents > 0),
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  unique (workspace_id,id),
  unique (workspace_id,obligation_id),
  foreign key (workspace_id,card_id) references public.finance_cards(workspace_id,id) on delete restrict,
  foreign key (workspace_id,obligation_id) references public.finance_obligations(workspace_id,id) on delete restrict
);

create index finance_card_liability_links_card_idx on public.finance_card_liability_links(workspace_id,card_id);
create index finance_card_liability_links_created_by_idx on public.finance_card_liability_links(created_by);

create or replace function private.validate_card_invoice_payment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare v_invoice public.finance_card_invoices%rowtype; v_movement public.finance_movements%rowtype; v_card_account uuid;
begin
  select * into v_invoice from public.finance_card_invoices
  where workspace_id=new.workspace_id and id=new.invoice_id;
  select * into v_movement from public.finance_movements
  where workspace_id=new.workspace_id and id=new.movement_id;
  select account_id into v_card_account from public.finance_cards
  where workspace_id=new.workspace_id and id=v_invoice.card_id;
  if v_movement.movement_type <> 'card_payment'
    or v_movement.destination_account_id is distinct from v_card_account
    or new.amount_cents > v_movement.amount_cents then
    raise exception 'Invoice payment must link a card_payment movement to this card';
  end if;
  return new;
end;
$$;

create trigger finance_card_invoice_payment_validate before insert or update on public.finance_card_invoice_payments
for each row execute function private.validate_card_invoice_payment();
revoke all on function private.validate_card_invoice_payment() from public,anon,authenticated;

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
create trigger finance_card_invoices_touch before update on public.finance_card_invoices for each row execute function private.touch_finance_row();
create trigger finance_card_purchases_touch before update on public.finance_card_purchases for each row execute function private.touch_finance_row();

create policy finance_card_invoices_read on public.finance_card_invoices for select to authenticated
using (private.has_workspace_permission(workspace_id,'finance.read'));
create policy finance_card_invoices_insert on public.finance_card_invoices for insert to authenticated
with check (private.has_workspace_permission(workspace_id,'finance.write') and created_by=(select auth.uid()) and origin='manual');
create policy finance_card_invoices_update on public.finance_card_invoices for update to authenticated
using (private.has_workspace_permission(workspace_id,'finance.write'))
with check (private.has_workspace_permission(workspace_id,'finance.write') and origin='manual');

create policy finance_card_purchases_read on public.finance_card_purchases for select to authenticated
using (private.has_workspace_permission(workspace_id,'finance.read'));
create policy finance_card_purchases_insert on public.finance_card_purchases for insert to authenticated
with check (private.has_workspace_permission(workspace_id,'finance.write') and created_by=(select auth.uid()) and origin='manual');
create policy finance_card_purchases_update on public.finance_card_purchases for update to authenticated
using (private.has_workspace_permission(workspace_id,'finance.write'))
with check (private.has_workspace_permission(workspace_id,'finance.write') and origin='manual');

create policy finance_card_installments_read on public.finance_card_installments for select to authenticated
using (private.has_workspace_permission(workspace_id,'finance.read'));
create policy finance_card_installments_manual_insert on public.finance_card_installments for insert to authenticated
with check (private.has_workspace_permission(workspace_id,'finance.write') and origin='manual' and purchase_id is not null);

create policy finance_card_invoice_payments_read on public.finance_card_invoice_payments for select to authenticated
using (private.has_workspace_permission(workspace_id,'finance.read'));
create policy finance_card_invoice_payments_insert on public.finance_card_invoice_payments for insert to authenticated
with check (private.has_workspace_permission(workspace_id,'finance.write') and created_by=(select auth.uid()));

create policy finance_card_liability_links_read on public.finance_card_liability_links for select to authenticated
using (private.has_workspace_permission(workspace_id,'finance.read'));
create policy finance_card_liability_links_insert on public.finance_card_liability_links for insert to authenticated
with check (private.has_workspace_permission(workspace_id,'finance.write') and created_by=(select auth.uid()));
create policy finance_card_liability_links_delete on public.finance_card_liability_links for delete to authenticated
using (private.has_workspace_permission(workspace_id,'finance.write'));

alter table public.finance_card_invoices enable row level security;
alter table public.finance_card_purchases enable row level security;
alter table public.finance_card_installments enable row level security;
alter table public.finance_card_invoice_payments enable row level security;
alter table public.finance_card_liability_links enable row level security;

revoke all on public.finance_card_invoices,public.finance_card_purchases,public.finance_card_installments,
  public.finance_card_invoice_payments,public.finance_card_liability_links from anon,authenticated;
grant select,insert on public.finance_card_invoices,public.finance_card_purchases to authenticated;
grant update (period,closing_on,due_on,total_cents,status,notes) on public.finance_card_invoices to authenticated;
grant update (description,merchant_name,purchase_on,total_cents,installment_count,status) on public.finance_card_purchases to authenticated;
grant select,insert on public.finance_card_installments to authenticated;
grant select,insert on public.finance_card_invoice_payments to authenticated;
grant select,insert,delete on public.finance_card_liability_links to authenticated;

grant all on public.finance_card_invoices,public.finance_card_purchases,public.finance_card_installments,
  public.finance_card_invoice_payments,public.finance_card_liability_links to service_role;

create or replace view public.finance_card_invoice_projection
with (security_invoker = true)
as
select
  i.workspace_id,
  i.card_id,
  i.period,
  i.due_on,
  i.total_cents as projected_cents,
  true as invoice_confirmed,
  i.origin as projection_source,
  0::bigint as installment_count,
  i.status
from public.finance_card_invoices i
where i.status <> 'cancelled'
union all
select
  p.workspace_id,
  p.card_id,
  p.period,
  min(p.due_on) as due_on,
  sum(p.amount_cents)::bigint as projected_cents,
  false as invoice_confirmed,
  'installments'::text as projection_source,
  count(*)::bigint as installment_count,
  'projected'::text as status
from public.finance_card_installments p
where p.status in ('planned','posted')
  and not exists (
    select 1 from public.finance_card_invoices i
    where i.workspace_id=p.workspace_id and i.card_id=p.card_id and i.period=p.period and i.status <> 'cancelled'
  )
group by p.workspace_id,p.card_id,p.period;

grant select on public.finance_card_invoice_projection to authenticated;

comment on table public.finance_card_invoices is 'Official or manually recorded card invoice total by card and competence; replaces, never stacks with, installment projections for that period.';
comment on table public.finance_card_purchases is 'Manual or provider-originated card purchase; installment schedules are persisted separately.';
comment on table public.finance_card_installments is 'Known or projected card installment by invoice competence; never treated as cash paid.';
comment on view public.finance_card_invoice_projection is 'For a period with a registered invoice, shows the invoice total; otherwise sums known installments to prevent double counting.';
