-- JARVAS Finance: receivables, sales contracts, obligations, payments and loans.

create table public.finance_revenue_sources (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  title text not null check (length(trim(title)) between 1 and 200),
  source_kind text not null check (source_kind in ('salary','benefit','sale','loan_return','extra_income','donation','investment_return','other')),
  category_id uuid not null,
  contact_id uuid,
  expected_cents bigint not null default 0 check (expected_cents >= 0),
  first_due_on date,
  recurring boolean not null default false,
  recurrence text not null default 'none' check (recurrence in ('none','weekly','monthly','quarterly','yearly')),
  details jsonb not null default '{}'::jsonb,
  is_active boolean not null default true,
  created_by uuid not null references public.profiles(id) on delete restrict,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id,id),
  foreign key (workspace_id,category_id) references public.finance_categories(workspace_id,id) on delete restrict,
  foreign key (workspace_id,contact_id) references public.contacts(workspace_id,id) on delete restrict,
  check ((recurring and recurrence <> 'none') or (not recurring and recurrence = 'none'))
);

create table public.finance_sales_contracts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  contact_id uuid,
  buyer_name text not null check (length(trim(buyer_name)) between 1 and 200),
  buyer_document text not null default '' check (length(buyer_document) <= 40),
  title text not null check (length(trim(title)) between 1 and 200),
  total_cents bigint not null check (total_cents > 0),
  down_payment_cents bigint not null default 0 check (down_payment_cents >= 0),
  installment_count integer not null default 0 check (installment_count between 0 and 600),
  interest_percent numeric(9,5) not null default 0 check (interest_percent between 0 and 100),
  fine_percent numeric(9,5) not null default 0 check (fine_percent between 0 and 100),
  correction_index text not null default 'none' check (length(correction_index) <= 100),
  signed_on date,
  status text not null default 'active' check (status in ('draft','active','completed','cancelled')),
  terms jsonb not null default '{}'::jsonb,
  notes text not null default '' check (length(notes) <= 4000),
  created_by uuid not null references public.profiles(id) on delete restrict,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id,id),
  foreign key (workspace_id,contact_id) references public.contacts(workspace_id,id) on delete restrict,
  check (down_payment_cents <= total_cents),
  check ((installment_count = 0 and total_cents = down_payment_cents) or installment_count > 0)
);

create table public.finance_receivables (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  source_id uuid,
  contract_id uuid,
  installment_number integer,
  category_id uuid not null,
  contact_id uuid,
  title text not null check (length(trim(title)) between 1 and 200),
  due_on date not null,
  expected_cents bigint not null check (expected_cents > 0),
  status text not null default 'scheduled' check (status in ('scheduled','cancelled')),
  notes text not null default '' check (length(notes) <= 2000),
  created_by uuid not null references public.profiles(id) on delete restrict,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id,id),
  foreign key (workspace_id,source_id) references public.finance_revenue_sources(workspace_id,id) on delete restrict,
  foreign key (workspace_id,contract_id) references public.finance_sales_contracts(workspace_id,id) on delete restrict,
  foreign key (workspace_id,category_id) references public.finance_categories(workspace_id,id) on delete restrict,
  foreign key (workspace_id,contact_id) references public.contacts(workspace_id,id) on delete restrict,
  check ((source_id is not null and contract_id is null and installment_number is null)
    or (source_id is null and contract_id is not null and installment_number is not null and installment_number >= 0)
    or (source_id is null and contract_id is null and installment_number is null))
);

create unique index finance_receivables_source_due_idx
  on public.finance_receivables(workspace_id,source_id,due_on) where source_id is not null;
create unique index finance_receivables_contract_installment_idx
  on public.finance_receivables(workspace_id,contract_id,installment_number) where contract_id is not null;
create index finance_receivables_workspace_due_idx on public.finance_receivables(workspace_id,due_on,status);
create index finance_receivables_category_idx on public.finance_receivables(workspace_id,category_id);
create index finance_receivables_contact_idx on public.finance_receivables(workspace_id,contact_id) where contact_id is not null;

create table public.finance_receipt_events (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  receivable_id uuid not null,
  movement_id uuid not null,
  amount_cents bigint not null check (amount_cents > 0),
  received_at timestamptz not null,
  notes text not null default '' check (length(notes) <= 2000),
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  unique (workspace_id,id),
  foreign key (workspace_id,receivable_id) references public.finance_receivables(workspace_id,id) on delete restrict,
  foreign key (workspace_id,movement_id) references public.finance_movements(workspace_id,id) on delete restrict
);

