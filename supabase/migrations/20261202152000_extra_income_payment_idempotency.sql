begin;

alter table public.extra_income_earning_payments
  add column idempotency_key uuid;
update public.extra_income_earning_payments
set idempotency_key = gen_random_uuid()
where idempotency_key is null;
alter table public.extra_income_earning_payments
  alter column idempotency_key set default gen_random_uuid(),
  alter column idempotency_key set not null;
create unique index extra_income_payments_idempotency_uidx
  on public.extra_income_earning_payments(workspace_id,idempotency_key);

create or replace function private.validate_extra_income_payment()
returns trigger
language plpgsql
set search_path = ''
as $function$
declare
  v_amount bigint;
  v_paid bigint;
  v_earning_type text;
begin
  select e.amount_cents, e.earning_type into v_amount, v_earning_type
  from public.extra_income_earnings e
  where e.workspace_id = new.workspace_id and e.id = new.earning_id
  for update;

  if not found then
    raise exception 'Earning does not exist in this workspace';
  end if;
  if v_earning_type = 'platform_discount' then
    raise exception 'Platform discounts cannot receive payment events';
  end if;

  if exists (
    select 1 from public.extra_income_earning_payments p
    where p.workspace_id = new.workspace_id and p.idempotency_key = new.idempotency_key
  ) then
    return new;
  end if;

  select coalesce(sum(p.amount_cents), 0) into v_paid
  from public.extra_income_earning_payments p
  where p.workspace_id = new.workspace_id and p.earning_id = new.earning_id;

  if v_paid + new.amount_cents > v_amount then
    raise exception 'Recorded payments exceed the earning amount';
  end if;

  return new;
end;
$function$;

drop policy if exists extra_income_earning_payments_insert on public.extra_income_earning_payments;
revoke insert, update, delete on public.extra_income_earning_payments from authenticated;
grant select on public.extra_income_earning_payments to authenticated;

create or replace function public.record_extra_income_payment(
  p_workspace_id uuid,
  p_earning_id uuid,
  p_amount_cents bigint,
  p_paid_at timestamptz,
  p_payment_reference text,
  p_idempotency_key uuid
)
returns table(
  id uuid,
  workspace_id uuid,
  earning_id uuid,
  amount_cents bigint,
  paid_at timestamptz,
  payment_reference text,
  idempotency_key uuid,
  created_by uuid,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user uuid := auth.uid();
  v_payment public.extra_income_earning_payments%rowtype;
begin
  if v_user is null or not private.has_workspace_permission(p_workspace_id,'extra_income.write') then
    raise exception 'Not authorized';
  end if;
  if p_amount_cents is null or p_amount_cents <= 0 or p_idempotency_key is null or p_paid_at is null then
    raise exception 'Invalid payment data';
  end if;

  select * into v_payment
  from public.extra_income_earning_payments p
  where p.workspace_id=p_workspace_id and p.idempotency_key=p_idempotency_key;

  if found then
    if v_payment.earning_id is distinct from p_earning_id
       or v_payment.amount_cents is distinct from p_amount_cents
       or v_payment.paid_at is distinct from p_paid_at
       or v_payment.payment_reference is distinct from coalesce(p_payment_reference,'') then
      raise exception 'Idempotency key reused with different payment data';
    end if;
    return query select v_payment.id,v_payment.workspace_id,v_payment.earning_id,v_payment.amount_cents,
      v_payment.paid_at,v_payment.payment_reference,v_payment.idempotency_key,v_payment.created_by,v_payment.created_at;
    return;
  end if;

  insert into public.extra_income_earning_payments(
    workspace_id,earning_id,amount_cents,paid_at,payment_reference,idempotency_key,created_by
  ) values (
    p_workspace_id,p_earning_id,p_amount_cents,p_paid_at,coalesce(p_payment_reference,''),p_idempotency_key,v_user
  )
  on conflict (workspace_id,idempotency_key) do nothing
  returning * into v_payment;

  if not found then
    select * into v_payment
    from public.extra_income_earning_payments p
    where p.workspace_id=p_workspace_id and p.idempotency_key=p_idempotency_key;
    if not found then raise exception 'Payment idempotency conflict could not be resolved'; end if;
    if v_payment.earning_id is distinct from p_earning_id
       or v_payment.amount_cents is distinct from p_amount_cents
       or v_payment.paid_at is distinct from p_paid_at
       or v_payment.payment_reference is distinct from coalesce(p_payment_reference,'') then
      raise exception 'Idempotency key reused with different payment data';
    end if;
  end if;

  return query select v_payment.id,v_payment.workspace_id,v_payment.earning_id,v_payment.amount_cents,
    v_payment.paid_at,v_payment.payment_reference,v_payment.idempotency_key,v_payment.created_by,v_payment.created_at;
end;
$function$;

revoke all on function public.record_extra_income_payment(uuid,uuid,bigint,timestamptz,text,uuid) from public,anon;
grant execute on function public.record_extra_income_payment(uuid,uuid,bigint,timestamptz,text,uuid) to authenticated;

commit;
