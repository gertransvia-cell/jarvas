-- Preserve the full legacy revenue workflow on the native workspace schema:
-- contract terms, installment planning, correction/late-charge quotes, receipts and documents.

alter table public.finance_sales_contracts
  add column buyer_cpf text not null default '',
  add column buyer_rg text not null default '',
  add column address text not null default '',
  add column postal_code text not null default '',
  add column city text not null default '',
  add column state text not null default '',
  add column phone text not null default '',
  add column email text not null default '',
  add column installment_plan_mode text not null default 'count',
  add column installment_amount_cents bigint,
  add column remainder_at text,
  add column first_due_on date;

alter table public.finance_sales_contracts
  drop constraint if exists finance_sales_contracts_status_check;
alter table public.finance_sales_contracts
  add constraint finance_sales_contracts_status_check
  check (status in ('draft','active','completed','cancelled','paused','forgiven','legal','renegotiated'));
alter table public.finance_sales_contracts
  add constraint finance_sales_contracts_plan_mode_check
  check (installment_plan_mode in ('count','value'));
alter table public.finance_sales_contracts
  add constraint finance_sales_contracts_remainder_at_check
  check (remainder_at is null or remainder_at in ('first','last'));

alter table public.finance_receivables
  add column adjustment jsonb not null default '{}'::jsonb;

alter table public.finance_receipt_events
  add column principal_cents bigint not null default 0,
  add column interest_cents bigint not null default 0,
  add column fine_cents bigint not null default 0,
  add column correction_cents bigint not null default 0,
  add column reason text not null default '';
update public.finance_receipt_events set principal_cents=amount_cents where principal_cents=0;
alter table public.finance_receipt_events
  add constraint finance_receipt_events_components_nonnegative
  check (principal_cents>=0 and interest_cents>=0 and fine_cents>=0 and correction_cents>=0),
  add constraint finance_receipt_events_components_sum
  check (amount_cents=principal_cents+interest_cents+fine_cents+correction_cents),
  add constraint finance_receipt_events_reason_length check(length(reason)<=1000);

create table public.finance_receivable_adjustments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  receivable_id uuid not null,
  adjustment jsonb not null,
  reason text not null default '',
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  foreign key(workspace_id,receivable_id) references public.finance_receivables(workspace_id,id) on delete restrict,
  unique(workspace_id,id),
  check(length(reason)<=1000)
);
create index finance_receivable_adjustments_receivable_idx
  on public.finance_receivable_adjustments(workspace_id,receivable_id,created_at desc);
alter table public.finance_receivable_adjustments enable row level security;
create policy finance_receivable_adjustments_read on public.finance_receivable_adjustments
  for select to authenticated using(private.has_workspace_permission(workspace_id,'finance.read'));
grant select on public.finance_receivable_adjustments to authenticated;

create table public.finance_files (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  receivable_id uuid,
  contract_id uuid,
  file_name text not null check(length(file_name) between 1 and 255),
  mime_type text not null,
  byte_size bigint not null check(byte_size>0 and byte_size<=10485760),
  storage_path text not null unique,
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  foreign key(workspace_id,receivable_id) references public.finance_receivables(workspace_id,id) on delete restrict,
  foreign key(workspace_id,contract_id) references public.finance_sales_contracts(workspace_id,id) on delete restrict,
  check ((receivable_id is not null)::integer + (contract_id is not null)::integer = 1),
  unique(workspace_id,id)
);
create index finance_files_receivable_idx on public.finance_files(workspace_id,receivable_id) where receivable_id is not null;
create index finance_files_contract_idx on public.finance_files(workspace_id,contract_id) where contract_id is not null;
alter table public.finance_files enable row level security;
create policy finance_files_read on public.finance_files
  for select to authenticated using(private.has_workspace_permission(workspace_id,'finance.read'));
