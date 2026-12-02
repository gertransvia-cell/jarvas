-- Loan installment balances become part of monthly forecasts; partial payments are component-aware.

create or replace view public.finance_loan_installment_balances
with (security_invoker = true)
as
select
  i.workspace_id,i.id,i.loan_id,l.direction,l.title as loan_title,l.counterparty_name,
  i.number,i.due_on,i.status,
  i.principal_cents as expected_principal_cents,
  i.interest_cents as expected_interest_cents,
  i.fees_cents as expected_fees_cents,
  coalesce(sum(e.principal_cents),0)::bigint as paid_principal_cents,
  coalesce(sum(e.interest_cents),0)::bigint as paid_interest_cents,
  coalesce(sum(e.fees_cents),0)::bigint as paid_fees_cents,
  greatest(i.principal_cents-coalesce(sum(e.principal_cents),0),0)::bigint as open_principal_cents,
  greatest(i.interest_cents-coalesce(sum(e.interest_cents),0),0)::bigint as open_interest_cents,
  greatest(i.fees_cents-coalesce(sum(e.fees_cents),0),0)::bigint as open_fees_cents,
  greatest(i.principal_cents+i.interest_cents+i.fees_cents-coalesce(sum(e.principal_cents+e.interest_cents+e.fees_cents),0),0)::bigint as open_cents,
  case
    when i.status='cancelled' or l.status='cancelled' then 'cancelled'
    when coalesce(sum(e.principal_cents+e.interest_cents+e.fees_cents),0)>=i.principal_cents+i.interest_cents+i.fees_cents then 'paid'
    when coalesce(sum(e.principal_cents+e.interest_cents+e.fees_cents),0)>0 then 'partial'
    when i.due_on<current_date then 'overdue'
    else 'scheduled'
  end as balance_status
from public.finance_loan_installments i
join public.finance_loans l on l.workspace_id=i.workspace_id and l.id=i.loan_id
left join public.finance_loan_events e on e.workspace_id=i.workspace_id and e.installment_id=i.id
group by i.workspace_id,i.id,i.loan_id,l.direction,l.title,l.counterparty_name,l.status,
  i.number,i.due_on,i.status,i.principal_cents,i.interest_cents,i.fees_cents;

grant select on public.finance_loan_installment_balances to authenticated;

drop view if exists public.finance_monthly_commitments;
create view public.finance_monthly_commitments
with (security_invoker = true)
as
with card_projection as (
  select workspace_id,card_id,period,projected_cents,invoice_confirmed,projection_source
  from public.finance_card_invoice_projection
  where status in ('open','closed','projected')
),
open_obligations as (
  select o.workspace_id,o.id,o.due_on,to_char(o.due_on,'YYYY-MM') as period,o.open_cents,
    l.card_id,l.linked_cents
  from public.finance_obligation_balances o
  left join public.finance_card_liability_links l
    on l.workspace_id=o.workspace_id and l.obligation_id=o.id
  where o.balance_status not in ('paid','cancelled') and o.open_cents>0
),
obligation_adjusted as (
  select o.workspace_id,o.period,
    greatest(o.open_cents-case when p.card_id is not null then least(o.open_cents,o.linked_cents) else 0 end,0)::bigint as open_cents
  from open_obligations o
  left join card_projection p on p.workspace_id=o.workspace_id and p.card_id=o.card_id and p.period=o.period
),
monthly_obligations as (
  select workspace_id,period,sum(open_cents)::bigint as obligations_cents
  from obligation_adjusted group by workspace_id,period
),
monthly_cards as (
  select workspace_id,period,sum(projected_cents)::bigint as cards_cents
  from card_projection group by workspace_id,period
),
monthly_loan_repayments as (
  select workspace_id,to_char(due_on,'YYYY-MM') as period,sum(open_cents)::bigint as loan_repayments_cents
  from public.finance_loan_installment_balances
  where direction='borrowed' and balance_status not in ('paid','cancelled') and open_cents>0
  group by workspace_id,to_char(due_on,'YYYY-MM')
),
periods as (
  select workspace_id,period from monthly_obligations
  union select workspace_id,period from monthly_cards
  union select workspace_id,period from monthly_loan_repayments
)
select p.workspace_id,p.period,
  coalesce(o.obligations_cents,0)::bigint as obligations_cents,
  coalesce(c.cards_cents,0)::bigint as cards_cents,
  (coalesce(o.obligations_cents,0)+coalesce(c.cards_cents,0)+coalesce(l.loan_repayments_cents,0))::bigint as total_commitments_cents,
  coalesce(l.loan_repayments_cents,0)::bigint as loan_repayments_cents
