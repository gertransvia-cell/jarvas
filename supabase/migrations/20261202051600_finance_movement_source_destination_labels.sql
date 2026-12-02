create or replace function public.finance_record_receipt(
  p_workspace_id uuid,p_receivable_id uuid,p_account_id uuid,p_amount_cents bigint,
  p_received_at timestamptz,p_request_id uuid,p_notes text default ''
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
  v_received bigint;
  v_event_id uuid:=gen_random_uuid();
  v_movement_id uuid;
  v_source_label text;
  v_source_contact_id uuid;
  v_contact_name text;
begin
  if not private.has_workspace_permission(p_workspace_id,'finance.write') then raise exception 'Not authorized'; end if;
  select * into v_receivable from public.finance_receivables
  where workspace_id=p_workspace_id and id=p_receivable_id for update;
  if not found or v_receivable.status='cancelled' then raise exception 'Receivable is unavailable'; end if;

  select coalesce(sum(amount_cents),0) into v_received from public.finance_receipt_events
  where workspace_id=p_workspace_id and receivable_id=p_receivable_id;
  if p_amount_cents<=0 or p_amount_cents>v_receivable.expected_cents-v_received then
    raise exception 'Receipt amount exceeds the outstanding receivable';
  end if;

  select id into v_movement_id from public.finance_movements
  where workspace_id=p_workspace_id and idempotency_key=p_request_id::text;
  if v_movement_id is not null then return v_movement_id; end if;

  v_source_label:=v_receivable.title;
  v_source_contact_id:=v_receivable.contact_id;
  if v_receivable.contract_id is not null then
    select * into v_contract from public.finance_sales_contracts
    where workspace_id=p_workspace_id and id=v_receivable.contract_id;
    v_source_label:=v_contract.buyer_name;
    v_source_contact_id:=coalesce(v_source_contact_id,v_contract.contact_id);
  elsif v_receivable.source_id is not null then
    select * into v_source from public.finance_revenue_sources
    where workspace_id=p_workspace_id and id=v_receivable.source_id;
    v_source_label:=v_source.title;
    v_source_contact_id:=coalesce(v_source_contact_id,v_source.contact_id);
  end if;
  if v_source_contact_id is not null then
    select name into v_contact_name from public.contacts
    where workspace_id=p_workspace_id and id=v_source_contact_id;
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

  insert into public.finance_receipt_events(workspace_id,receivable_id,movement_id,amount_cents,received_at,notes,created_by)
  values(p_workspace_id,p_receivable_id,v_movement_id,p_amount_cents,p_received_at,coalesce(p_notes,''),(select auth.uid()));
  return v_movement_id;
end;
$$;

create or replace function public.finance_record_payment(
  p_workspace_id uuid,p_obligation_id uuid,p_account_id uuid,p_amount_cents bigint,
  p_paid_at timestamptz,p_request_id uuid,p_notes text default ''
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_obligation public.finance_obligations%rowtype;
  v_source public.finance_expense_sources%rowtype;
  v_paid bigint;
  v_event_id uuid:=gen_random_uuid();
  v_movement_id uuid;
  v_destination_label text;
  v_destination_contact_id uuid;
  v_contact_name text;
begin
  if not private.has_workspace_permission(p_workspace_id,'finance.write') then raise exception 'Not authorized'; end if;
  select * into v_obligation from public.finance_obligations
  where workspace_id=p_workspace_id and id=p_obligation_id for update;
  if not found or v_obligation.status='cancelled' then raise exception 'Obligation is unavailable'; end if;

  select coalesce(sum(amount_cents),0) into v_paid from public.finance_payment_events
  where workspace_id=p_workspace_id and obligation_id=p_obligation_id;
  if p_amount_cents<=0 or p_amount_cents>v_obligation.expected_cents-v_paid then
    raise exception 'Payment amount exceeds the outstanding obligation';
  end if;

  select id into v_movement_id from public.finance_movements
  where workspace_id=p_workspace_id and idempotency_key=p_request_id::text;
  if v_movement_id is not null then return v_movement_id; end if;

  v_destination_label:=v_obligation.title;
  v_destination_contact_id:=v_obligation.contact_id;
  if v_obligation.source_id is not null then
    select * into v_source from public.finance_expense_sources
    where workspace_id=p_workspace_id and id=v_obligation.source_id;
    v_destination_label:=v_source.title;
    v_destination_contact_id:=coalesce(v_destination_contact_id,v_source.contact_id);
  end if;
  if v_destination_contact_id is not null then
    select name into v_contact_name from public.contacts
    where workspace_id=p_workspace_id and id=v_destination_contact_id;
    if v_contact_name is not null then v_destination_label:=v_contact_name; end if;
  end if;

  insert into public.finance_movements(
    workspace_id,movement_type,amount_cents,currency_code,occurred_at,status,source_account_id,
    destination_contact_id,destination_label,category_id,description,source_module,source_entity_id,idempotency_key,settled_at,created_by
  ) values (
    p_workspace_id,'expense',p_amount_cents,'BRL',p_paid_at,'settled',p_account_id,
    v_destination_contact_id,v_destination_label,v_obligation.category_id,v_obligation.title,
    case when v_obligation.source_id is not null then 'expense_source' else 'obligation' end,
    v_obligation.id::text,p_request_id::text,p_paid_at,(select auth.uid())
  ) returning id into v_movement_id;

  insert into public.finance_payment_events(workspace_id,obligation_id,movement_id,amount_cents,paid_at,notes,created_by)
  values(p_workspace_id,p_obligation_id,v_movement_id,p_amount_cents,p_paid_at,coalesce(p_notes,''),(select auth.uid()));
  return v_movement_id;
end;
$$;
