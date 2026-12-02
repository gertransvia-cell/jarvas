create or replace function private.revenue_source_expected(p_base_cents bigint,p_details jsonb,p_due_on date)
returns bigint
language plpgsql
immutable
set search_path = ''
as $$
declare v_rule jsonb; v_month text:=to_char(p_due_on,'YYYY-MM');
begin
  select value into v_rule
  from jsonb_array_elements(coalesce(p_details->'axion_reajustes','[]'::jsonb))
  where value->>'start'<=v_month
  order by value->>'start' desc
  limit 1;
  return coalesce(nullif(v_rule->>'cents','')::bigint,p_base_cents);
end;
$$;
revoke all on function private.revenue_source_expected(bigint,jsonb,date) from public,anon;
grant execute on function private.revenue_source_expected(bigint,jsonb,date) to authenticated;

create or replace function public.finance_generate_recurring_schedules(p_workspace_id uuid,p_from date,p_to date)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare v_source public.finance_revenue_sources%rowtype; v_expense public.finance_expense_sources%rowtype;
  v_due date; v_n integer; v_count integer:=0; v_inserted integer; v_expected bigint;
begin
  if not private.has_workspace_permission(p_workspace_id,'finance.write') then raise exception 'Not authorized'; end if;
  if p_from>p_to or p_to-p_from>1095 then raise exception 'Schedule generation window must be within three years'; end if;
  for v_source in select * from public.finance_revenue_sources where workspace_id=p_workspace_id and is_active and first_due_on is not null and expected_cents>0 loop
    v_n:=private.recurrence_start_index(v_source.first_due_on,v_source.recurrence,p_from);
    loop
      v_due:=private.recurrence_date(v_source.first_due_on,v_source.recurrence,v_n);
      exit when v_due>p_to;
      if v_due>=p_from then
        v_expected:=private.revenue_source_expected(v_source.expected_cents,v_source.details,v_due);
        insert into public.finance_receivables(workspace_id,source_id,category_id,contact_id,title,due_on,expected_cents,created_by)
        values(p_workspace_id,v_source.id,v_source.category_id,v_source.contact_id,v_source.title,v_due,v_expected,v_source.created_by)
        on conflict (workspace_id,source_id,due_on) where source_id is not null
        do update set title=excluded.title,category_id=excluded.category_id,contact_id=excluded.contact_id,
          expected_cents=excluded.expected_cents,status='scheduled',adjustment='{}'::jsonb
        where public.finance_receivables.status in ('scheduled','cancelled')
          and not exists(select 1 from public.finance_receipt_events e where e.workspace_id=public.finance_receivables.workspace_id and e.receivable_id=public.finance_receivables.id);
        get diagnostics v_inserted=row_count; v_count:=v_count+v_inserted;
      end if;
      exit when not v_source.recurring;
      v_n:=v_n+1;
    end loop;
  end loop;
  for v_expense in select * from public.finance_expense_sources where workspace_id=p_workspace_id and is_active and first_due_on is not null and expected_cents>0 loop
    v_n:=private.recurrence_start_index(v_expense.first_due_on,v_expense.recurrence,p_from);
    loop
      v_due:=private.recurrence_date(v_expense.first_due_on,v_expense.recurrence,v_n);
      exit when v_due>p_to;
      if v_due>=p_from then
        insert into public.finance_obligations(workspace_id,source_id,category_id,contact_id,title,due_on,expected_cents,created_by)
        values(p_workspace_id,v_expense.id,v_expense.category_id,v_expense.contact_id,v_expense.title,v_due,v_expense.expected_cents,v_expense.created_by)
        on conflict (workspace_id,source_id,due_on) where source_id is not null
        do update set title=excluded.title,category_id=excluded.category_id,contact_id=excluded.contact_id,
          expected_cents=excluded.expected_cents,status='scheduled'
        where public.finance_obligations.status in ('scheduled','cancelled')
          and not exists(select 1 from public.finance_payment_events e where e.workspace_id=public.finance_obligations.workspace_id and e.obligation_id=public.finance_obligations.id);
        get diagnostics v_inserted=row_count; v_count:=v_count+v_inserted;
      end if;
      exit when not v_expense.recurring;
      v_n:=v_n+1;
    end loop;
  end loop;
  return v_count;
end;
$$;

