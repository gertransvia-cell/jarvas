-- Atomic user-facing finance operations. SECURITY INVOKER keeps RLS active.

alter table public.finance_card_purchases
  add column movement_id uuid,
  add constraint finance_card_purchases_movement_fk
    foreign key (workspace_id,movement_id) references public.finance_movements(workspace_id,id) on delete restrict;
create unique index finance_card_purchases_movement_idx
  on public.finance_card_purchases(workspace_id,movement_id) where movement_id is not null;

create or replace function public.finance_create_account(
  p_workspace_id uuid,
  p_account_kind text,
  p_name text,
  p_institution text default '',
  p_opening_balance_cents bigint default 0,
  p_opening_balance_date date default null,
  p_card jsonb default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare v_account_id uuid; v_user_id uuid := (select auth.uid());
begin
  if v_user_id is null or not private.has_workspace_permission(p_workspace_id,'finance.write') then
    raise exception 'Not authorized to create finance accounts';
  end if;
  if p_account_kind not in ('cash','wallet','checking','savings','investment','credit_card','other') then
    raise exception 'Invalid account kind';
  end if;
  if p_account_kind = 'credit_card' and p_card is null then
    raise exception 'Card profile is required for a credit card account';
  end if;
  if p_account_kind <> 'credit_card' and p_card is not null then
    raise exception 'Card profile is only valid for a credit card account';
  end if;

  insert into public.finance_accounts(workspace_id,account_kind,origin,name,institution,opening_balance_cents,opening_balance_date,created_by)
  values(p_workspace_id,p_account_kind,'manual',p_name,p_institution,p_opening_balance_cents,p_opening_balance_date,v_user_id)
  returning id into v_account_id;

  if p_account_kind = 'credit_card' then
    insert into public.finance_cards(
      workspace_id,account_id,card_kind,brand,holder_name,last_four,credit_limit_cents,closing_day,due_day,payment_account_id,created_by
    ) values(
      p_workspace_id,v_account_id,
      coalesce(p_card->>'card_kind','credit'),
      coalesce(p_card->>'brand','OTHER'),
      coalesce(p_card->>'holder_name',''),
      coalesce(p_card->>'last_four',''),
      coalesce((p_card->>'credit_limit_cents')::bigint,0),
      nullif(p_card->>'closing_day','')::smallint,
      nullif(p_card->>'due_day','')::smallint,
      nullif(p_card->>'payment_account_id','')::uuid,
      v_user_id
    );
  end if;
  return v_account_id;
end;
$$;

create or replace function public.finance_create_movement(p_workspace_id uuid,p_movement jsonb)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare v_id uuid; v_user_id uuid := (select auth.uid());
begin
  if v_user_id is null or not private.has_workspace_permission(p_workspace_id,'finance.write') then
    raise exception 'Not authorized to create finance movements';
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
    nullif(p_movement->>'idempotency_key',''),
    case when coalesce(p_movement->>'status','posted') in ('settled','reconciled')
      then coalesce(nullif(p_movement->>'settled_at','')::timestamptz,(p_movement->>'occurred_at')::timestamptz)
      else null end,
    v_user_id
  ) returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.finance_record_receipt(
  p_workspace_id uuid,p_receivable_id uuid,p_account_id uuid,p_amount_cents bigint,
  p_received_at timestamptz,p_request_id uuid,p_notes text default ''
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare v_receivable public.finance_receivables%rowtype; v_received bigint; v_event_id uuid := gen_random_uuid();
  v_movement_id uuid; v_source_label text;
begin
  if not private.has_workspace_permission(p_workspace_id,'finance.write') then raise exception 'Not authorized'; end if;
  select * into v_receivable from public.finance_receivables
  where workspace_id=p_workspace_id and id=p_receivable_id for update;
  if not found or v_receivable.status='cancelled' then raise exception 'Receivable is unavailable'; end if;

  select coalesce(sum(amount_cents),0) into v_received from public.finance_receipt_events
  where workspace_id=p_workspace_id and receivable_id=p_receivable_id;
  if p_amount_cents <= 0 or p_amount_cents > v_receivable.expected_cents-v_received then
    raise exception 'Receipt amount exceeds the outstanding receivable';
  end if;

  select id into v_movement_id from public.finance_movements
  where workspace_id=p_workspace_id and idempotency_key=p_request_id::text;
  if v_movement_id is not null then return v_movement_id; end if;

  v_source_label := 'Recebimento: ' || v_receivable.title;
  insert into public.finance_movements(
    workspace_id,movement_type,amount_cents,currency_code,occurred_at,status,destination_account_id,
    source_contact_id,source_label,category_id,description,source_module,source_entity_id,idempotency_key,settled_at,created_by
  ) values (
    p_workspace_id,'income',p_amount_cents,'BRL',p_received_at,'settled',p_account_id,
    v_receivable.contact_id,v_source_label,v_receivable.category_id,v_receivable.title,
    'receivable',v_event_id::text,p_request_id::text,p_received_at,(select auth.uid())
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
declare v_obligation public.finance_obligations%rowtype; v_paid bigint; v_event_id uuid := gen_random_uuid();
  v_movement_id uuid; v_destination_label text;
begin
  if not private.has_workspace_permission(p_workspace_id,'finance.write') then raise exception 'Not authorized'; end if;
  select * into v_obligation from public.finance_obligations
  where workspace_id=p_workspace_id and id=p_obligation_id for update;
  if not found or v_obligation.status='cancelled' then raise exception 'Obligation is unavailable'; end if;

  select coalesce(sum(amount_cents),0) into v_paid from public.finance_payment_events
  where workspace_id=p_workspace_id and obligation_id=p_obligation_id;
  if p_amount_cents <= 0 or p_amount_cents > v_obligation.expected_cents-v_paid then
    raise exception 'Payment amount exceeds the outstanding obligation';
  end if;

  select id into v_movement_id from public.finance_movements
  where workspace_id=p_workspace_id and idempotency_key=p_request_id::text;
  if v_movement_id is not null then return v_movement_id; end if;

  v_destination_label := 'Pagamento: ' || v_obligation.title;
  insert into public.finance_movements(
    workspace_id,movement_type,amount_cents,currency_code,occurred_at,status,source_account_id,
    destination_contact_id,destination_label,category_id,description,source_module,source_entity_id,idempotency_key,settled_at,created_by
  ) values (
    p_workspace_id,'expense',p_amount_cents,'BRL',p_paid_at,'settled',p_account_id,
    v_obligation.contact_id,v_destination_label,v_obligation.category_id,v_obligation.title,
    'obligation',v_event_id::text,p_request_id::text,p_paid_at,(select auth.uid())
  ) returning id into v_movement_id;

  insert into public.finance_payment_events(workspace_id,obligation_id,movement_id,amount_cents,paid_at,notes,created_by)
  values(p_workspace_id,p_obligation_id,v_movement_id,p_amount_cents,p_paid_at,coalesce(p_notes,''),(select auth.uid()));
  return v_movement_id;
end;
$$;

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
  v_movement_id uuid; v_base bigint; v_remainder bigint; v_amount bigint; v_due date; i integer;
begin
  if not private.has_workspace_permission(p_workspace_id,'finance.write') then raise exception 'Not authorized'; end if;
  select * into v_card from public.finance_cards where workspace_id=p_workspace_id and id=p_card_id;
  if not found or not v_card.is_active then raise exception 'Card is unavailable'; end if;
  if p_total_cents <= 0 or p_installment_count < 1 or p_installment_count > 120 then raise exception 'Invalid purchase plan'; end if;
  if exists(select 1 from public.finance_movements where workspace_id=p_workspace_id and idempotency_key=p_request_id::text) then
    select movement_id into v_movement_id from public.finance_card_purchases
    where workspace_id=p_workspace_id and movement_id=(select id from public.finance_movements where workspace_id=p_workspace_id and idempotency_key=p_request_id::text);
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
    v_due := (date_trunc('month',p_first_due_on)::date + make_interval(months => i-1))::date
      + (extract(day from p_first_due_on)::integer - 1);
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

create or replace function public.finance_record_card_invoice_payment(
  p_workspace_id uuid,p_invoice_id uuid,p_source_account_id uuid,p_amount_cents bigint,
  p_paid_at timestamptz,p_request_id uuid
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare v_invoice public.finance_card_invoices%rowtype; v_card_account uuid; v_paid bigint;
  v_movement_id uuid; v_payment_id uuid := gen_random_uuid();
begin
  if not private.has_workspace_permission(p_workspace_id,'finance.write') then raise exception 'Not authorized'; end if;
  select * into v_invoice from public.finance_card_invoices
  where workspace_id=p_workspace_id and id=p_invoice_id for update;
  if not found or v_invoice.status='cancelled' then raise exception 'Invoice is unavailable'; end if;
  select account_id into v_card_account from public.finance_cards where workspace_id=p_workspace_id and id=v_invoice.card_id;
  select coalesce(sum(amount_cents),0) into v_paid from public.finance_card_invoice_payments
  where workspace_id=p_workspace_id and invoice_id=p_invoice_id;
  if p_amount_cents <= 0 or p_amount_cents > v_invoice.total_cents-v_paid then
    raise exception 'Payment amount exceeds the outstanding invoice';
  end if;
  select id into v_movement_id from public.finance_movements
  where workspace_id=p_workspace_id and idempotency_key=p_request_id::text;
  if v_movement_id is not null then return v_movement_id; end if;

  insert into public.finance_movements(
    workspace_id,movement_type,amount_cents,currency_code,occurred_at,status,source_account_id,destination_account_id,
    source_label,destination_label,description,source_module,source_entity_id,idempotency_key,settled_at,created_by
  ) values (
    p_workspace_id,'card_payment',p_amount_cents,'BRL',p_paid_at,'settled',p_source_account_id,v_card_account,
    'Pagamento de fatura', 'Fatura '||v_invoice.period, 'Pagamento da fatura '||v_invoice.period,
    'card_invoice',v_invoice.id::text,p_request_id::text,p_paid_at,(select auth.uid())
  ) returning id into v_movement_id;

  insert into public.finance_card_invoice_payments(workspace_id,invoice_id,movement_id,amount_cents,paid_at,created_by)
  values(p_workspace_id,p_invoice_id,v_movement_id,p_amount_cents,p_paid_at,(select auth.uid()));
  if v_paid + p_amount_cents = v_invoice.total_cents then
    update public.finance_card_invoices set status='paid' where workspace_id=p_workspace_id and id=p_invoice_id;
  end if;
  return v_movement_id;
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
begin
  if not private.has_workspace_permission(p_workspace_id,'finance.write') then raise exception 'Not authorized'; end if;
  select * into v_movement from public.finance_movements where workspace_id=p_workspace_id and id=p_movement_id for update;
  select * into v_tx from public.finance_provider_transactions where workspace_id=p_workspace_id and id=p_provider_transaction_id;
  if not found then raise exception 'Provider transaction is unavailable'; end if;
  select * into v_provider_account from public.finance_provider_accounts
  where workspace_id=p_workspace_id and id=v_tx.provider_account_id;
  if v_provider_account.account_id not in (v_movement.source_account_id,v_movement.destination_account_id) then
    raise exception 'Provider evidence belongs to a different account';
  end if;
  if p_allocated_cents <= 0 then raise exception 'Invalid reconciliation amount'; end if;
  if (v_movement.movement_type in ('income','loan_disbursement') and v_tx.direction <> 'credit')
    or (v_movement.movement_type in ('expense','loan_repayment','card_purchase','card_payment') and v_tx.direction <> 'debit') then
    raise exception 'Provider transaction direction does not match the JARVAS movement';
  end if;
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

revoke all on function public.finance_create_account(uuid,text,text,text,bigint,date,jsonb) from public,anon;
revoke all on function public.finance_create_movement(uuid,jsonb) from public,anon;
revoke all on function public.finance_record_receipt(uuid,uuid,uuid,bigint,timestamptz,uuid,text) from public,anon;
revoke all on function public.finance_record_payment(uuid,uuid,uuid,bigint,timestamptz,uuid,text) from public,anon;
revoke all on function public.finance_create_card_purchase(uuid,uuid,uuid,text,text,date,date,bigint,integer,uuid) from public,anon;
revoke all on function public.finance_record_card_invoice_payment(uuid,uuid,uuid,bigint,timestamptz,uuid) from public,anon;
revoke all on function public.finance_reconcile_provider_transaction(uuid,uuid,uuid,bigint) from public,anon;
grant execute on function public.finance_create_account(uuid,text,text,text,bigint,date,jsonb) to authenticated;
grant execute on function public.finance_create_movement(uuid,jsonb) to authenticated;
grant execute on function public.finance_record_receipt(uuid,uuid,uuid,bigint,timestamptz,uuid,text) to authenticated;
grant execute on function public.finance_record_payment(uuid,uuid,uuid,bigint,timestamptz,uuid,text) to authenticated;
grant execute on function public.finance_create_card_purchase(uuid,uuid,uuid,text,text,date,date,bigint,integer,uuid) to authenticated;
grant execute on function public.finance_record_card_invoice_payment(uuid,uuid,uuid,bigint,timestamptz,uuid) to authenticated;
grant execute on function public.finance_reconcile_provider_transaction(uuid,uuid,uuid,bigint) to authenticated;

comment on function public.finance_record_receipt(uuid,uuid,uuid,bigint,timestamptz,uuid,text) is 'Atomically records a partial or full receivable receipt and its cash movement.';
comment on function public.finance_record_payment(uuid,uuid,uuid,bigint,timestamptz,uuid,text) is 'Atomically records a partial or full obligation payment and its cash movement.';
comment on function public.finance_create_card_purchase(uuid,uuid,uuid,text,text,date,date,bigint,integer,uuid) is 'Creates a manual card purchase, a canonical card-debt movement and an exact-cent installment schedule.';
comment on function public.finance_reconcile_provider_transaction(uuid,uuid,uuid,bigint) is 'Matches canonical movement and provider evidence by technical IDs, account mapping, direction and allocated cents.';