create policy finance_files_insert on public.finance_files
  for insert to authenticated with check (
    private.has_workspace_permission(workspace_id,'finance.write')
    and created_by=(select auth.uid())
    and (
      (receivable_id is not null and exists(select 1 from public.finance_receivables r where r.workspace_id=workspace_id and r.id=receivable_id))
      or
      (contract_id is not null and exists(select 1 from public.finance_sales_contracts c where c.workspace_id=workspace_id and c.id=contract_id))
    )
  );
grant select,insert on public.finance_files to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('finance-documents','finance-documents',false,10485760,array['application/pdf','image/jpeg','image/png','image/webp'])
on conflict(id) do update set public=false,file_size_limit=10485760,allowed_mime_types=excluded.allowed_mime_types;

create policy finance_documents_select on storage.objects
for select to authenticated
using (
  bucket_id='finance-documents'
  and split_part(name,'/',1) ~* '^[0-9a-f-]{36}$'
  and private.has_workspace_permission(split_part(name,'/',1)::uuid,'finance.read')
);
create policy finance_documents_insert on storage.objects
for insert to authenticated
with check (
  bucket_id='finance-documents'
  and split_part(name,'/',1) ~* '^[0-9a-f-]{36}$'
  and private.has_workspace_permission(split_part(name,'/',1)::uuid,'finance.write')
);

drop view if exists public.finance_monthly_receivables;
drop view if exists public.finance_receivable_balances;
create view public.finance_receivable_balances
with (security_invoker=true)
as
with events as (
  select workspace_id,receivable_id,
    coalesce(sum(amount_cents),0)::bigint as cash_received_cents,
    coalesce(sum(principal_cents),0)::bigint as principal_received_cents,
    coalesce(sum(interest_cents),0)::bigint as interest_received_cents,
    coalesce(sum(fine_cents),0)::bigint as fine_received_cents,
    coalesce(sum(correction_cents),0)::bigint as correction_received_cents,
    max(received_at) as last_received_at
  from public.finance_receipt_events
  group by workspace_id,receivable_id
),
balances as (
  select r.workspace_id,r.id,r.title,r.due_on,r.expected_cents,r.status,
    coalesce(e.cash_received_cents,0)::bigint as received_cents,
    greatest(r.expected_cents-coalesce(e.principal_received_cents,0),0)::bigint as open_principal_cents,
    greatest(coalesce(nullif(r.adjustment->>'interestCents','')::bigint,0)-coalesce(e.interest_received_cents,0),0)::bigint as open_interest_cents,
    greatest(coalesce(nullif(r.adjustment->>'fineCents','')::bigint,0)-coalesce(e.fine_received_cents,0),0)::bigint as open_fine_cents,
    greatest(coalesce(nullif(r.adjustment->>'correctionCents','')::bigint,0)-coalesce(e.correction_received_cents,0),0)::bigint as open_correction_cents,
    coalesce(e.cash_received_cents,0)::bigint as cash_received_cents,
    coalesce(e.principal_received_cents,0)::bigint as principal_received_cents,
    coalesce(e.interest_received_cents,0)::bigint as interest_received_cents,
    coalesce(e.fine_received_cents,0)::bigint as fine_received_cents,
    coalesce(e.correction_received_cents,0)::bigint as correction_received_cents,
    e.last_received_at,
    r.adjustment
  from public.finance_receivables r
  left join events e on e.workspace_id=r.workspace_id and e.receivable_id=r.id
)
select workspace_id,id,title,due_on,expected_cents,status,received_cents,
  (open_principal_cents+open_interest_cents+open_fine_cents+open_correction_cents)::bigint as open_cents,
  case
    when status='cancelled' then 'cancelled'
    when open_principal_cents+open_interest_cents+open_fine_cents+open_correction_cents=0 then 'received'
    when received_cents>0 then 'partial'
    when due_on<current_date then 'overdue'
    else 'scheduled'
  end as balance_status,
  (received_cents+open_principal_cents+open_interest_cents+open_fine_cents+open_correction_cents)::bigint as due_cents,
  cash_received_cents,principal_received_cents,interest_received_cents,fine_received_cents,correction_received_cents,
  open_principal_cents,open_interest_cents,open_fine_cents,open_correction_cents,last_received_at,adjustment
