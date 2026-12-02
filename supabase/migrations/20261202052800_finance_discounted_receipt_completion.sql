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
  elsif v_receivable.waived_principal_cents>0 then
    update public.finance_receivables set adjustment=jsonb_build_object(
      'original',0,'waivedPrincipalCents',v_receivable.waived_principal_cents,
      'agreed',v_cash_received_prior+p_amount_cents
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
