alter function public.finance_record_payment(uuid,uuid,uuid,bigint,timestamptz,uuid,text) security definer;
alter function public.finance_record_loan_event(uuid,uuid,uuid,text,uuid,bigint,bigint,bigint,bigint,timestamptz,uuid,uuid) security definer;
alter function public.finance_record_card_invoice_payment(uuid,uuid,uuid,bigint,timestamptz,uuid) security definer;
alter function public.finance_reconcile_provider_transaction(uuid,uuid,uuid,bigint) security definer;

revoke insert on public.finance_receipt_events from authenticated;
revoke insert on public.finance_payment_events from authenticated;
revoke insert on public.finance_loan_events from authenticated;
revoke insert on public.finance_card_invoice_payments from authenticated;
revoke insert,delete on public.finance_movement_allocations from authenticated;
revoke insert on public.finance_reconciliations from authenticated;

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
    if v_allocated+new.principal_cents>v_receivable.expected_cents-v_receivable.waived_principal_cents then
      raise exception 'Principal receipts exceed the outstanding receivable after negotiated discounts';
    end if;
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

create or replace function public.finance_unlink_provider_transaction(p_workspace_id uuid,p_reconciliation_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare v_reconciliation public.finance_reconciliations%rowtype;
begin
  if not private.has_workspace_permission(p_workspace_id,'finance.write') then raise exception 'Not authorized'; end if;
  select * into v_reconciliation from public.finance_reconciliations
  where workspace_id=p_workspace_id and id=p_reconciliation_id for update;
  if not found then return false; end if;
  delete from public.finance_movement_allocations
  where workspace_id=p_workspace_id and movement_id=v_reconciliation.movement_id
    and provider_transaction_id=v_reconciliation.provider_transaction_id;
  delete from public.finance_reconciliations where workspace_id=p_workspace_id and id=p_reconciliation_id;
  return true;
end;
$$;
revoke all on function public.finance_unlink_provider_transaction(uuid,uuid) from public,anon;
grant execute on function public.finance_unlink_provider_transaction(uuid,uuid) to authenticated;

drop trigger if exists finance_reconciliations_audit on public.finance_reconciliations;
create trigger finance_reconciliations_audit
after insert or update or delete on public.finance_reconciliations
for each row execute function private.audit_finance_entity();
