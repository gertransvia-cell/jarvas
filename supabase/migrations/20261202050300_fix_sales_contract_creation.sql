create or replace function public.finance_create_sales_contract(
  p_workspace_id uuid,p_contract jsonb,p_installments jsonb,p_request_id uuid
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid;
  v_existing uuid;
  v_total bigint;
  v_down bigint;
  v_installment_count integer;
  v_category_id uuid;
  v_contact_id uuid;
  v_title text;
  v_buyer text;
  v_due date;
  v_category_kind text;
  item jsonb;
  v_sum bigint;
  v_number integer;
begin
  if not private.has_workspace_permission(p_workspace_id,'finance.write') then raise exception 'Not authorized'; end if;
  select id into v_existing from public.finance_sales_contracts where workspace_id=p_workspace_id and request_id=p_request_id;
  if v_existing is not null then return v_existing; end if;

  v_total:=(p_contract->>'total_cents')::bigint;
  v_down:=coalesce((p_contract->>'down_payment_cents')::bigint,0);
  v_installment_count:=coalesce((p_contract->>'installment_count')::integer,0);
  v_category_id:=(p_contract->>'category_id')::uuid;
  v_contact_id:=nullif(p_contract->>'contact_id','')::uuid;
  v_title:=p_contract->>'title';
  v_buyer:=p_contract->>'buyer_name';

  if v_total<=0 or v_down<0 or v_down>v_total or jsonb_typeof(p_installments)<>'array'
    or jsonb_array_length(p_installments)<>v_installment_count
    or length(trim(coalesce(v_title,'')))=0 or length(trim(coalesce(v_buyer,'')))=0 then
    raise exception 'Invalid contract schedule or party';
  end if;
  select category_kind into v_category_kind from public.finance_categories
  where workspace_id=p_workspace_id and id=v_category_id;
  if v_category_kind is distinct from 'income' then raise exception 'Sales contract requires an income category'; end if;
  select coalesce(sum((value->>'amount_cents')::bigint),0) into v_sum from jsonb_array_elements(p_installments);
  if v_sum+v_down<>v_total then raise exception 'Down payment and installments must equal contract total'; end if;
  if v_down>0 and nullif(p_contract->>'signed_on','') is null and v_installment_count=0 then
    raise exception 'A signed date is required when the contract contains only a down payment';
  end if;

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
    if (item->>'amount_cents')::bigint <= 0 then raise exception 'Installment amount must be positive'; end if;
    insert into public.finance_receivables(workspace_id,contract_id,installment_number,category_id,contact_id,title,due_on,expected_cents,created_by)
    values(p_workspace_id,v_id,v_number,v_category_id,v_contact_id,
      v_title||' · Parcela '||v_number,(item->>'due_on')::date,(item->>'amount_cents')::bigint,(select auth.uid()));
  end loop;
  return v_id;
end;
$$;