create index finance_receipt_events_receivable_idx on public.finance_receipt_events(workspace_id,receivable_id,received_at);
create index finance_receipt_events_movement_idx on public.finance_receipt_events(workspace_id,movement_id);
create index finance_receipt_events_created_by_idx on public.finance_receipt_events(created_by);

create table public.finance_expense_sources (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  title text not null check (length(trim(title)) between 1 and 200),
  source_kind text not null check (source_kind in ('recurring','one_off','contract','service','other')),
  category_id uuid not null,
  contact_id uuid,
  expected_cents bigint not null default 0 check (expected_cents >= 0),
  first_due_on date,
  recurring boolean not null default false,
  recurrence text not null default 'none' check (recurrence in ('none','weekly','monthly','quarterly','yearly')),
  details jsonb not null default '{}'::jsonb,
  is_active boolean not null default true,
  created_by uuid not null references public.profiles(id) on delete restrict,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id,id),
  foreign key (workspace_id,category_id) references public.finance_categories(workspace_id,id) on delete restrict,
  foreign key (workspace_id,contact_id) references public.contacts(workspace_id,id) on delete restrict,
  check ((recurring and recurrence <> 'none') or (not recurring and recurrence = 'none'))
);

create table public.finance_obligations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  source_id uuid,
  category_id uuid not null,
  contact_id uuid,
  title text not null check (length(trim(title)) between 1 and 200),
  due_on date not null,
  expected_cents bigint not null check (expected_cents > 0),
  status text not null default 'scheduled' check (status in ('scheduled','cancelled')),
  notes text not null default '' check (length(notes) <= 2000),
  created_by uuid not null references public.profiles(id) on delete restrict,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id,id),
  foreign key (workspace_id,source_id) references public.finance_expense_sources(workspace_id,id) on delete restrict,
  foreign key (workspace_id,category_id) references public.finance_categories(workspace_id,id) on delete restrict,
  foreign key (workspace_id,contact_id) references public.contacts(workspace_id,id) on delete restrict
);

create unique index finance_obligations_source_due_idx
  on public.finance_obligations(workspace_id,source_id,due_on) where source_id is not null;
create index finance_obligations_workspace_due_idx on public.finance_obligations(workspace_id,due_on,status);
create index finance_obligations_category_idx on public.finance_obligations(workspace_id,category_id);
create index finance_obligations_contact_idx on public.finance_obligations(workspace_id,contact_id) where contact_id is not null;

create table public.finance_payment_events (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  obligation_id uuid not null,
  movement_id uuid not null,
  amount_cents bigint not null check (amount_cents > 0),
  paid_at timestamptz not null,
  notes text not null default '' check (length(notes) <= 2000),
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  unique (workspace_id,id),
  foreign key (workspace_id,obligation_id) references public.finance_obligations(workspace_id,id) on delete restrict,
  foreign key (workspace_id,movement_id) references public.finance_movements(workspace_id,id) on delete restrict
);

create index finance_payment_events_obligation_idx on public.finance_payment_events(workspace_id,obligation_id,paid_at);
create index finance_payment_events_movement_idx on public.finance_payment_events(workspace_id,movement_id);
create index finance_payment_events_created_by_idx on public.finance_payment_events(created_by);

create table public.finance_loans (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  direction text not null check (direction in ('borrowed','lent')),
  contact_id uuid,
  counterparty_name text not null check (length(trim(counterparty_name)) between 1 and 200),
  title text not null check (length(trim(title)) between 1 and 200),
  principal_cents bigint not null check (principal_cents > 0),
  contract_date date,
  first_due_on date,
  installment_count integer not null default 1 check (installment_count between 1 and 600),
  interest_percent numeric(9,5) not null default 0 check (interest_percent between 0 and 100),
  correction_index text not null default 'none' check (length(correction_index) <= 100),
  status text not null default 'active' check (status in ('draft','active','completed','cancelled')),
  terms jsonb not null default '{}'::jsonb,
  notes text not null default '' check (length(notes) <= 4000),
  created_by uuid not null references public.profiles(id) on delete restrict,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id,id),
  foreign key (workspace_id,contact_id) references public.contacts(workspace_id,id) on delete restrict
);

create table public.finance_loan_installments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  loan_id uuid not null,
  number integer not null check (number > 0),
  due_on date not null,
  principal_cents bigint not null default 0 check (principal_cents >= 0),
  interest_cents bigint not null default 0 check (interest_cents >= 0),
  fees_cents bigint not null default 0 check (fees_cents >= 0),
  status text not null default 'scheduled' check (status in ('scheduled','cancelled')),
  created_at timestamptz not null default now(),
  unique (workspace_id,id),
  unique (workspace_id,loan_id,number),
  foreign key (workspace_id,loan_id) references public.finance_loans(workspace_id,id) on delete restrict,
  check (principal_cents + interest_cents + fees_cents > 0)
);

