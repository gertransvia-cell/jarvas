create or replace function private.recurrence_start_index(p_start date,p_recurrence text,p_from date)
returns integer
language plpgsql
immutable
set search_path = ''
as $$
declare v_step integer; v_months integer; v_n integer; v_due date;
begin
  if p_recurrence='none' then return case when p_start>=p_from then 0 else 1 end; end if;
  if p_recurrence='weekly' then return greatest(0,ceil((p_from-p_start)::numeric/7)::integer); end if;
  v_step:=case p_recurrence when 'monthly' then 1 when 'quarterly' then 3 when 'yearly' then 12 else null end;
  if v_step is null then raise exception 'Invalid recurrence rule'; end if;
  v_months:=(extract(year from p_from)::integer-extract(year from p_start)::integer)*12
    +(extract(month from p_from)::integer-extract(month from p_start)::integer);
  v_n:=greatest(0,floor(v_months::numeric/v_step)::integer);
  v_due:=private.recurrence_date(p_start,p_recurrence,v_n);
  while v_due<p_from loop
    v_n:=v_n+1;
    v_due:=private.recurrence_date(p_start,p_recurrence,v_n);
  end loop;
  return v_n;
end;
$$;
revoke all on function private.recurrence_start_index(date,text,date) from public,anon,authenticated;

create or replace function public.finance_generate_recurring_schedules(
  p_workspace_id uuid,p_from date,p_to date
)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_source public.finance_revenue_sources%rowtype;
  v_expense public.finance_expense_sources%rowtype;
  v_due date;
  v_n integer;
  v_count integer:=0;
  v_inserted integer;
begin
  if not private.has_workspace_permission(p_workspace_id,'finance.write') then raise exception 'Not authorized'; end if;
  if p_from>p_to or p_to-p_from>1095 then raise exception 'Schedule generation window must be within three years'; end if;

  for v_source in select * from public.finance_revenue_sources
    where workspace_id=p_workspace_id and is_active and first_due_on is not null and expected_cents>0
  loop
    v_n:=private.recurrence_start_index(v_source.first_due_on,v_source.recurrence,p_from);
    loop
      v_due:=private.recurrence_date(v_source.first_due_on,v_source.recurrence,v_n);
      exit when v_due>p_to;
      if v_due>=p_from then
        insert into public.finance_receivables(workspace_id,source_id,category_id,contact_id,title,due_on,expected_cents,created_by)
        values(p_workspace_id,v_source.id,v_source.category_id,v_source.contact_id,v_source.title,v_due,v_source.expected_cents,v_source.created_by)
        on conflict (workspace_id,source_id,due_on) where source_id is not null do nothing;
        get diagnostics v_inserted=row_count;
        v_count:=v_count+v_inserted;
      end if;
      exit when not v_source.recurring;
      v_n:=v_n+1;
    end loop;
  end loop;

  for v_expense in select * from public.finance_expense_sources
    where workspace_id=p_workspace_id and is_active and first_due_on is not null and expected_cents>0
  loop
    v_n:=private.recurrence_start_index(v_expense.first_due_on,v_expense.recurrence,p_from);
    loop
      v_due:=private.recurrence_date(v_expense.first_due_on,v_expense.recurrence,v_n);
      exit when v_due>p_to;
      if v_due>=p_from then
        insert into public.finance_obligations(workspace_id,source_id,category_id,contact_id,title,due_on,expected_cents,created_by)
        values(p_workspace_id,v_expense.id,v_expense.category_id,v_expense.contact_id,v_expense.title,v_due,v_expense.expected_cents,v_expense.created_by)
        on conflict (workspace_id,source_id,due_on) where source_id is not null do nothing;
        get diagnostics v_inserted=row_count;
        v_count:=v_count+v_inserted;
      end if;
      exit when not v_expense.recurring;
      v_n:=v_n+1;
    end loop;
  end loop;
  return v_count;
end;
$$;

create or replace function public.finance_create_revenue_source(
  p_workspace_id uuid,p_source jsonb,p_request_id uuid
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare v_id uuid; v_category_kind text;
begin
  if not private.has_workspace_permission(p_workspace_id,'finance.write') then raise exception 'Not authorized'; end if;
  select id into v_id from public.finance_revenue_sources where workspace_id=p_workspace_id and request_id=p_request_id;
  if v_id is not null then return v_id; end if;
  select category_kind into v_category_kind from public.finance_categories
    where workspace_id=p_workspace_id and id=(p_source->>'category_id')::uuid;
  if v_category_kind is distinct from 'income' then raise exception 'Revenue source requires an income category'; end if;
  insert into public.finance_revenue_sources(
    workspace_id,title,source_kind,category_id,contact_id,expected_cents,first_due_on,
    recurring,recurrence,details,created_by,request_id
  ) values (
    p_workspace_id,p_source->>'title',p_source->>'source_kind',(p_source->>'category_id')::uuid,
    nullif(p_source->>'contact_id','')::uuid,(p_source->>'expected_cents')::bigint,
    nullif(p_source->>'first_due_on','')::date,coalesce((p_source->>'recurring')::boolean,false),
    coalesce(p_source->>'recurrence','none'),coalesce(p_source->'details','{}'::jsonb),(select auth.uid()),p_request_id
  ) returning id into v_id;
  perform public.finance_generate_recurring_schedules(p_workspace_id,current_date,current_date+730);
  return v_id;
end;
$$;

create or replace function public.finance_create_expense_source(
  p_workspace_id uuid,p_source jsonb,p_request_id uuid
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare v_id uuid; v_category_kind text;
begin
  if not private.has_workspace_permission(p_workspace_id,'finance.write') then raise exception 'Not authorized'; end if;
  select id into v_id from public.finance_expense_sources where workspace_id=p_workspace_id and request_id=p_request_id;
  if v_id is not null then return v_id; end if;
  select category_kind into v_category_kind from public.finance_categories
    where workspace_id=p_workspace_id and id=(p_source->>'category_id')::uuid;
  if v_category_kind is distinct from 'expense' then raise exception 'Expense source requires an expense category'; end if;
  insert into public.finance_expense_sources(
    workspace_id,title,source_kind,category_id,contact_id,expected_cents,first_due_on,
    recurring,recurrence,details,created_by,request_id
  ) values (
    p_workspace_id,p_source->>'title',p_source->>'source_kind',(p_source->>'category_id')::uuid,
    nullif(p_source->>'contact_id','')::uuid,(p_source->>'expected_cents')::bigint,
    nullif(p_source->>'first_due_on','')::date,coalesce((p_source->>'recurring')::boolean,false),
    coalesce(p_source->>'recurrence','none'),coalesce(p_source->'details','{}'::jsonb),(select auth.uid()),p_request_id
  ) returning id into v_id;
  perform public.finance_generate_recurring_schedules(p_workspace_id,current_date,current_date+730);
  return v_id;
end;
$$;