from balances;

create view public.finance_monthly_receivables
with (security_invoker=true)
as
with receivables as (
  select workspace_id,to_char(due_on,'YYYY-MM') as period,
    sum(due_cents)::bigint as expected_cents,
    sum(cash_received_cents)::bigint as received_cents,
    sum(open_cents)::bigint as open_cents,
    count(*)::bigint as receivable_count
  from public.finance_receivable_balances
  where balance_status<>'cancelled'
  group by workspace_id,to_char(due_on,'YYYY-MM')
),
loan_collections as (
  select workspace_id,to_char(due_on,'YYYY-MM') as period,
    sum(expected_principal_cents+expected_interest_cents+expected_fees_cents)::bigint as expected_cents,
    sum(paid_principal_cents+paid_interest_cents+paid_fees_cents)::bigint as received_cents,
    sum(open_cents)::bigint as open_cents,
    count(*)::bigint as receivable_count
  from public.finance_loan_installment_balances
  where direction='lent' and balance_status<>'cancelled'
  group by workspace_id,to_char(due_on,'YYYY-MM')
),
periods as (select workspace_id,period from receivables union select workspace_id,period from loan_collections)
select p.workspace_id,p.period,
  (coalesce(r.expected_cents,0)+coalesce(l.expected_cents,0))::bigint as expected_cents,
  (coalesce(r.received_cents,0)+coalesce(l.received_cents,0))::bigint as received_cents,
  (coalesce(r.open_cents,0)+coalesce(l.open_cents,0))::bigint as open_cents,
  (coalesce(r.receivable_count,0)+coalesce(l.receivable_count,0))::bigint as receivable_count
from periods p
left join receivables r using(workspace_id,period)
left join loan_collections l using(workspace_id,period);

