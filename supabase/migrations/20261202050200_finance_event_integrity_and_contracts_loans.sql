-- Finance integrity hardening: protect event allocations and add atomic sales/loan workflows.

alter table public.finance_sales_contracts add column request_id uuid;
create unique index finance_sales_contracts_request_idx
  on public.finance_sales_contracts(workspace_id,request_id) where request_id is not null;
alter table public.finance_loans add column request_id uuid;
create unique index finance_loans_request_idx
  on public.finance_loans(workspace_id,request_id) where request_id is not null;
create unique index finance_loan_events_movement_unique_idx
  on public.finance_loan_events(workspace_id,movement_id);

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

  if tg_table_name = 'finance_receipt_events' then
    select * into v_receivable from public.finance_receivables
    where workspace_id=new.workspace_id and id=new.receivable_id for update;
    if not found or v_receivable.status='cancelled' then raise exception 'Receivable is unavailable'; end if;
    if v_movement.movement_type <> 'income' or v_movement.destination_account_id is null then
      raise exception 'Receipt events must allocate an income movement deposited into an account';
    end if;
    select coalesce(sum(amount_cents),0) into v_allocated from public.finance_receipt_events
    where workspace_id=new.workspace_id and receivable_id=new.receivable_id and id<>new.id;
    if v_allocated + new.amount_cents > v_receivable.expected_cents then
      raise exception 'Receipt events exceed the receivable total';
    end if;
    select coalesce(sum(amount_cents),0) into v_allocated from public.finance_receipt_events
    where workspace_id=new.workspace_id and movement_id=new.movement_id and id<>new.id;
    if v_allocated + new.amount_cents > v_movement.amount_cents then
      raise exception 'Receipt allocations exceed the linked movement';
    end if;
  elsif tg_table_name = 'finance_payment_events' then
    select * into v_obligation from public.finance_obligations
    where workspace_id=new.workspace_id and id=new.obligation_id for update;
    if not found or v_obligation.status='cancelled' then raise exception 'Obligation is unavailable'; end if;
    if v_movement.movement_type not in ('expense','loan_repayment') or v_movement.source_account_id is null then
      raise exception 'Payment events must allocate an outgoing movement from an account';
    end if;
    select coalesce(sum(amount_cents),0) into v_allocated from public.finance_payment_events
    where workspace_id=new.workspace_id and obligation_id=new.obligation_id and id<>new.id;
    if v_allocated + new.amount_cents > v_obligation.expected_cents then
      raise exception 'Payment events exceed the obligation total';
    end if;
    select coalesce(sum(amount_cents),0) into v_allocated from public.finance_payment_events
    where workspace_id=new.workspace_id and movement_id=new.movement_id and id<>new.id;
    if v_allocated + new.amount_cents > v_movement.amount_cents then
      raise exception 'Payment allocations exceed the linked movement';
    end if;
  elsif tg_table_name = 'finance_loan_events' then
    select * into v_loan from public.finance_loans
    where workspace_id=new.workspace_id and id=new.loan_id for update;
    if not found then raise exception 'Loan is unavailable'; end if;
    if new.principal_cents + new.interest_cents + new.fees_cents <> v_movement.amount_cents then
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
    if new.installment_id is not null then
      select * into v_installment from public.finance_loan_installments
      where workspace_id=new.workspace_id and id=new.installment_id and loan_id=new.loan_id for update;
      if not found then raise exception 'Loan installment does not belong to this loan'; end if;
      select coalesce(sum(principal_cents),0) into v_allocated from public.finance_loan_events
      where workspace_id=new.workspace_id and installment_id=new.installment_id and id<>new.id;
      if v_allocated + new.principal_cents > v_installment.principal_cents then raise exception 'Principal paid exceeds installment'; end if;
      select coalesce(sum(interest_cents),0) into v_allocated from public.finance_loan_events
      where workspace_id=new.workspace_id and installment_id=new.installment_id and id<>new.id;
      if v_allocated + new.interest_cents > v_installment.interest_cents then raise exception 'Interest paid exceeds installment'; end if;
      select coalesce(sum(fees_cents),0) into v_allocated from public.finance_loan_events
      where workspace_id=new.workspace_id and installment_id=new.installment_id and id<>new.id;
      if v_allocated + new.fees_cents > v_installment.fees_cents then raise exception 'Fees paid exceed installment'; end if;
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.validate_finance_event_movement() from public,anon,authenticated;

create or replace function private.validate_card_invoice_payment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare v_invoice public.finance_card_invoices%rowtype; v_movement public.finance_movements%rowtype;
  v_card_account uuid; v_allocated bigint;
