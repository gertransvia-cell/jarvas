create or replace function private.guard_finance_card_invoice_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare v_paid bigint;
begin
  if new.status='paid' and old.status<>'paid' then
    select coalesce(sum(amount_cents),0) into v_paid
    from public.finance_card_invoice_payments
    where workspace_id=new.workspace_id and invoice_id=new.id;
    if v_paid < new.total_cents then
      raise exception 'A card invoice can only be marked paid after its full amount is recorded as paid';
    end if;
  end if;
  return new;
end;
$$;
create trigger finance_card_invoice_paid_guard
before update of status on public.finance_card_invoices
for each row execute function private.guard_finance_card_invoice_status();
revoke all on function private.guard_finance_card_invoice_status() from public,anon,authenticated;

create or replace function public.finance_create_movement(p_workspace_id uuid,p_movement jsonb)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare v_id uuid; v_user_id uuid := (select auth.uid()); v_key text;
begin
  if v_user_id is null or not private.has_workspace_permission(p_workspace_id,'finance.write') then
    raise exception 'Not authorized to create finance movements';
  end if;
  v_key := nullif(p_movement->>'idempotency_key','');
  if v_key is not null then
    select id into v_id from public.finance_movements
    where workspace_id=p_workspace_id and idempotency_key=v_key;
    if v_id is not null then return v_id; end if;
  end if;
  insert into public.finance_movements(
    workspace_id,movement_type,amount_cents,currency_code,occurred_at,due_on,status,
    source_account_id,destination_account_id,source_contact_id,destination_contact_id,
    source_label,destination_label,category_id,description,notes,source_module,source_entity_id,idempotency_key,
    settled_at,created_by
  ) values (
    p_workspace_id,
    p_movement->>'movement_type',
    (p_movement->>'amount_cents')::bigint,
    coalesce(p_movement->>'currency_code','BRL'),
    (p_movement->>'occurred_at')::timestamptz,
    nullif(p_movement->>'due_on','')::date,
    coalesce(p_movement->>'status','posted'),
    nullif(p_movement->>'source_account_id','')::uuid,
    nullif(p_movement->>'destination_account_id','')::uuid,
    nullif(p_movement->>'source_contact_id','')::uuid,
    nullif(p_movement->>'destination_contact_id','')::uuid,
    coalesce(p_movement->>'source_label',''),
    coalesce(p_movement->>'destination_label',''),
    nullif(p_movement->>'category_id','')::uuid,
    coalesce(p_movement->>'description',''),
    coalesce(p_movement->>'notes',''),
    coalesce(p_movement->>'source_module','manual'),
    nullif(p_movement->>'source_entity_id',''),
    v_key,
    case when coalesce(p_movement->>'status','posted') in ('settled','reconciled')
      then coalesce(nullif(p_movement->>'settled_at','')::timestamptz,(p_movement->>'occurred_at')::timestamptz)
      else null end,
    v_user_id
  ) returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.finance_reconcile_provider_transaction(
  p_workspace_id uuid,p_movement_id uuid,p_provider_transaction_id uuid,p_allocated_cents bigint
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare v_movement public.finance_movements%rowtype; v_tx public.finance_provider_transactions%rowtype;
  v_provider_account public.finance_provider_accounts%rowtype; v_existing_movement bigint; v_existing_tx bigint; v_id uuid;
  v_expected_account uuid; v_expected_direction text;
begin
  if not private.has_workspace_permission(p_workspace_id,'finance.write') then raise exception 'Not authorized'; end if;
  select id into v_id from public.finance_reconciliations
  where workspace_id=p_workspace_id and movement_id=p_movement_id and provider_transaction_id=p_provider_transaction_id;
  if v_id is not null then return v_id; end if;
  select * into v_movement from public.finance_movements
  where workspace_id=p_workspace_id and id=p_movement_id for update;
  if not found then raise exception 'JARVAS movement is unavailable'; end if;
  select * into v_tx from public.finance_provider_transactions
  where workspace_id=p_workspace_id and id=p_provider_transaction_id;
  if not found then raise exception 'Provider transaction is unavailable'; end if;
  select * into v_provider_account from public.finance_provider_accounts
  where workspace_id=p_workspace_id and id=v_tx.provider_account_id;
  if not found then raise exception 'Provider account mapping is unavailable'; end if;

  if v_movement.movement_type in ('income','loan_disbursement') then
    v_expected_account := v_movement.destination_account_id; v_expected_direction := 'credit';
  elsif v_movement.movement_type in ('expense','loan_repayment') then
    v_expected_account := v_movement.source_account_id; v_expected_direction := 'debit';
  elsif v_movement.movement_type in ('card_purchase','card_payment') then
    v_expected_account := v_movement.source_account_id; v_expected_direction := 'debit';
  elsif v_movement.movement_type = 'transfer' then
    if v_provider_account.account_id = v_movement.source_account_id then v_expected_direction := 'debit';
    elsif v_provider_account.account_id = v_movement.destination_account_id then v_expected_direction := 'credit';
    else raise exception 'Provider evidence belongs to a different account'; end if;
    v_expected_account := v_provider_account.account_id;
  else
    raise exception 'Movement type cannot be reconciled';
  end if;
  if v_provider_account.account_id is distinct from v_expected_account or v_tx.direction <> v_expected_direction then
    raise exception 'Provider evidence account or direction does not match the JARVAS movement';
  end if;
  if p_allocated_cents <= 0 then raise exception 'Invalid reconciliation amount'; end if;
  select coalesce(sum(allocated_cents),0) into v_existing_movement from public.finance_reconciliations
  where workspace_id=p_workspace_id and movement_id=p_movement_id and status <> 'reversed';
  select coalesce(sum(allocated_cents),0) into v_existing_tx from public.finance_reconciliations
  where workspace_id=p_workspace_id and provider_transaction_id=p_provider_transaction_id and status <> 'reversed';
  if p_allocated_cents > v_movement.amount_cents-v_existing_movement
    or p_allocated_cents > v_tx.amount_cents-v_existing_tx then
    raise exception 'Reconciliation allocation exceeds the unmatched amount';
  end if;
  insert into public.finance_reconciliations(workspace_id,movement_id,provider_transaction_id,allocated_cents,status,matched_by)
  values(p_workspace_id,p_movement_id,p_provider_transaction_id,p_allocated_cents,
    case when p_allocated_cents = v_movement.amount_cents-v_existing_movement
      and p_allocated_cents = v_tx.amount_cents-v_existing_tx then 'matched' else 'partial' end,
    (select auth.uid()))
  on conflict (workspace_id,movement_id,provider_transaction_id) do nothing
  returning id into v_id;
  if v_id is null then
    select id into v_id from public.finance_reconciliations
    where workspace_id=p_workspace_id and movement_id=p_movement_id and provider_transaction_id=p_provider_transaction_id;
  end if;
  return v_id;
end;
$$;