from periods p
left join monthly_obligations o using(workspace_id,period)
left join monthly_cards c using(workspace_id,period)
left join monthly_loan_repayments l using(workspace_id,period);

drop view if exists public.finance_monthly_receivables;
create view public.finance_monthly_receivables
with (security_invoker = true)
as
with receivables as (
  select workspace_id,to_char(due_on,'YYYY-MM') as period,
    sum(expected_cents)::bigint as expected_cents,
    sum(received_cents)::bigint as received_cents,
    sum(open_cents)::bigint as open_cents,
    count(*)::bigint as receivable_count
  from public.finance_receivable_balances
  where balance_status <> 'cancelled'
  group by workspace_id,to_char(due_on,'YYYY-MM')
),
loan_collections as (
  select workspace_id,to_char(due_on,'YYYY-MM') as period,
    sum(expected_principal_cents+expected_interest_cents+expected_fees_cents)::bigint as expected_cents,
    sum(paid_principal_cents+paid_interest_cents+paid_fees_cents)::bigint as received_cents,
    sum(open_cents)::bigint as open_cents,
    count(*)::bigint as receivable_count
  from public.finance_loan_installment_balances
  where direction='lent' and balance_status <> 'cancelled'
  group by workspace_id,to_char(due_on,'YYYY-MM')
),
periods as (
  select workspace_id,period from receivables
  union select workspace_id,period from loan_collections
)
select p.workspace_id,p.period,
  (coalesce(r.expected_cents,0)+coalesce(l.expected_cents,0))::bigint as expected_cents,
  (coalesce(r.received_cents,0)+coalesce(l.received_cents,0))::bigint as received_cents,
  (coalesce(r.open_cents,0)+coalesce(l.open_cents,0))::bigint as open_cents,
  (coalesce(r.receivable_count,0)+coalesce(l.receivable_count,0))::bigint as receivable_count
from periods p
left join receivables r using(workspace_id,period)
left join loan_collections l using(workspace_id,period);

