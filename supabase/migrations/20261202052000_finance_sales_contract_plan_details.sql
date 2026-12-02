revoke all on function public.finance_record_adjusted_receipt(uuid,uuid,uuid,bigint,timestamptz,uuid,text,text) from public,anon;
grant execute on function public.finance_record_adjusted_receipt(uuid,uuid,uuid,bigint,timestamptz,uuid,text,text) to authenticated;

create or replace function public.finance_create_sales_contract(
  p_workspace_id uuid,p_contract jsonb,p_installments jsonb,p_request_id uuid
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_contract_id uuid;
  v_user_id uuid:=(select auth.uid());
  v_total bigint;
  v_down bigint;
  v_count integer;
  v_sum bigint;
  v_category_id uuid;
  v_signed_on date;
  v_installment jsonb;
  v_number integer:=0;
  v_due_on date;
  v_amount bigint;
  v_buyer_name text;
begin
  if v_user_id is null or not private.has_workspace_permission(p_workspace_id,'finance.write') then
    raise exception 'Not authorized to create sales contracts';
  end if;
  select id into v_contract_id from public.finance_sales_contracts
  where workspace_id=p_workspace_id and request_id=p_request_id;
  if v_contract_id is not null then return v_contract_id; end if;

  v_total:=(p_contract->>'total_cents')::bigint;
  v_down:=coalesce((p_contract->>'down_payment_cents')::bigint,0);
  v_count:=coalesce((p_contract->>'installment_count')::integer,0);
  v_category_id:=(p_contract->>'category_id')::uuid;
  v_signed_on:=coalesce(nullif(p_contract->>'signed_on','')::date,current_date);
  v_buyer_name:=trim(p_contract->>'buyer_name');
  select category_kind into strict v_buyer_name from public.finance_categories
    where workspace_id=p_workspace_id and id=v_category_id;
  if v_buyer_name<>'income' then raise exception 'Sales contract requires an income category'; end if;
  v_buyer_name:=trim(p_contract->>'buyer_name');
  if v_total<=0 or v_down<0 or v_down>v_total or v_count<0 or v_count>600 then
    raise exception 'Invalid sales contract amounts or installment count';
  end if;
  select coalesce(sum((value->>'amount_cents')::bigint),0) into v_sum from jsonb_array_elements(coalesce(p_installments,'[]'::jsonb));
  if v_sum+v_down<>v_total or jsonb_array_length(coalesce(p_installments,'[]'::jsonb))<>v_count then
    raise exception 'Installment schedule must exactly match contract total and count';
  end if;

  insert into public.finance_sales_contracts(
    workspace_id,contact_id,buyer_name,buyer_document,title,total_cents,down_payment_cents,
    installment_count,interest_percent,fine_percent,correction_index,signed_on,status,terms,notes,
    created_by,request_id,buyer_cpf,buyer_rg,address,postal_code,city,state,phone,email,
    installment_plan_mode,installment_amount_cents,remainder_at,first_due_on
  ) values (
    p_workspace_id,nullif(p_contract->>'contact_id','')::uuid,
    v_buyer_name,coalesce(nullif(p_contract->>'buyer_document',''),nullif(p_contract->>'buyer_cpf',''), ''),
    p_contract->>'title',v_total,v_down,v_count,
    coalesce((p_contract->>'interest_percent')::numeric,0),
    coalesce((p_contract->>'fine_percent')::numeric,0),
    coalesce(p_contract->>'correction_index','none'),v_signed_on,
    coalesce(p_contract->>'status','active'),coalesce(p_contract->'terms','{}'::jsonb),
    coalesce(p_contract->>'notes',''),v_user_id,p_request_id,
    coalesce(p_contract->>'buyer_cpf',''),coalesce(p_contract->>'buyer_rg',''),
    coalesce(p_contract->>'address',''),coalesce(p_contract->>'postal_code',''),
    coalesce(p_contract->>'city',''),coalesce(p_contract->>'state',''),
    coalesce(p_contract->>'phone',''),coalesce(p_contract->>'email',''),
    coalesce(p_contract->>'installment_plan_mode','count'),
    nullif(p_contract->>'installment_amount_cents','')::bigint,
    nullif(p_contract->>'remainder_at',''),
    nullif(p_contract->>'first_due_on','')::date
  ) returning id into v_contract_id;

  if v_down>0 then
    insert into public.finance_receivables(
      workspace_id,contract_id,installment_number,category_id,title,due_on,expected_cents,created_by
    ) values(p_workspace_id,v_contract_id,0,v_category_id,p_contract->>'title'||' · Entrada',
      v_signed_on,v_down,v_user_id);
  end if;

  for v_installment in select value from jsonb_array_elements(coalesce(p_installments,'[]'::jsonb))
  loop
    v_number:=v_number+1;
    v_due_on:=(v_installment->>'due_on')::date;
    v_amount:=(v_installment->>'amount_cents')::bigint;
    if v_amount<=0 then raise exception 'Installment amount must be positive'; end if;
    insert into public.finance_receivables(
      workspace_id,contract_id,installment_number,category_id,title,due_on,expected_cents,created_by
    ) values(p_workspace_id,v_contract_id,v_number,v_category_id,
      p_contract->>'title'||' · Parcela '||v_number,v_due_on,v_amount,v_user_id);
  end loop;
  return v_contract_id;
end;
$$;