begin
  select * into v_invoice from public.finance_card_invoices
  where workspace_id=new.workspace_id and id=new.invoice_id for update;
  if not found or v_invoice.status='cancelled' then raise exception 'Card invoice is unavailable'; end if;
  select * into v_movement from public.finance_movements
  where workspace_id=new.workspace_id and id=new.movement_id for update;
  select account_id into v_card_account from public.finance_cards
  where workspace_id=new.workspace_id and id=v_invoice.card_id;
  if v_movement.movement_type <> 'card_payment'
    or v_movement.destination_account_id is distinct from v_card_account then
    raise exception 'Invoice payment must link a card_payment movement to this card';
  end if;
  select coalesce(sum(amount_cents),0) into v_allocated from public.finance_card_invoice_payments
  where workspace_id=new.workspace_id and invoice_id=new.invoice_id and id<>new.id;
  if v_allocated + new.amount_cents > v_invoice.total_cents then raise exception 'Invoice payments exceed invoice total'; end if;
  select coalesce(sum(amount_cents),0) into v_allocated from public.finance_card_invoice_payments
  where workspace_id=new.workspace_id and movement_id=new.movement_id and id<>new.id;
  if v_allocated + new.amount_cents > v_movement.amount_cents then raise exception 'Invoice payment allocations exceed movement amount'; end if;
  return new;
end;
$$;
revoke all on function private.validate_card_invoice_payment() from public,anon,authenticated;

create or replace function private.validate_finance_reconciliation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare v_movement public.finance_movements%rowtype; v_tx public.finance_provider_transactions%rowtype;
  v_provider_account public.finance_provider_accounts%rowtype; v_expected_account uuid; v_expected_direction text; v_allocated bigint;
begin
  select * into v_movement from public.finance_movements
  where workspace_id=new.workspace_id and id=new.movement_id for update;
  select * into v_tx from public.finance_provider_transactions
  where workspace_id=new.workspace_id and id=new.provider_transaction_id for update;
  select * into v_provider_account from public.finance_provider_accounts
  where workspace_id=new.workspace_id and id=v_tx.provider_account_id;
  if not found then raise exception 'Provider account mapping is unavailable'; end if;
  if v_movement.movement_type in ('income','loan_disbursement') then
    v_expected_account:=v_movement.destination_account_id; v_expected_direction:='credit';
  elsif v_movement.movement_type in ('expense','loan_repayment') then
    v_expected_account:=v_movement.source_account_id; v_expected_direction:='debit';
  elsif v_movement.movement_type in ('card_purchase','card_payment') then
    v_expected_account:=v_movement.source_account_id; v_expected_direction:='debit';
  elsif v_movement.movement_type='transfer' then
    if v_provider_account.account_id=v_movement.source_account_id then v_expected_direction:='debit';
    elsif v_provider_account.account_id=v_movement.destination_account_id then v_expected_direction:='credit';
    else raise exception 'Provider evidence belongs to another account'; end if;
    v_expected_account:=v_provider_account.account_id;
  else raise exception 'Movement type cannot be reconciled'; end if;
  if v_provider_account.account_id is distinct from v_expected_account or v_tx.direction<>v_expected_direction then
    raise exception 'Provider account or direction does not match the movement';
  end if;
  select coalesce(sum(allocated_cents),0) into v_allocated from public.finance_reconciliations
  where workspace_id=new.workspace_id and movement_id=new.movement_id and id<>new.id and status<>'reversed';
  if v_allocated+new.allocated_cents>v_movement.amount_cents then raise exception 'Movement over-reconciled'; end if;
  select coalesce(sum(allocated_cents),0) into v_allocated from public.finance_reconciliations
  where workspace_id=new.workspace_id and provider_transaction_id=new.provider_transaction_id and id<>new.id and status<>'reversed';
  if v_allocated+new.allocated_cents>v_tx.amount_cents then raise exception 'Provider transaction over-reconciled'; end if;
  if new.matched_by is distinct from (select auth.uid()) then raise exception 'Reconciliation actor mismatch'; end if;
  return new;
end;
$$;
create trigger finance_reconciliations_validate before insert or update on public.finance_reconciliations
for each row execute function private.validate_finance_reconciliation();
revoke all on function private.validate_finance_reconciliation() from public,anon,authenticated;