create index finance_loan_installments_due_idx on public.finance_loan_installments(workspace_id,due_on,status);
create index finance_loan_installments_loan_idx on public.finance_loan_installments(workspace_id,loan_id,number);

create table public.finance_loan_events (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  loan_id uuid not null,
  installment_id uuid,
  event_type text not null check (event_type in ('disbursement','repayment','grant','collection')),
  movement_id uuid not null,
  principal_cents bigint not null default 0 check (principal_cents >= 0),
  interest_cents bigint not null default 0 check (interest_cents >= 0),
  fees_cents bigint not null default 0 check (fees_cents >= 0),
  occurred_at timestamptz not null,
  notes text not null default '' check (length(notes) <= 2000),
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  unique (workspace_id,id),
  foreign key (workspace_id,loan_id) references public.finance_loans(workspace_id,id) on delete restrict,
  foreign key (workspace_id,installment_id) references public.finance_loan_installments(workspace_id,id) on delete restrict,
  foreign key (workspace_id,movement_id) references public.finance_movements(workspace_id,id) on delete restrict,
  check (principal_cents + interest_cents + fees_cents > 0)
);

create index finance_loan_events_loan_idx on public.finance_loan_events(workspace_id,loan_id,occurred_at);
create index finance_loan_events_installment_idx on public.finance_loan_events(workspace_id,installment_id) where installment_id is not null;
create index finance_loan_events_movement_idx on public.finance_loan_events(workspace_id,movement_id);
create index finance_loan_events_created_by_idx on public.finance_loan_events(created_by);

create or replace function private.validate_finance_event_movement()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare v_movement public.finance_movements%rowtype;
begin
  select * into v_movement from public.finance_movements
  where workspace_id = new.workspace_id and id = new.movement_id;
  if not found then raise exception 'Linked finance movement does not exist in this workspace'; end if;
  if tg_table_name = 'finance_receipt_events' then
    if v_movement.movement_type <> 'income' or v_movement.destination_account_id is null
      or new.amount_cents > v_movement.amount_cents then
      raise exception 'Receipt events must allocate an income movement deposited into an account';
    end if;
  elsif tg_table_name = 'finance_payment_events' then
    if v_movement.movement_type not in ('expense','loan_repayment') or v_movement.source_account_id is null
      or new.amount_cents > v_movement.amount_cents then
      raise exception 'Payment events must allocate an outgoing movement from an account';
    end if;
  elsif tg_table_name = 'finance_loan_events' then
    if new.principal_cents + new.interest_cents + new.fees_cents <> v_movement.amount_cents then
      raise exception 'Loan event components must equal the linked movement amount';
    end if;
    if (new.event_type = 'disbursement' and v_movement.movement_type <> 'loan_disbursement')
      or (new.event_type = 'repayment' and v_movement.movement_type <> 'loan_repayment')
      or (new.event_type = 'grant' and v_movement.movement_type <> 'expense')
      or (new.event_type = 'collection' and v_movement.movement_type <> 'income') then
      raise exception 'Loan event type does not match its linked movement';
    end if;
  end if;
  return new;
end;
$$;

create trigger finance_receipt_event_validate before insert or update on public.finance_receipt_events
for each row execute function private.validate_finance_event_movement();
create trigger finance_payment_event_validate before insert or update on public.finance_payment_events
for each row execute function private.validate_finance_event_movement();
create trigger finance_loan_event_validate before insert or update on public.finance_loan_events
for each row execute function private.validate_finance_event_movement();
revoke all on function private.validate_finance_event_movement() from public,anon,authenticated;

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
create trigger finance_revenue_sources_touch before update on public.finance_revenue_sources for each row execute function private.touch_finance_row();
create trigger finance_sales_contracts_touch before update on public.finance_sales_contracts for each row execute function private.touch_finance_row();
create trigger finance_receivables_touch before update on public.finance_receivables for each row execute function private.touch_finance_row();
create trigger finance_expense_sources_touch before update on public.finance_expense_sources for each row execute function private.touch_finance_row();
create trigger finance_obligations_touch before update on public.finance_obligations for each row execute function private.touch_finance_row();
create trigger finance_loans_touch before update on public.finance_loans for each row execute function private.touch_finance_row();

