alter table public.finance_receivables
  add column waived_principal_cents bigint not null default 0
  check(waived_principal_cents>=0);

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
  from public.finance_receipt_events group by workspace_id,receivable_id
),
balances as (
  select r.workspace_id,r.id,r.title,r.due_on,r.expected_cents,r.status,
    coalesce(e.cash_received_cents,0)::bigint as received_cents,
    greatest(r.expected_cents-coalesce(e.principal_received_cents,0)-r.waived_principal_cents,0)::bigint as open_principal_cents,
    greatest(coalesce(nullif(r.adjustment->>'interestCents','')::bigint,0),0)::bigint as open_interest_cents,
    greatest(coalesce(nullif(r.adjustment->>'fineCents','')::bigint,0),0)::bigint as open_fine_cents,
    greatest(coalesce(nullif(r.adjustment->>'correctionCents','')::bigint,0),0)::bigint as open_correction_cents,
    coalesce(e.cash_received_cents,0)::bigint as cash_received_cents,
    coalesce(e.principal_received_cents,0)::bigint as principal_received_cents,
    coalesce(e.interest_received_cents,0)::bigint as interest_received_cents,
    coalesce(e.fine_received_cents,0)::bigint as fine_received_cents,
    coalesce(e.correction_received_cents,0)::bigint as correction_received_cents,
    e.last_received_at,r.adjustment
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
from periods p left join receivables r using(workspace_id,period) left join loan_collections l using(workspace_id,period);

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
  v_allowed_charges bigint; v_discount bigint; v_waived_new bigint;
begin
  if not private.has_workspace_permission(p_workspace_id,'finance.write') then raise exception 'Not authorized'; end if;
  select * into v_receivable from public.finance_receivables where workspace_id=p_workspace_id and id=p_receivable_id for update;
  if not found or v_receivable.status='cancelled' then raise exception 'Receivable is unavailable'; end if;
  select coalesce(sum(principal_cents),0) into v_principal_paid from public.finance_receipt_events
  where workspace_id=p_workspace_id and receivable_id=p_receivable_id;
  v_original:=greatest(v_receivable.expected_cents-v_principal_paid-v_receivable.waived_principal_cents,0);
  v_interest:=coalesce(nullif(p_adjustment->>'interestCents','')::bigint,0);
  v_fine:=coalesce(nullif(p_adjustment->>'fineCents','')::bigint,0);
  v_correction:=greatest(coalesce(nullif(p_adjustment->>'correctionCents','')::bigint,0),0);
  v_agreed:=coalesce(nullif(p_adjustment->>'agreed','')::bigint,v_original+v_interest+v_fine+v_correction);
  if v_original<=0 or v_agreed<=0 or v_interest<0 or v_fine<0 or v_correction<0
    or v_agreed>v_original+v_interest+v_fine+v_correction then
    raise exception 'Invalid agreed amount for receivable adjustment';
  end if;
  v_allowed_charges:=greatest(least(v_agreed-v_original,v_interest+v_fine+v_correction),0);
  v_discount:=v_interest+v_fine+v_correction-v_allowed_charges;
  v_discount:=least(v_discount,v_correction); v_correction:=v_correction-v_discount;
  v_discount:=v_interest+v_fine+v_correction-v_allowed_charges;
  v_discount:=least(v_discount,v_fine); v_fine:=v_fine-v_discount;
  v_discount:=v_interest+v_fine+v_correction-v_allowed_charges;
  v_discount:=least(v_discount,v_interest); v_interest:=v_interest-v_discount;
  v_waived_new:=greatest(v_original-v_agreed,0);
  p_adjustment:=jsonb_set(p_adjustment,'{original}',to_jsonb(v_original),true);
  p_adjustment:=jsonb_set(p_adjustment,'{interestCents}',to_jsonb(v_interest),true);
  p_adjustment:=jsonb_set(p_adjustment,'{fineCents}',to_jsonb(v_fine),true);
  p_adjustment:=jsonb_set(p_adjustment,'{correctionCents}',to_jsonb(v_correction),true);
  p_adjustment:=jsonb_set(p_adjustment,'{waivedPrincipalCents}',to_jsonb(v_receivable.waived_principal_cents+v_waived_new),true);
  p_adjustment:=jsonb_set(p_adjustment,'{agreed}',to_jsonb(v_agreed),true);
  update public.finance_receivables set adjustment=p_adjustment,
    waived_principal_cents=waived_principal_cents+v_waived_new,updated_by=(select auth.uid())
  where workspace_id=p_workspace_id and id=p_receivable_id;
  insert into public.finance_receivable_adjustments(workspace_id,receivable_id,adjustment,reason,created_by)
  values(p_workspace_id,p_receivable_id,p_adjustment,coalesce(p_reason,''),(select auth.uid()));
  return p_receivable_id;
end;
$$;

create or replace function public.finance_record_adjusted_receipt(
  p_workspace_id uuid,p_receivable_id uuid,p_account_id uuid,p_amount_cents bigint,
  p_received_at timestamptz,p_request_id uuid,p_reason text default '',p_notes text default ''
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_receivable public.finance_receivables%rowtype;
  v_contract public.finance_sales_contracts%rowtype;
  v_source public.finance_revenue_sources%rowtype;
  v_principal_paid bigint; v_cash_received_prior bigint;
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
  select coalesce(sum(principal_cents),0),coalesce(sum(amount_cents),0)
  into v_principal_paid,v_cash_received_prior
  from public.finance_receipt_events where workspace_id=p_workspace_id and receivable_id=p_receivable_id;

  v_open_principal:=greatest(v_receivable.expected_cents-v_principal_paid-v_receivable.waived_principal_cents,0);
  v_open_interest:=greatest(coalesce(nullif(v_receivable.adjustment->>'interestCents','')::bigint,0),0);
  v_open_fine:=greatest(coalesce(nullif(v_receivable.adjustment->>'fineCents','')::bigint,0),0);
  v_open_correction:=greatest(coalesce(nullif(v_receivable.adjustment->>'correctionCents','')::bigint,0),0);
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
      'waivedPrincipalCents',v_receivable.waived_principal_cents,
      'agreed',v_cash_received_prior+p_amount_cents+(v_open_principal-v_principal_component)
        +(v_open_interest-v_interest_component)+(v_open_fine-v_fine_component)+(v_open_correction-v_correction_component)
    ) where workspace_id=p_workspace_id and id=p_receivable_id;
  else
    update public.finance_receivables set adjustment='{}'::jsonb
    where workspace_id=p_workspace_id and id=p_receivable_id;
  end if;
  return v_movement_id;
end;
$$;
alter function public.finance_record_adjusted_receipt(uuid,uuid,uuid,bigint,timestamptz,uuid,text,text) security definer;
revoke all on function public.finance_record_adjusted_receipt(uuid,uuid,uuid,bigint,timestamptz,uuid,text,text) from public,anon;
grant execute on function public.finance_record_adjusted_receipt(uuid,uuid,uuid,bigint,timestamptz,uuid,text,text) to authenticated;
revoke all on function public.finance_adjust_receivable(uuid,uuid,jsonb,text) from public,anon;
grant execute on function public.finance_adjust_receivable(uuid,uuid,jsonb,text) to authenticated;