create or replace function private.validate_finance_movement_allocation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare v_movement public.finance_movements%rowtype; v_category_kind text; v_allocated bigint;
begin
  select * into v_movement from public.finance_movements
  where workspace_id=new.workspace_id and id=new.movement_id for update;
  if not found then raise exception 'Movement not found'; end if;
  select category_kind into v_category_kind from public.finance_categories
  where workspace_id=new.workspace_id and id=new.category_id;
  if (v_movement.movement_type in ('income','loan_disbursement') and v_category_kind<>'income')
    or (v_movement.movement_type in ('expense','card_purchase','loan_repayment') and v_category_kind<>'expense')
    or v_movement.movement_type in ('transfer','card_payment') then
    raise exception 'Allocation category does not match movement kind';
  end if;
  select coalesce(sum(amount_cents),0) into v_allocated from public.finance_movement_allocations
  where workspace_id=new.workspace_id and movement_id=new.movement_id and id<>new.id;
  if v_allocated+new.amount_cents>v_movement.amount_cents then raise exception 'Movement allocations exceed movement amount'; end if;
  return new;
end;
$$;
create trigger finance_movement_allocations_validate before insert or update on public.finance_movement_allocations
for each row execute function private.validate_finance_movement_allocation();
revoke all on function private.validate_finance_movement_allocation() from public,anon,authenticated;