create or replace function public.finance_record_adjusted_receipt(
  p_workspace_id uuid,p_receivable_id uuid,p_account_id uuid,p_amount_cents bigint,
  p_received_at timestamptz,p_request_id uuid,p_reason text default '',p_notes text default ''
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_receivable public.finance_receivables%rowtype;
  v_contract public.finance_sales_contracts%rowtype;
  v_source public.finance_revenue_sources%rowtype;
  v_principal_paid bigint; v_interest_paid bigint; v_fine_paid bigint; v_correction_paid bigint;
  v_open_principal bigint; v_open_interest bigint; v_open_fine bigint; v_open_correction bigint;
  v_interest_component bigint; v_fine_component bigint; v_correction_component bigint; v_principal_component bigint;
  v_remaining bigint; v_movement_id uuid; v_source_label text; v_source_contact_id uuid; v_contact_name text;
begin
  if not private.has_workspace_permission(p_workspace_id,'finance.write') then raise exception 'Not authorized'; end if;
  select * into v_receivable from public.finance_receivables
  where workspace_id=p_workspace_id and id=p_receivable_id for update;
  if not found or v_receivable.status='cancelled' then raise exception 'Receivable is unavailable'; end if;

  select id into v_movement_id from public.finance_movements
  where workspace_id=p_workspace_id and idempotency_key=p_request_id::text;
  if v_movement_id is not null then return v_movement_id; end if;

  select coalesce(sum(principal_cents),0),coalesce(sum(interest_cents),0),
    coalesce(sum(fine_cents),0),coalesce(sum(correction_cents),0)
  into v_principal_paid,v_interest_paid,v_fine_paid,v_correction_paid
  from public.finance_receipt_events where workspace_id=p_workspace_id and receivable_id=p_receivable_id;

  v_open_principal:=greatest(v_receivable.expected_cents-v_principal_paid,0);
  v_open_interest:=greatest(coalesce(nullif(v_receivable.adjustment->>'interestCents','')::bigint,0)-v_interest_paid,0);
  v_open_fine:=greatest(coalesce(nullif(v_receivable.adjustment->>'fineCents','')::bigint,0)-v_fine_paid,0);
  v_open_correction:=greatest(coalesce(nullif(v_receivable.adjustment->>'correctionCents','')::bigint,0)-v_correction_paid,0);
  if p_amount_cents<=0 or p_amount_cents>v_open_principal+v_open_interest+v_open_fine+v_open_correction then
    raise exception 'Receipt amount exceeds the adjusted outstanding receivable';
  end if;

  v_remaining:=p_amount_cents;
  v_interest_component:=least(v_remaining,v_open_interest); v_remaining:=v_remaining-v_interest_component;
  v_fine_component:=least(v_remaining,v_open_fine); v_remaining:=v_remaining-v_fine_component;
  v_correction_component:=least(v_remaining,v_open_correction); v_remaining:=v_remaining-v_correction_component;
  v_principal_component:=least(v_remaining,v_open_principal);
  if v_interest_component+v_fine_component+v_correction_component+v_principal_component<>p_amount_cents then
    raise exception 'Receipt allocation is inconsistent';
  end if;

  v_source_label:=v_receivable.title; v_source_contact_id:=v_receivable.contact_id;
  if v_receivable.contract_id is not null then
    select * into v_contract from public.finance_sales_contracts where workspace_id=p_workspace_id and id=v_receivable.contract_id;
    v_source_label:=v_contract.buyer_name; v_source_contact_id:=coalesce(v_source_contact_id,v_contract.contact_id);
  elsif v_receivable.source_id is not null then
    select * into v_source from public.finance_revenue_sources where workspace_id=p_workspace_id and id=v_receivable.source_id;
    v_source_label:=v_source.title; v_source_contact_id:=coalesce(v_source_contact_id,v_source.contact_id);
  end if;
  if v_source_contact_id is not null then
    select name into v_contact_name from public.contacts where workspace_id=p_workspace_id and id=v_source_contact_id;
    if v_contact_name is not null then v_source_label:=v_contact_name; end if;
  end if;

  insert into public.finance_movements(
    workspace_id,movement_type,amount_cents,currency_code,occurred_at,status,destination_account_id,
    source_contact_id,source_label,category_id,description,source_module,source_entity_id,idempotency_key,settled_at,created_by
  ) values (
    p_workspace_id,'income',p_amount_cents,'BRL',p_received_at,'settled',p_account_id,
    v_source_contact_id,v_source_label,v_receivable.category_id,v_receivable.title,
    case when v_receivable.contract_id is not null then 'sales_contract' when v_receivable.source_id is not null then 'revenue_source' else 'receivable' end,
    v_receivable.id::text,p_request_id::text,p_received_at,(select auth.uid())
  ) returning id into v_movement_id;

  insert into public.finance_receipt_events(
    workspace_id,receivable_id,movement_id,amount_cents,principal_cents,interest_cents,fine_cents,correction_cents,
    received_at,reason,notes,created_by
  ) values (
    p_workspace_id,p_receivable_id,v_movement_id,p_amount_cents,v_principal_component,v_interest_component,
    v_fine_component,v_correction_component,p_received_at,coalesce(p_reason,''),coalesce(p_notes,''),(select auth.uid())
  );

  if v_principal_component<v_open_principal or v_interest_component<v_open_interest
    or v_fine_component<v_open_fine or v_correction_component<v_open_correction then
    update public.finance_receivables set adjustment=jsonb_build_object(
      'date',p_received_at::date,'original',v_open_principal-v_principal_component,
      'interestCents',v_open_interest-v_interest_component,'fineCents',v_open_fine-v_fine_component,
      'correctionCents',v_open_correction-v_correction_component,
      'agreed',(v_open_principal-v_principal_component)+(v_open_interest-v_interest_component)
        +(v_open_fine-v_fine_component)+(v_open_correction-v_correction_component)
    ) where workspace_id=p_workspace_id and id=p_receivable_id;
  else
    update public.finance_receivables set adjustment='{}'::jsonb
    where workspace_id=p_workspace_id and id=p_receivable_id;
  end if;
  return v_movement_id;
end;
$$;

create or replace function public.finance_record_receipt(
  p_workspace_id uuid,p_receivable_id uuid,p_account_id uuid,p_amount_cents bigint,
  p_received_at timestamptz,p_request_id uuid,p_notes text default ''
)
returns uuid
language sql
security invoker
set search_path = ''
as $$
  select public.finance_record_adjusted_receipt(
    p_workspace_id,p_receivable_id,p_account_id,p_amount_cents,p_received_at,p_request_id,'',p_notes
  );
$$;

create or replace function private.validate_finance_event_movement()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_movement public.finance_movements%rowtype;
  v_receivable public.finance_receivables%rowtype;
  v_obligation public.finance_obligations%rowtype;
  v_loan public.finance_loans%rowtype;
  v_installment public.finance_loan_installments%rowtype;
  v_allocated bigint;
begin
  select * into v_movement from public.finance_movements
  where workspace_id=new.workspace_id and id=new.movement_id for update;
  if not found then raise exception 'Linked finance movement does not exist in this workspace'; end if;

  if tg_table_name='finance_receipt_events' then
    select * into v_receivable from public.finance_receivables
    where workspace_id=new.workspace_id and id=new.receivable_id for update;
    if not found or v_receivable.status='cancelled' then raise exception 'Receivable is unavailable'; end if;
    if new.amount_cents<>new.principal_cents+new.interest_cents+new.fine_cents+new.correction_cents then
      raise exception 'Receipt components must equal total cash received';
    end if;
    if v_movement.movement_type<>'income' or v_movement.destination_account_id is null then
      raise exception 'Receipt events must allocate an income movement deposited into an account';
    end if;
    select coalesce(sum(principal_cents),0) into v_allocated from public.finance_receipt_events
    where workspace_id=new.workspace_id and receivable_id=new.receivable_id and id<>new.id;
    if v_allocated+new.principal_cents>v_receivable.expected_cents then raise exception 'Principal receipts exceed the receivable total'; end if;
    select coalesce(sum(amount_cents),0) into v_allocated from public.finance_receipt_events
    where workspace_id=new.workspace_id and movement_id=new.movement_id and id<>new.id;
    if v_allocated+new.amount_cents>v_movement.amount_cents then raise exception 'Receipt allocations exceed the linked movement'; end if;
  elsif tg_table_name='finance_payment_events' then
    select * into v_obligation from public.finance_obligations
    where workspace_id=new.workspace_id and id=new.obligation_id for update;
    if not found or v_obligation.status='cancelled' then raise exception 'Obligation is unavailable'; end if;
    if v_movement.movement_type not in ('expense','loan_repayment') or v_movement.source_account_id is null then
      raise exception 'Payment events must allocate an outgoing movement from an account';
    end if;
    select coalesce(sum(amount_cents),0) into v_allocated from public.finance_payment_events
    where workspace_id=new.workspace_id and obligation_id=new.obligation_id and id<>new.id;
    if v_allocated+new.amount_cents>v_obligation.expected_cents then raise exception 'Payment events exceed the obligation total'; end if;
    select coalesce(sum(amount_cents),0) into v_allocated from public.finance_payment_events
    where workspace_id=new.workspace_id and movement_id=new.movement_id and id<>new.id;
    if v_allocated+new.amount_cents>v_movement.amount_cents then raise exception 'Payment allocations exceed the linked movement'; end if;
  elsif tg_table_name='finance_loan_events' then
    select * into v_loan from public.finance_loans
    where workspace_id=new.workspace_id and id=new.loan_id for update;
    if not found then raise exception 'Loan is unavailable'; end if;
    if new.principal_cents+new.interest_cents+new.fees_cents<>v_movement.amount_cents then
      raise exception 'Loan event components must equal the linked movement amount';
    end if;
    if (v_loan.direction='borrowed' and new.event_type='disbursement' and v_movement.movement_type<>'loan_disbursement')
      or (v_loan.direction='borrowed' and new.event_type='repayment' and v_movement.movement_type<>'loan_repayment')
      or (v_loan.direction='lent' and new.event_type='grant' and v_movement.movement_type<>'expense')
      or (v_loan.direction='lent' and new.event_type='collection' and v_movement.movement_type<>'income')
      or (v_loan.direction='borrowed' and new.event_type not in ('disbursement','repayment'))
      or (v_loan.direction='lent' and new.event_type not in ('grant','collection')) then
      raise exception 'Loan event type does not match loan direction';
    end if;
    if (new.event_type in ('repayment','collection') and new.installment_id is null)
      or (new.event_type in ('disbursement','grant') and new.installment_id is not null) then
      raise exception 'Loan repayment/collection must identify an installment';
    end if;
    if new.installment_id is not null then
      select * into v_installment from public.finance_loan_installments
      where workspace_id=new.workspace_id and id=new.installment_id and loan_id=new.loan_id for update;
      if not found then raise exception 'Loan installment does not belong to this loan'; end if;
      select coalesce(sum(principal_cents),0) into v_allocated from public.finance_loan_events
      where workspace_id=new.workspace_id and installment_id=new.installment_id and id<>new.id;
      if v_allocated+new.principal_cents>v_installment.principal_cents then raise exception 'Principal paid exceeds installment'; end if;
      select coalesce(sum(interest_cents),0) into v_allocated from public.finance_loan_events
      where workspace_id=new.workspace_id and installment_id=new.installment_id and id<>new.id;
      if v_allocated+new.interest_cents>v_installment.interest_cents then raise exception 'Interest paid exceeds installment'; end if;
      select coalesce(sum(fees_cents),0) into v_allocated from public.finance_loan_events
      where workspace_id=new.workspace_id and installment_id=new.installment_id and id<>new.id;
      if v_allocated+new.fees_cents>v_installment.fees_cents then raise exception 'Fees paid exceed installment'; end if;
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.validate_finance_event_movement() from public,anon,authenticated;

create or replace function public.finance_adjust_receivable(
  p_workspace_id uuid,p_receivable_id uuid,p_adjustment jsonb,p_reason text default ''
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare v_receivable public.finance_receivables%rowtype; v_principal_paid bigint; v_id uuid:=gen_random_uuid();
  v_interest bigint; v_fine bigint; v_correction bigint; v_original bigint; v_agreed bigint;
begin
  if not private.has_workspace_permission(p_workspace_id,'finance.write') then raise exception 'Not authorized'; end if;
  select * into v_receivable from public.finance_receivables where workspace_id=p_workspace_id and id=p_receivable_id for update;
  if not found or v_receivable.status='cancelled' then raise exception 'Receivable is unavailable'; end if;
  select coalesce(sum(principal_cents),0) into v_principal_paid from public.finance_receipt_events
  where workspace_id=p_workspace_id and receivable_id=p_receivable_id;
  v_original:=greatest(v_receivable.expected_cents-v_principal_paid,0);
  v_interest:=coalesce(nullif(p_adjustment->>'interestCents','')::bigint,0);
  v_fine:=coalesce(nullif(p_adjustment->>'fineCents','')::bigint,0);
  v_correction:=coalesce(nullif(p_adjustment->>'correctionCents','')::bigint,0);
  v_agreed:=coalesce(nullif(p_adjustment->>'agreed','')::bigint,v_original+v_interest+v_fine+v_correction);
  if v_original<=0 or v_agreed<0 or v_interest<0 or v_fine<0 or v_correction<0 then
    raise exception 'Invalid receivable adjustment';
  end if;
  update public.finance_receivables set adjustment=p_adjustment,updated_by=(select auth.uid())
  where workspace_id=p_workspace_id and id=p_receivable_id;
  insert into public.finance_receivable_adjustments(workspace_id,receivable_id,adjustment,reason,created_by)
  values(p_workspace_id,p_receivable_id,p_adjustment,coalesce(p_reason,''),(select auth.uid()));
  return p_receivable_id;
end;
$$;
revoke all on function public.finance_adjust_receivable(uuid,uuid,jsonb,text) from public,anon;
grant execute on function public.finance_adjust_receivable(uuid,uuid,jsonb,text) to authenticated;

create or replace function public.finance_edit_receivable_installment(
  p_workspace_id uuid,p_receivable_id uuid,p_due_on date,p_expected_cents bigint,p_notes text default ''
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare v_receivable public.finance_receivables%rowtype; v_events integer;
begin
  if not private.has_workspace_permission(p_workspace_id,'finance.write') then raise exception 'Not authorized'; end if;
  select * into v_receivable from public.finance_receivables where workspace_id=p_workspace_id and id=p_receivable_id for update;
  if not found or v_receivable.status='cancelled' then raise exception 'Receivable is unavailable'; end if;
  select count(*) into v_events from public.finance_receipt_events where workspace_id=p_workspace_id and receivable_id=p_receivable_id;
  if v_events>0 then raise exception 'Installments with receipt history cannot be edited; create an adjustment instead'; end if;
  if p_expected_cents<=0 then raise exception 'Installment amount must be positive'; end if;
  update public.finance_receivables set due_on=p_due_on,expected_cents=p_expected_cents,
    notes=left(coalesce(p_notes,''),2000),adjustment='{}'::jsonb,updated_by=(select auth.uid())
  where workspace_id=p_workspace_id and id=p_receivable_id;
  return p_receivable_id;
end;
$$;
revoke all on function public.finance_edit_receivable_installment(uuid,uuid,date,bigint,text) from public,anon;
grant execute on function public.finance_edit_receivable_installment(uuid,uuid,date,bigint,text) to authenticated;

create or replace function public.finance_set_sales_contract_status(p_workspace_id uuid,p_contract_id uuid,p_status text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.has_workspace_permission(p_workspace_id,'finance.write') then raise exception 'Not authorized'; end if;
  if p_status not in ('draft','active','completed','cancelled','paused','forgiven','legal','renegotiated') then raise exception 'Invalid contract status'; end if;
  update public.finance_sales_contracts set status=p_status,updated_by=(select auth.uid())
  where workspace_id=p_workspace_id and id=p_contract_id;
  if not found then raise exception 'Contract is unavailable'; end if;
  return p_contract_id;
end;
$$;
revoke all on function public.finance_set_sales_contract_status(uuid,uuid,text) from public,anon;
grant execute on function public.finance_set_sales_contract_status(uuid,uuid,text) to authenticated;

create or replace function public.finance_update_revenue_source_adjustment(p_workspace_id uuid,p_source_id uuid,p_adjustment jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.has_workspace_permission(p_workspace_id,'finance.write') then raise exception 'Not authorized'; end if;
  update public.finance_revenue_sources set details=jsonb_set(coalesce(details,'{}'::jsonb),'{axion_reajustes}',p_adjustment,true),
    updated_by=(select auth.uid())
  where workspace_id=p_workspace_id and id=p_source_id;
  if not found then raise exception 'Revenue source is unavailable'; end if;
  return p_source_id;
end;
$$;
revoke all on function public.finance_update_revenue_source_adjustment(uuid,uuid,jsonb) from public,anon;
grant execute on function public.finance_update_revenue_source_adjustment(uuid,uuid,jsonb) to authenticated;

create or replace function private.cancel_finance_schedule_children()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_table_name='finance_sales_contracts' and new.status in ('cancelled','forgiven') and old.status not in ('cancelled','forgiven') then
    update public.finance_receivables set status='cancelled'
    where workspace_id=new.workspace_id and contract_id=new.id and status='scheduled';
  elsif tg_table_name='finance_loans' and new.status='cancelled' and old.status<>'cancelled' then
    update public.finance_loan_installments set status='cancelled'
    where workspace_id=new.workspace_id and loan_id=new.id and status='scheduled';
  end if;
  return new;
end;
$$;