create or replace function public.finance_update_revenue_source(p_workspace_id uuid,p_source_id uuid,p_source jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare v_category_kind text;
begin
  if not private.has_workspace_permission(p_workspace_id,'finance.write') then raise exception 'Not authorized'; end if;
  select category_kind into v_category_kind from public.finance_categories
    where workspace_id=p_workspace_id and id=(p_source->>'category_id')::uuid;
  if v_category_kind is distinct from 'income' then raise exception 'Revenue source requires an income category'; end if;
  update public.finance_revenue_sources set
    title=p_source->>'title',source_kind=p_source->>'source_kind',category_id=(p_source->>'category_id')::uuid,
    expected_cents=(p_source->>'expected_cents')::bigint,first_due_on=nullif(p_source->>'first_due_on','')::date,
    recurring=coalesce((p_source->>'recurring')::boolean,false),recurrence=coalesce(p_source->>'recurrence','none'),
    details=coalesce(p_source->'details','{}'::jsonb),updated_by=(select auth.uid())
  where workspace_id=p_workspace_id and id=p_source_id;
  if not found then raise exception 'Revenue source is unavailable'; end if;
  update public.finance_receivables r set status='cancelled'
  where r.workspace_id=p_workspace_id and r.source_id=p_source_id and r.status='scheduled'
    and r.due_on>=current_date
    and not exists(select 1 from public.finance_receipt_events e where e.workspace_id=r.workspace_id and e.receivable_id=r.id);
  perform public.finance_generate_recurring_schedules(p_workspace_id,current_date,current_date+730);
  return p_source_id;
end;
$$;
revoke all on function public.finance_update_revenue_source(uuid,uuid,jsonb) from public,anon;
grant execute on function public.finance_update_revenue_source(uuid,uuid,jsonb) to authenticated;

create or replace function public.finance_update_revenue_source_adjustment(p_workspace_id uuid,p_source_id uuid,p_adjustment jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare v_source public.finance_revenue_sources%rowtype; v_details jsonb; v_entry record; v_expected bigint;
begin
  if not private.has_workspace_permission(p_workspace_id,'finance.write') then raise exception 'Not authorized'; end if;
  select * into v_source from public.finance_revenue_sources where workspace_id=p_workspace_id and id=p_source_id for update;
  if not found then raise exception 'Revenue source is unavailable'; end if;
  if not v_source.recurring then raise exception 'Automatic adjustment requires a recurring revenue source'; end if;
  v_details:=jsonb_set(coalesce(v_source.details,'{}'::jsonb),'{axion_reajustes}',coalesce(p_adjustment,'[]'::jsonb),true);
  update public.finance_revenue_sources set details=v_details,updated_by=(select auth.uid())
  where workspace_id=p_workspace_id and id=p_source_id;
  for v_entry in select id,due_on,expected_cents from public.finance_receivables
    where workspace_id=p_workspace_id and source_id=p_source_id and status='scheduled' and due_on>=current_date
      and not exists(select 1 from public.finance_receipt_events e where e.workspace_id=finance_receivables.workspace_id and e.receivable_id=finance_receivables.id)
  loop
    v_expected:=private.revenue_source_expected(v_source.expected_cents,v_details,v_entry.due_on);
    if v_expected<>v_entry.expected_cents then
      update public.finance_receivables set expected_cents=v_expected,updated_by=(select auth.uid())
      where workspace_id=p_workspace_id and id=v_entry.id;
    end if;
  end loop;
  return p_source_id;
end;
$$;
revoke all on function public.finance_update_revenue_source_adjustment(uuid,uuid,jsonb) from public,anon;
grant execute on function public.finance_update_revenue_source_adjustment(uuid,uuid,jsonb) to authenticated;

create or replace function public.finance_adjust_receivable(p_workspace_id uuid,p_receivable_id uuid,p_adjustment jsonb,p_reason text default '')
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare v_receivable public.finance_receivables%rowtype; v_principal_paid bigint; v_id uuid:=gen_random_uuid();
  v_interest bigint; v_fine bigint; v_correction bigint; v_original bigint; v_agreed bigint; v_allowed_charges bigint; v_discount bigint;
begin
  if not private.has_workspace_permission(p_workspace_id,'finance.write') then raise exception 'Not authorized'; end if;
  select * into v_receivable from public.finance_receivables where workspace_id=p_workspace_id and id=p_receivable_id for update;
  if not found or v_receivable.status='cancelled' then raise exception 'Receivable is unavailable'; end if;
  select coalesce(sum(principal_cents),0) into v_principal_paid from public.finance_receipt_events
  where workspace_id=p_workspace_id and receivable_id=p_receivable_id;
  v_original:=greatest(v_receivable.expected_cents-v_principal_paid,0);
  v_interest:=coalesce(nullif(p_adjustment->>'interestCents','')::bigint,0);
  v_fine:=coalesce(nullif(p_adjustment->>'fineCents','')::bigint,0);
  v_correction:=greatest(coalesce(nullif(p_adjustment->>'correctionCents','')::bigint,0),0);
  v_agreed:=coalesce(nullif(p_adjustment->>'agreed','')::bigint,v_original+v_interest+v_fine+v_correction);
  if v_original<=0 or v_agreed<v_original or v_interest<0 or v_fine<0 or v_correction<0
    or v_agreed>v_original+v_interest+v_fine+v_correction then
    raise exception 'Invalid agreed amount for receivable adjustment';
  end if;
  v_allowed_charges:=v_agreed-v_original;
  v_discount:=v_interest+v_fine+v_correction-v_allowed_charges;
  if v_discount>0 then
    v_discount:=least(v_discount,v_correction); v_correction:=v_correction-v_discount;
    v_discount:=v_agreed-v_original-(v_interest+v_fine+v_correction);
    if v_discount<0 then
      v_discount:=least(abs(v_discount),v_fine); v_fine:=v_fine-v_discount;
    end if;
    v_discount:=v_agreed-v_original-(v_interest+v_fine+v_correction);
    if v_discount<0 then v_interest:=greatest(0,v_interest+v_discount); end if;
  end if;
  p_adjustment:=jsonb_set(p_adjustment,'{original}',to_jsonb(v_original),true);
  p_adjustment:=jsonb_set(p_adjustment,'{interestCents}',to_jsonb(v_interest),true);
  p_adjustment:=jsonb_set(p_adjustment,'{fineCents}',to_jsonb(v_fine),true);
  p_adjustment:=jsonb_set(p_adjustment,'{correctionCents}',to_jsonb(v_correction),true);
  p_adjustment:=jsonb_set(p_adjustment,'{agreed}',to_jsonb(v_agreed),true);
  update public.finance_receivables set adjustment=p_adjustment,updated_by=(select auth.uid())
  where workspace_id=p_workspace_id and id=p_receivable_id;
  insert into public.finance_receivable_adjustments(workspace_id,receivable_id,adjustment,reason,created_by)
  values(p_workspace_id,p_receivable_id,p_adjustment,coalesce(p_reason,''),(select auth.uid()));
  return p_receivable_id;
end;
$$;
