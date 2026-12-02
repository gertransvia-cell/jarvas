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
      source_contact_id,source_label,description,source_module,source_entity_id,idempotency_key,settled_at,created_by)
    values(p_workspace_id,v_kind,p_amount_cents,p_occurred_at,'settled',p_account_id,v_loan.contact_id,v_loan.counterparty_name,
      v_loan.title,'loan',v_event_id::text,p_request_id::text,p_occurred_at,(select auth.uid()))
    returning id into v_movement_id;
  elsif v_loan.direction='borrowed' and p_event_type='repayment' then
    v_kind:='loan_repayment';
    insert into public.finance_movements(workspace_id,movement_type,amount_cents,occurred_at,status,source_account_id,
      destination_contact_id,destination_label,category_id,description,source_module,source_entity_id,idempotency_key,settled_at,created_by)
    values(p_workspace_id,v_kind,p_amount_cents,p_occurred_at,'settled',p_account_id,v_loan.contact_id,v_loan.counterparty_name,
      p_category_id,v_loan.title,'loan',v_event_id::text,p_request_id::text,p_occurred_at,(select auth.uid()))
    returning id into v_movement_id;
  elsif v_loan.direction='lent' and p_event_type='grant' then
    v_kind:='expense';
    if exists(select 1 from public.finance_loan_events where workspace_id=p_workspace_id and loan_id=p_loan_id and event_type='grant') then
      raise exception 'Loan grant has already been recorded';
    end if;
    insert into public.finance_movements(workspace_id,movement_type,amount_cents,occurred_at,status,source_account_id,
      destination_contact_id,destination_label,category_id,description,source_module,source_entity_id,idempotency_key,settled_at,created_by)
    values(p_workspace_id,v_kind,p_amount_cents,p_occurred_at,'settled',p_account_id,v_loan.contact_id,v_loan.counterparty_name,
      p_category_id,v_loan.title,'loan',v_event_id::text,p_request_id::text,p_occurred_at,(select auth.uid()))
    returning id into v_movement_id;
  elsif v_loan.direction='lent' and p_event_type='collection' then
    v_kind:='income';
    insert into public.finance_movements(workspace_id,movement_type,amount_cents,occurred_at,status,destination_account_id,
      source_contact_id,source_label,category_id,description,source_module,source_entity_id,idempotency_key,settled_at,created_by)
    values(p_workspace_id,v_kind,p_amount_cents,p_occurred_at,'settled',p_account_id,v_loan.contact_id,v_loan.counterparty_name,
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