create or replace function public.finance_record_loan_event(
  p_workspace_id uuid,p_loan_id uuid,p_installment_id uuid,p_event_type text,
  p_account_id uuid,p_amount_cents bigint,p_principal_cents bigint,p_interest_cents bigint,p_fees_cents bigint,
  p_occurred_at timestamptz,p_request_id uuid,p_category_id uuid default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare v_loan public.finance_loans%rowtype; v_event_id uuid:=gen_random_uuid(); v_movement_id uuid; v_kind text;
begin
  if not private.has_workspace_permission(p_workspace_id,'finance.write') then raise exception 'Not authorized'; end if;
  select * into v_loan from public.finance_loans where workspace_id=p_workspace_id and id=p_loan_id for update;
  if not found or v_loan.status in ('cancelled','completed') then raise exception 'Loan is unavailable'; end if;
  if p_amount_cents<=0 or p_principal_cents+p_interest_cents+p_fees_cents<>p_amount_cents then
    raise exception 'Loan event components must equal total amount'; end if;
  if (p_event_type in ('repayment','collection') and p_installment_id is null)
    or (p_event_type in ('disbursement','grant') and p_installment_id is not null) then
    raise exception 'Repayment/collection must identify an installment; initial disbursement/grant must not';
  end if;
  select id into v_movement_id from public.finance_movements where workspace_id=p_workspace_id and idempotency_key=p_request_id::text;
  if v_movement_id is not null then return v_movement_id; end if;

  if v_loan.direction='borrowed' and p_event_type='disbursement' then
    v_kind:='loan_disbursement';
    if exists(select 1 from public.finance_loan_events where workspace_id=p_workspace_id and loan_id=p_loan_id and event_type='disbursement') then
      raise exception 'Loan disbursement has already been recorded';
    end if;
    insert into public.finance_movements(workspace_id,movement_type,amount_cents,occurred_at,status,destination_account_id,
      source_label,description,source_module,source_entity_id,idempotency_key,settled_at,created_by)
    values(p_workspace_id,v_kind,p_amount_cents,p_occurred_at,'settled',p_account_id,v_loan.counterparty_name,
      v_loan.title,'loan',v_event_id::text,p_request_id::text,p_occurred_at,(select auth.uid()))
    returning id into v_movement_id;
  elsif v_loan.direction='borrowed' and p_event_type='repayment' then
    v_kind:='loan_repayment';
    insert into public.finance_movements(workspace_id,movement_type,amount_cents,occurred_at,status,source_account_id,
      destination_label,category_id,description,source_module,source_entity_id,idempotency_key,settled_at,created_by)
    values(p_workspace_id,v_kind,p_amount_cents,p_occurred_at,'settled',p_account_id,v_loan.counterparty_name,
      p_category_id,v_loan.title,'loan',v_event_id::text,p_request_id::text,p_occurred_at,(select auth.uid()))
    returning id into v_movement_id;
  elsif v_loan.direction='lent' and p_event_type='grant' then
    v_kind:='expense';
    if exists(select 1 from public.finance_loan_events where workspace_id=p_workspace_id and loan_id=p_loan_id and event_type='grant') then
      raise exception 'Loan grant has already been recorded';
    end if;
    insert into public.finance_movements(workspace_id,movement_type,amount_cents,occurred_at,status,source_account_id,
      destination_label,category_id,description,source_module,source_entity_id,idempotency_key,settled_at,created_by)
    values(p_workspace_id,v_kind,p_amount_cents,p_occurred_at,'settled',p_account_id,v_loan.counterparty_name,
      p_category_id,v_loan.title,'loan',v_event_id::text,p_request_id::text,p_occurred_at,(select auth.uid()))
    returning id into v_movement_id;
  elsif v_loan.direction='lent' and p_event_type='collection' then
    v_kind:='income';
    insert into public.finance_movements(workspace_id,movement_type,amount_cents,occurred_at,status,destination_account_id,
      source_label,category_id,description,source_module,source_entity_id,idempotency_key,settled_at,created_by)
    values(p_workspace_id,v_kind,p_amount_cents,p_occurred_at,'settled',p_account_id,v_loan.counterparty_name,
      p_category_id,v_loan.title,'loan',v_event_id::text,p_request_id::text,p_occurred_at,(select auth.uid()))
    returning id into v_movement_id;
  else raise exception 'Loan event type does not match loan direction'; end if;

  insert into public.finance_loan_events(workspace_id,loan_id,installment_id,event_type,movement_id,
    principal_cents,interest_cents,fees_cents,occurred_at,created_by)
  values(p_workspace_id,p_loan_id,p_installment_id,p_event_type,v_movement_id,
    p_principal_cents,p_interest_cents,p_fees_cents,p_occurred_at,(select auth.uid()));
  return v_movement_id;
end;
$$;

grant select on public.finance_loan_installment_balances to authenticated;
comment on view public.finance_loan_installment_balances is 'Installment-level principal, interest, fees and outstanding balances for borrowed/lent loans.';
