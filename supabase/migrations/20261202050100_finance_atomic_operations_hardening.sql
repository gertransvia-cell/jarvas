-- Correct idempotent purchase return and tighten reconciliation direction/account matching.

create or replace function public.finance_create_card_purchase(
  p_workspace_id uuid,p_card_id uuid,p_category_id uuid,p_description text,p_merchant_name text,
  p_purchase_on date,p_first_due_on date,p_total_cents bigint,p_installment_count integer,p_request_id uuid
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare v_card public.finance_cards%rowtype; v_purchase_id uuid := gen_random_uuid();
  v_movement_id uuid; v_existing_movement uuid; v_base bigint; v_remainder bigint; v_amount bigint; v_due date; i integer;
begin
  if not private.has_workspace_permission(p_workspace_id,'finance.write') then raise exception 'Not authorized'; end if;
  select * into v_card from public.finance_cards where workspace_id=p_workspace_id and id=p_card_id;
  if not found or not v_card.is_active then raise exception 'Card is unavailable'; end if;
  if p_total_cents <= 0 or p_installment_count < 1 or p_installment_count > 120
    or p_first_due_on < p_purchase_on then raise exception 'Invalid purchase plan'; end if;

  select id into v_existing_movement from public.finance_movements
  where workspace_id=p_workspace_id and idempotency_key=p_request_id::text;
  if v_existing_movement is not null then
    select id into v_purchase_id from public.finance_card_purchases
    where workspace_id=p_workspace_id and movement_id=v_existing_movement;
    if v_purchase_id is null then raise exception 'Idempotency key already used by another operation'; end if;
    return v_purchase_id;
  end if;

  insert into public.finance_movements(
    workspace_id,movement_type,amount_cents,currency_code,occurred_at,status,source_account_id,
    destination_label,category_id,description,source_module,source_entity_id,idempotency_key,settled_at,created_by
  ) values (
    p_workspace_id,'card_purchase',p_total_cents,'BRL',p_purchase_on::timestamptz,'posted',
    v_card.account_id,coalesce(nullif(trim(p_merchant_name),''),p_description),p_category_id,p_description,
    'card_purchase',v_purchase_id::text,p_request_id::text,p_purchase_on::timestamptz,(select auth.uid())
  ) returning id into v_movement_id;

  insert into public.finance_card_purchases(
    workspace_id,card_id,movement_id,description,merchant_name,purchase_on,total_cents,installment_count,origin,created_by
  ) values(
    p_workspace_id,p_card_id,v_movement_id,p_description,coalesce(p_merchant_name,''),p_purchase_on,p_total_cents,p_installment_count,'manual',(select auth.uid())
  );

  v_base := p_total_cents / p_installment_count;
  v_remainder := p_total_cents - (v_base * p_installment_count);
  for i in 1..p_installment_count loop
    v_due := ((date_trunc('month',p_first_due_on)::date + make_interval(months => i-1))::date
      + (extract(day from p_first_due_on)::integer - 1));
    v_amount := v_base + case when i=p_installment_count then v_remainder else 0 end;
    insert into public.finance_card_installments(
      workspace_id,card_id,purchase_id,installment_number,total_installments,period,due_on,amount_cents,status,origin
    ) values(
      p_workspace_id,p_card_id,v_purchase_id,i,p_installment_count,to_char(v_due,'YYYY-MM'),v_due,v_amount,'planned','manual'
    );
  end loop;
  return v_purchase_id;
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
  select * into v_movement from public.finance_movements
  where workspace_id=p_workspace_id and id=p_movement_id for update;
  if not found then raise exception 'JARVAS movement is unavailable'; end if;
  select * into v_tx from public.finance_provider_transactions
  where workspace_id=p_workspace_id and id=p_provider_transaction_id;
  if not found then raise exception 'Provider transaction is unavailable'; end if;
  select * into v_provider_account from public.finance_provider_accounts
  where workspace_id=p_workspace_id and id=v_tx.provider_account_id;
  if not found then raise exception 'Provider account mapping is unavailable'; end if;

  if v_movement.movement_type in ('income','loan_disbursement','loan_collection') then
    v_expected_account := v_movement.destination_account_id; v_expected_direction := 'credit';
  elsif v_movement.movement_type in ('expense','loan_repayment','loan_grant') then
    v_expected_account := v_movement.source_account_id; v_expected_direction := 'debit';
  elsif v_movement.movement_type = 'card_purchase' then
    v_expected_account := v_movement.source_account_id; v_expected_direction := 'debit';
  elsif v_movement.movement_type = 'card_payment' then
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
  on conflict (workspace_id,movement_id,provider_transaction_id) do update
    set allocated_cents=public.finance_reconciliations.allocated_cents+excluded.allocated_cents,
        status=excluded.status,matched_by=(select auth.uid()),matched_at=now()
  returning id into v_id;
  return v_id;
end;
$$;