create policy finance_revenue_sources_read on public.finance_revenue_sources for select to authenticated
using (private.has_workspace_permission(workspace_id,'finance.read'));
create policy finance_revenue_sources_insert on public.finance_revenue_sources for insert to authenticated
with check (private.has_workspace_permission(workspace_id,'finance.write') and created_by = (select auth.uid()));
create policy finance_revenue_sources_update on public.finance_revenue_sources for update to authenticated
using (private.has_workspace_permission(workspace_id,'finance.write'))
with check (private.has_workspace_permission(workspace_id,'finance.write'));

create policy finance_sales_contracts_read on public.finance_sales_contracts for select to authenticated
using (private.has_workspace_permission(workspace_id,'finance.read'));
create policy finance_sales_contracts_insert on public.finance_sales_contracts for insert to authenticated
with check (private.has_workspace_permission(workspace_id,'finance.write') and created_by = (select auth.uid()));
create policy finance_sales_contracts_update on public.finance_sales_contracts for update to authenticated
using (private.has_workspace_permission(workspace_id,'finance.write'))
with check (private.has_workspace_permission(workspace_id,'finance.write'));

create policy finance_receivables_read on public.finance_receivables for select to authenticated
using (private.has_workspace_permission(workspace_id,'finance.read'));
create policy finance_receivables_insert on public.finance_receivables for insert to authenticated
with check (private.has_workspace_permission(workspace_id,'finance.write') and created_by = (select auth.uid()));
create policy finance_receivables_update on public.finance_receivables for update to authenticated
using (private.has_workspace_permission(workspace_id,'finance.write'))
with check (private.has_workspace_permission(workspace_id,'finance.write'));

create policy finance_receipt_events_read on public.finance_receipt_events for select to authenticated
using (private.has_workspace_permission(workspace_id,'finance.read'));
create policy finance_receipt_events_insert on public.finance_receipt_events for insert to authenticated
with check (private.has_workspace_permission(workspace_id,'finance.write') and created_by = (select auth.uid()));

create policy finance_expense_sources_read on public.finance_expense_sources for select to authenticated
using (private.has_workspace_permission(workspace_id,'finance.read'));
create policy finance_expense_sources_insert on public.finance_expense_sources for insert to authenticated
with check (private.has_workspace_permission(workspace_id,'finance.write') and created_by = (select auth.uid()));
create policy finance_expense_sources_update on public.finance_expense_sources for update to authenticated
using (private.has_workspace_permission(workspace_id,'finance.write'))
with check (private.has_workspace_permission(workspace_id,'finance.write'));

create policy finance_obligations_read on public.finance_obligations for select to authenticated
using (private.has_workspace_permission(workspace_id,'finance.read'));
create policy finance_obligations_insert on public.finance_obligations for insert to authenticated
with check (private.has_workspace_permission(workspace_id,'finance.write') and created_by = (select auth.uid()));
create policy finance_obligations_update on public.finance_obligations for update to authenticated
using (private.has_workspace_permission(workspace_id,'finance.write'))
with check (private.has_workspace_permission(workspace_id,'finance.write'));

create policy finance_payment_events_read on public.finance_payment_events for select to authenticated
using (private.has_workspace_permission(workspace_id,'finance.read'));
create policy finance_payment_events_insert on public.finance_payment_events for insert to authenticated
with check (private.has_workspace_permission(workspace_id,'finance.write') and created_by = (select auth.uid()));

create policy finance_loans_read on public.finance_loans for select to authenticated
using (private.has_workspace_permission(workspace_id,'finance.read'));
create policy finance_loans_insert on public.finance_loans for insert to authenticated
with check (private.has_workspace_permission(workspace_id,'finance.write') and created_by = (select auth.uid()));
create policy finance_loans_update on public.finance_loans for update to authenticated
using (private.has_workspace_permission(workspace_id,'finance.write'))
with check (private.has_workspace_permission(workspace_id,'finance.write'));

create policy finance_loan_installments_read on public.finance_loan_installments for select to authenticated
using (private.has_workspace_permission(workspace_id,'finance.read'));
create policy finance_loan_installments_insert on public.finance_loan_installments for insert to authenticated
with check (private.has_workspace_permission(workspace_id,'finance.write'));

create policy finance_loan_events_read on public.finance_loan_events for select to authenticated
using (private.has_workspace_permission(workspace_id,'finance.read'));
create policy finance_loan_events_insert on public.finance_loan_events for insert to authenticated
with check (private.has_workspace_permission(workspace_id,'finance.write') and created_by = (select auth.uid()));

alter table public.finance_revenue_sources enable row level security;
alter table public.finance_sales_contracts enable row level security;
alter table public.finance_receivables enable row level security;
alter table public.finance_receipt_events enable row level security;
alter table public.finance_expense_sources enable row level security;
alter table public.finance_obligations enable row level security;
alter table public.finance_payment_events enable row level security;
alter table public.finance_loans enable row level security;
alter table public.finance_loan_installments enable row level security;
alter table public.finance_loan_events enable row level security;

