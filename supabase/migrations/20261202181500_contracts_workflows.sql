begin;

create or replace function public.add_contract_amendment(
  p_workspace_id uuid,
  p_contract_id uuid,
  p_title text,
  p_description text,
  p_effective_on date,
  p_value_delta_cents bigint default null,
  p_terms_snapshot jsonb default '{}'::jsonb
)
returns table(id uuid, amendment_number integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
  v_number integer;
  v_id uuid;
  v_user uuid := auth.uid();
begin
  if v_user is null or not private.has_workspace_permission(p_workspace_id, 'contracts.write') then
    raise exception 'Not authorized';
  end if;
  if length(btrim(coalesce(p_title,''))) not between 1 and 200
     or length(coalesce(p_description,'')) = 0
     or jsonb_typeof(coalesce(p_terms_snapshot,'{}'::jsonb)) <> 'object' then
    raise exception 'Invalid amendment data';
  end if;
  select c.status into v_status
  from public.contracts c
  where c.workspace_id=p_workspace_id and c.id=p_contract_id
  for update;
  if not found or v_status in ('terminated','expired','archived') then
    raise exception 'Contract not found or closed';
  end if;
  select coalesce(max(a.amendment_number),0)+1 into v_number
  from public.contract_amendments a
  where a.workspace_id=p_workspace_id and a.contract_id=p_contract_id;
  insert into public.contract_amendments(
    workspace_id,contract_id,amendment_number,title,description,effective_on,
    value_delta_cents,terms_snapshot,created_by
  ) values (
    p_workspace_id,p_contract_id,v_number,btrim(p_title),p_description,p_effective_on,
    p_value_delta_cents,coalesce(p_terms_snapshot,'{}'::jsonb),v_user
  ) returning contract_amendments.id into v_id;
  insert into public.contract_events(workspace_id,contract_id,event_type,summary,payload,created_by)
  values (p_workspace_id,p_contract_id,'amendment_added','Aditivo '||v_number||' registrado',
    jsonb_build_object('amendment_id',v_id,'amendment_number',v_number),v_user);
  return query select v_id,v_number;
end;
$$;
revoke all on function public.add_contract_amendment(uuid,uuid,text,text,date,bigint,jsonb) from public, anon;
grant execute on function public.add_contract_amendment(uuid,uuid,text,text,date,bigint,jsonb) to authenticated;

commit;