create or replace function public.finance_create_sales_contract(
  p_workspace_id uuid,p_contract jsonb,p_installments jsonb,p_request_id uuid
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare v_id uuid; v_existing uuid; v_total bigint; v_down bigint; v_installment_count integer;
  v_category_id uuid; v_contact_id uuid; v_title text; v_buyer text; v_due date; item jsonb; v_sum bigint; v_number integer;
begin
  if not private.has_workspace_permission(p_workspace_id,'finance.write') then raise exception 'Not authorized'; end if;
  select id into v_existing from public.finance_sales_contracts where workspace_id=p_workspace_id and request_id=p_request_id;
  if v_existing is not null then return v_existing; end if;
  v_total:=(p_contract->>'total_cents')::bigint;
  v_down:=coalesce((p_contract->>'down_payment_cents')::bigint,0);
  v_installment_count:=coalesce((p_contract->>'installment_count')::integer,0);
  v_category_id:=(p_contract->>'category_id')::uuid;
  v_contact_id:=nullif(p_contract->>'contact_id','')::uuid;
  v_title:=p_contract->>'title'; v_buyer:=p_contract->>'buyer_name';
  if v_total<=0 or v_down<0 or v_down>v_total or jsonb_typeof(p_installments)<>'array'
    or jsonb_array_length(p_installments)<>v_installment_count then raise exception 'Invalid contract schedule'; end if;
  select category_kind into v_title from public.finance_categories where workspace_id=p_workspace_id and id=v_category_id;
  if v_title is distinct from 'income' then raise exception 'Sales contract requires an income category'; end if;
  select coalesce(sum((value->>'amount_cents')::bigint),0) into v_sum from jsonb_array_elements(p_installments);
  if v_sum+v_down<>v_total then raise exception 'Down payment and installments must equal contract total'; end if;

  insert into public.finance_sales_contracts(
    workspace_id,contact_id,buyer_name,buyer_document,title,total_cents,down_payment_cents,installment_count,
    interest_percent,fine_percent,correction_index,signed_on,status,terms,notes,created_by,request_id
  ) values (
    p_workspace_id,v_contact_id,v_buyer,coalesce(p_contract->>'buyer_document',''),v_title,v_total,v_down,v_installment_count,
    coalesce((p_contract->>'interest_percent')::numeric,0),coalesce((p_contract->>'fine_percent')::numeric,0),
    coalesce(p_contract->>'correction_index','none'),nullif(p_contract->>'signed_on','')::date,
    coalesce(p_contract->>'status','active'),coalesce(p_contract->'terms','{}'::jsonb),coalesce(p_contract->>'notes',''),
    (select auth.uid()),p_request_id
  ) returning id into v_id;

  if v_down>0 then
    v_due:=coalesce(nullif(p_contract->>'signed_on','')::date,(p_installments->0->>'due_on')::date);
    insert into public.finance_receivables(workspace_id,contract_id,installment_number,category_id,contact_id,title,due_on,expected_cents,created_by)
    values(p_workspace_id,v_id,0,v_category_id,v_contact_id,v_title||' · Entrada',v_due,v_down,(select auth.uid()));
  end if;
  v_number:=0;
  for item in select value from jsonb_array_elements(p_installments) loop
    v_number:=v_number+1;
    insert into public.finance_receivables(workspace_id,contract_id,installment_number,category_id,contact_id,title,due_on,expected_cents,created_by)
    values(p_workspace_id,v_id,v_number,v_category_id,v_contact_id,
      v_title||' · Parcela '||v_number,(item->>'due_on')::date,(item->>'amount_cents')::bigint,(select auth.uid()));
  end loop;
  return v_id;
end;
$$;

create or replace function public.finance_create_loan(
  p_workspace_id uuid,p_loan jsonb,p_installments jsonb,p_request_id uuid
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare v_id uuid; v_existing uuid; v_principal bigint; v_count integer; v_sum bigint; item jsonb; v_number integer;
begin
  if not private.has_workspace_permission(p_workspace_id,'finance.write') then raise exception 'Not authorized'; end if;
  select id into v_existing from public.finance_loans where workspace_id=p_workspace_id and request_id=p_request_id;
  if v_existing is not null then return v_existing; end if;
  v_principal:=(p_loan->>'principal_cents')::bigint;
  v_count:=(p_loan->>'installment_count')::integer;
  if v_principal<=0 or v_count<1 or jsonb_typeof(p_installments)<>'array'
    or jsonb_array_length(p_installments)<>v_count then raise exception 'Invalid loan schedule'; end if;
  select coalesce(sum((value->>'principal_cents')::bigint),0) into v_sum from jsonb_array_elements(p_installments);
  if v_sum<>v_principal then raise exception 'Loan installment principal must equal loan principal'; end if;
  insert into public.finance_loans(
    workspace_id,direction,contact_id,counterparty_name,title,principal_cents,contract_date,first_due_on,
    installment_count,interest_percent,correction_index,status,terms,notes,created_by,request_id
  ) values (
    p_workspace_id,p_loan->>'direction',nullif(p_loan->>'contact_id','')::uuid,p_loan->>'counterparty_name',
    p_loan->>'title',v_principal,nullif(p_loan->>'contract_date','')::date,
    nullif(p_loan->>'first_due_on','')::date,v_count,coalesce((p_loan->>'interest_percent')::numeric,0),
    coalesce(p_loan->>'correction_index','none'),coalesce(p_loan->>'status','active'),
    coalesce(p_loan->'terms','{}'::jsonb),coalesce(p_loan->>'notes',''),(select auth.uid()),p_request_id
  ) returning id into v_id;
  v_number:=0;
  for item in select value from jsonb_array_elements(p_installments) loop
    v_number:=v_number+1;
    insert into public.finance_loan_installments(
      workspace_id,loan_id,number,due_on,principal_cents,interest_cents,fees_cents
    ) values(
      p_workspace_id,v_id,v_number,(item->>'due_on')::date,
      (item->>'principal_cents')::bigint,coalesce((item->>'interest_cents')::bigint,0),
      coalesce((item->>'fees_cents')::bigint,0)
    );
  end loop;
  return v_id;
end;
$$;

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
  select id into v_movement_id from public.finance_movements where workspace_id=p_workspace_id and idempotency_key=p_request_id::text;
  if v_movement_id is not null then return v_movement_id; end if;

  if v_loan.direction='borrowed' and p_event_type='disbursement' then
    v_kind:='loan_disbursement';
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

revoke all on function public.finance_create_sales_contract(uuid,jsonb,jsonb,uuid) from public,anon;
revoke all on function public.finance_create_loan(uuid,jsonb,jsonb,uuid) from public,anon;
revoke all on function public.finance_record_loan_event(uuid,uuid,uuid,text,uuid,bigint,bigint,bigint,bigint,timestamptz,uuid,uuid) from public,anon;
grant execute on function public.finance_create_sales_contract(uuid,jsonb,jsonb,uuid) to authenticated;
grant execute on function public.finance_create_loan(uuid,jsonb,jsonb,uuid) to authenticated;
grant execute on function public.finance_record_loan_event(uuid,uuid,uuid,text,uuid,bigint,bigint,bigint,bigint,timestamptz,uuid,uuid) to authenticated;

comment on function public.finance_create_sales_contract(uuid,jsonb,jsonb,uuid) is 'Creates a sales contract and its complete, cent-accurate receivable schedule atomically.';
comment on function public.finance_create_loan(uuid,jsonb,jsonb,uuid) is 'Creates a loan and principal/interest/fee installment schedule atomically.';
comment on function public.finance_record_loan_event(uuid,uuid,uuid,text,uuid,bigint,bigint,bigint,bigint,timestamptz,uuid,uuid) is 'Records borrowed/lent loan disbursements, grants, collections or repayments with their cash movements atomically.';