revoke all on public.finance_revenue_sources,public.finance_sales_contracts,public.finance_receivables,
  public.finance_receipt_events,public.finance_expense_sources,public.finance_obligations,
  public.finance_payment_events,public.finance_loans,public.finance_loan_installments,public.finance_loan_events
from anon,authenticated;

grant select,insert on public.finance_revenue_sources,public.finance_sales_contracts,public.finance_receivables,
  public.finance_expense_sources,public.finance_obligations,public.finance_loans to authenticated;
grant update (title,source_kind,category_id,contact_id,expected_cents,first_due_on,recurring,recurrence,details,is_active)
  on public.finance_revenue_sources to authenticated;
grant update (contact_id,buyer_name,buyer_document,title,total_cents,down_payment_cents,installment_count,
  interest_percent,fine_percent,correction_index,signed_on,status,terms,notes) on public.finance_sales_contracts to authenticated;
grant update (source_id,contract_id,installment_number,category_id,contact_id,title,due_on,expected_cents,status,notes)
  on public.finance_receivables to authenticated;
grant update (title,source_kind,category_id,contact_id,expected_cents,first_due_on,recurring,recurrence,details,is_active)
  on public.finance_expense_sources to authenticated;
grant update (source_id,category_id,contact_id,title,due_on,expected_cents,status,notes)
  on public.finance_obligations to authenticated;
grant select,insert on public.finance_receipt_events,public.finance_payment_events,public.finance_loan_events to authenticated;
grant select,insert,update on public.finance_loan_installments to authenticated;
grant update (direction,contact_id,counterparty_name,title,principal_cents,contract_date,first_due_on,
  installment_count,interest_percent,correction_index,status,terms,notes) on public.finance_loans to authenticated;

grant all on public.finance_revenue_sources,public.finance_sales_contracts,public.finance_receivables,
  public.finance_receipt_events,public.finance_expense_sources,public.finance_obligations,
  public.finance_payment_events,public.finance_loans,public.finance_loan_installments,public.finance_loan_events
to service_role;

create or replace view public.finance_receivable_balances
with (security_invoker = true)
as
select r.workspace_id,r.id,r.title,r.due_on,r.expected_cents,r.status,
  coalesce(sum(e.amount_cents),0)::bigint as received_cents,
  greatest(r.expected_cents-coalesce(sum(e.amount_cents),0),0)::bigint as open_cents,
  case when r.status='cancelled' then 'cancelled'
       when coalesce(sum(e.amount_cents),0)>=r.expected_cents then 'received'
       when coalesce(sum(e.amount_cents),0)>0 then 'partial'
       when r.due_on < current_date then 'overdue'
       else 'scheduled' end as balance_status
from public.finance_receivables r
left join public.finance_receipt_events e on e.workspace_id=r.workspace_id and e.receivable_id=r.id
group by r.workspace_id,r.id,r.title,r.due_on,r.expected_cents,r.status;

create or replace view public.finance_obligation_balances
with (security_invoker = true)
as
select o.workspace_id,o.id,o.title,o.due_on,o.expected_cents,o.status,
  coalesce(sum(e.amount_cents),0)::bigint as paid_cents,
  greatest(o.expected_cents-coalesce(sum(e.amount_cents),0),0)::bigint as open_cents,
  case when o.status='cancelled' then 'cancelled'
       when coalesce(sum(e.amount_cents),0)>=o.expected_cents then 'paid'
       when coalesce(sum(e.amount_cents),0)>0 then 'partial'
       when o.due_on < current_date then 'overdue'
       else 'scheduled' end as balance_status
from public.finance_obligations o
left join public.finance_payment_events e on e.workspace_id=o.workspace_id and e.obligation_id=o.id
group by o.workspace_id,o.id,o.title,o.due_on,o.expected_cents,o.status;

grant select on public.finance_receivable_balances,public.finance_obligation_balances to authenticated;

comment on table public.finance_revenue_sources is 'Recurring and one-off revenue origins; receivable rows are generated separately.';
comment on table public.finance_sales_contracts is 'Sales and installment contracts; each scheduled installment is a receivable.';
comment on table public.finance_receipt_events is 'Append-only partial or full receipts linked to canonical cash movements.';
comment on table public.finance_payment_events is 'Append-only partial or full payments linked to canonical cash movements.';
comment on table public.finance_loans is 'Borrowed or lent principal obligations, explicitly separated from operating revenue.';
