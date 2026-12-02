create or replace function public.finance_create_revenue_source(p_workspace_id uuid,p_source jsonb,p_request_id uuid)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare v_id uuid; v_category_kind text; v_first_due date; v_recurring boolean;
begin
  if not private.has_workspace_permission(p_workspace_id,'finance.write') then raise exception 'Not authorized'; end if;
  select id into v_id from public.finance_revenue_sources where workspace_id=p_workspace_id and request_id=p_request_id;
  if v_id is not null then return v_id; end if;
  select category_kind into v_category_kind from public.finance_categories
    where workspace_id=p_workspace_id and id=(p_source->>'category_id')::uuid;
  if v_category_kind is distinct from 'income' then raise exception 'Revenue source requires an income category'; end if;
  v_first_due:=nullif(p_source->>'first_due_on','')::date;
  v_recurring:=coalesce((p_source->>'recurring')::boolean,false);
  insert into public.finance_revenue_sources(
    workspace_id,title,source_kind,category_id,contact_id,expected_cents,first_due_on,
    recurring,recurrence,details,created_by,request_id
  ) values (
    p_workspace_id,p_source->>'title',p_source->>'source_kind',(p_source->>'category_id')::uuid,
    nullif(p_source->>'contact_id','')::uuid,(p_source->>'expected_cents')::bigint,
    v_first_due,v_recurring,coalesce(p_source->>'recurrence','none'),
    coalesce(p_source->'details','{}'::jsonb),(select auth.uid()),p_request_id
  ) returning id into v_id;
  if v_first_due<current_date and not v_recurring then
    insert into public.finance_receivables(workspace_id,source_id,category_id,contact_id,title,due_on,expected_cents,created_by)
    values(p_workspace_id,v_id,(p_source->>'category_id')::uuid,nullif(p_source->>'contact_id','')::uuid,
      p_source->>'title',v_first_due,(p_source->>'expected_cents')::bigint,(select auth.uid()))
    on conflict (workspace_id,source_id,due_on) where source_id is not null do nothing;
  end if;
  perform public.finance_generate_recurring_schedules(p_workspace_id,current_date,current_date+730);
  return v_id;
end;
$$;

create or replace function public.finance_update_revenue_source(p_workspace_id uuid,p_source_id uuid,p_source jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare v_category_kind text; v_first_due date; v_recurring boolean; v_source public.finance_revenue_sources%rowtype;
begin
  if not private.has_workspace_permission(p_workspace_id,'finance.write') then raise exception 'Not authorized'; end if;
  select category_kind into v_category_kind from public.finance_categories
    where workspace_id=p_workspace_id and id=(p_source->>'category_id')::uuid;
  if v_category_kind is distinct from 'income' then raise exception 'Revenue source requires an income category'; end if;
  v_first_due:=nullif(p_source->>'first_due_on','')::date;
  v_recurring:=coalesce((p_source->>'recurring')::boolean,false);
  update public.finance_revenue_sources set
    title=p_source->>'title',source_kind=p_source->>'source_kind',category_id=(p_source->>'category_id')::uuid,
    expected_cents=(p_source->>'expected_cents')::bigint,first_due_on=v_first_due,
    recurring=v_recurring,recurrence=coalesce(p_source->>'recurrence','none'),
    details=coalesce(p_source->'details','{}'::jsonb),updated_by=(select auth.uid())
  where workspace_id=p_workspace_id and id=p_source_id
  returning * into v_source;
  if not found then raise exception 'Revenue source is unavailable'; end if;
  update public.finance_receivables r set status='cancelled'
  where r.workspace_id=p_workspace_id and r.source_id=p_source_id and r.status='scheduled'
    and r.due_on>=current_date
    and not exists(select 1 from public.finance_receipt_events e where e.workspace_id=r.workspace_id and e.receivable_id=r.id);
  if v_first_due<current_date and not v_recurring then
    insert into public.finance_receivables(workspace_id,source_id,category_id,contact_id,title,due_on,expected_cents,created_by)
    values(p_workspace_id,p_source_id,v_source.category_id,v_source.contact_id,v_source.title,v_first_due,v_source.expected_cents,(select auth.uid()))
    on conflict (workspace_id,source_id,due_on) where source_id is not null
    do update set title=excluded.title,category_id=excluded.category_id,contact_id=excluded.contact_id,
      expected_cents=excluded.expected_cents,status='scheduled',adjustment='{}'::jsonb
    where public.finance_receivables.status in ('scheduled','cancelled')
      and not exists(select 1 from public.finance_receipt_events e where e.workspace_id=public.finance_receivables.workspace_id and e.receivable_id=public.finance_receivables.id);
  end if;
  perform public.finance_generate_recurring_schedules(p_workspace_id,current_date,current_date+730);
  return p_source_id;
end;
$$;
revoke all on function public.finance_update_revenue_source(uuid,uuid,jsonb) from public,anon;
grant execute on function public.finance_update_revenue_source(uuid,uuid,jsonb) to authenticated;
