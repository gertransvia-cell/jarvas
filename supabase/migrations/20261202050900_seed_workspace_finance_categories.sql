create or replace function private.seed_finance_categories(p_workspace_id uuid,p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.finance_categories(workspace_id,category_kind,name,position,created_by)
  values
    (p_workspace_id,'income','Salário',10,p_user_id),
    (p_workspace_id,'income','Benefícios',20,p_user_id),
    (p_workspace_id,'income','Vendas e contratos',30,p_user_id),
    (p_workspace_id,'income','Empréstimos devolvidos',40,p_user_id),
    (p_workspace_id,'income','Renda extra',50,p_user_id),
    (p_workspace_id,'income','Rendimentos',60,p_user_id),
    (p_workspace_id,'income','Doações',70,p_user_id),
    (p_workspace_id,'income','Outras receitas',90,p_user_id),
    (p_workspace_id,'expense','Moradia',10,p_user_id),
    (p_workspace_id,'expense','Alimentação',20,p_user_id),
    (p_workspace_id,'expense','Transporte',30,p_user_id),
    (p_workspace_id,'expense','Saúde',40,p_user_id),
    (p_workspace_id,'expense','Educação',50,p_user_id),
    (p_workspace_id,'expense','Serviços',60,p_user_id),
    (p_workspace_id,'expense','Compras',70,p_user_id),
    (p_workspace_id,'expense','Impostos e taxas',80,p_user_id),
    (p_workspace_id,'expense','Despesas financeiras',90,p_user_id),
    (p_workspace_id,'expense','Empréstimos e financiamentos',100,p_user_id),
    (p_workspace_id,'expense','Outras despesas',110,p_user_id);
end;
$$;
revoke all on function private.seed_finance_categories(uuid,uuid) from public,anon,authenticated;

create or replace function private.bootstrap_first_owner(p_user_id uuid, p_workspace_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare v_workspace_id uuid;
begin
  perform pg_advisory_xact_lock(hashtext('jarvas:first-owner-bootstrap'));
  if not exists (select 1 from auth.users u where u.id=p_user_id) then
    raise exception 'Auth user does not exist';
  end if;
  if exists (select 1 from public.workspace_members m where m.role_id='owner' and m.status='active') then
    raise exception 'The initial owner has already been bootstrapped';
  end if;
  insert into public.profiles(id) values(p_user_id) on conflict(id) do nothing;
  insert into public.workspaces(name,created_by) values(p_workspace_name,p_user_id) returning id into v_workspace_id;
  insert into public.workspace_members(workspace_id,user_id,role_id,status,created_by,joined_at)
  values(v_workspace_id,p_user_id,'owner','active',p_user_id,now());
  perform private.seed_finance_categories(v_workspace_id,p_user_id);
  return v_workspace_id;
end;
$$;
revoke all on function private.bootstrap_first_owner(uuid,text) from public,anon,authenticated;
grant execute on function private.bootstrap_first_owner(uuid,text) to service_role;
