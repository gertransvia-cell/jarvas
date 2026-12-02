-- JARVAS foundation: identity, workspaces, RBAC and audit boundary.
-- This migration is intentionally independent from every legacy/Lovable migration.

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated, service_role;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 120),
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz
);

create table public.roles (
  id text primary key,
  name text not null,
  description text not null default '',
  is_system boolean not null default true
);

create table public.permissions (
  key text primary key,
  description text not null default ''
);

create table public.role_permissions (
  role_id text not null references public.roles(id) on delete cascade,
  permission_key text not null references public.permissions(key) on delete cascade,
  primary key (role_id, permission_key)
);

create table public.workspace_members (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role_id text not null references public.roles(id) on delete restrict,
  status text not null default 'active' check (status in ('invited', 'active', 'suspended')),
  created_by uuid references public.profiles(id) on delete set null,
  joined_at timestamptz,
  created_at timestamptz not null default now(),
  unique (workspace_id, user_id)
);

create unique index workspace_members_one_active_owner
  on public.workspace_members(workspace_id)
  where role_id = 'owner' and status = 'active';

create index workspace_members_user_status_idx
  on public.workspace_members(user_id, status);

create table public.audit_logs (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references public.workspaces(id) on delete restrict,
  actor_id uuid references public.profiles(id) on delete set null,
  action text not null check (length(trim(action)) between 1 and 100),
  resource_type text,
  resource_id text,
  before_data jsonb,
  after_data jsonb,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index audit_logs_workspace_created_idx
  on public.audit_logs(workspace_id, created_at desc);

insert into public.roles (id, name, description) values
  ('owner', 'Owner', 'Controle integral do workspace'),
  ('admin', 'Admin', 'Administração operacional do workspace'),
  ('editor', 'Editor', 'Criação e edição de dados autorizados'),
  ('viewer', 'Viewer', 'Consulta dos dados autorizados');

insert into public.permissions (key, description) values
  ('workspace.read', 'Consultar o workspace'),
  ('workspace.manage_members', 'Gerenciar membros e convites'),
  ('workspace.manage_roles', 'Alterar papéis dos membros'),
  ('workspace.delete', 'Excluir o workspace'),
  ('workspace.transfer_owner', 'Transferir a propriedade'),
  ('contacts.read', 'Consultar contatos'),
  ('contacts.write', 'Criar e editar contatos'),
  ('finance.read', 'Consultar dados financeiros'),
  ('finance.write', 'Criar e editar dados financeiros'),
  ('budget.read', 'Consultar planejamento orçamentário'),
  ('budget.write', 'Criar e editar planejamento orçamentário'),
  ('agenda.read', 'Consultar agenda'),
  ('agenda.write', 'Criar e editar agenda'),
  ('documents.read', 'Consultar documentos'),
  ('documents.write', 'Criar e editar documentos'),
  ('audit.read', 'Consultar trilha de auditoria');

insert into public.role_permissions (role_id, permission_key)
select 'owner', key from public.permissions;

insert into public.role_permissions (role_id, permission_key)
select 'admin', key from public.permissions
where key not in ('workspace.delete', 'workspace.transfer_owner', 'workspace.manage_roles');

insert into public.role_permissions (role_id, permission_key)
select 'editor', key from public.permissions
where key in (
  'workspace.read', 'contacts.read', 'contacts.write',
  'finance.read', 'finance.write', 'budget.read', 'budget.write',
  'agenda.read', 'agenda.write', 'documents.read', 'documents.write'
);

insert into public.role_permissions (role_id, permission_key)
select 'viewer', key from public.permissions
where key in (
  'workspace.read', 'contacts.read', 'finance.read', 'budget.read',
  'agenda.read', 'documents.read'
);

create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger profiles_set_updated_at
before update on public.profiles
for each row execute function private.set_updated_at();

create trigger workspaces_set_updated_at
before update on public.workspaces
for each row execute function private.set_updated_at();

create or replace function private.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(
      nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
      nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
      nullif(split_part(coalesce(new.email, ''), '@', 1), '')
    )
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke all on function private.handle_new_auth_user() from public, anon, authenticated;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function private.handle_new_auth_user();

create or replace function private.is_workspace_member(p_workspace_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.workspace_members m
    where m.workspace_id = p_workspace_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'
  );
$$;

create or replace function private.has_workspace_role(p_workspace_id uuid, p_roles text[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.workspace_members m
    where m.workspace_id = p_workspace_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'
      and m.role_id = any(p_roles)
  );
$$;

revoke all on function private.is_workspace_member(uuid) from public, anon;
revoke all on function private.has_workspace_role(uuid, text[]) from public, anon;
grant execute on function private.is_workspace_member(uuid) to authenticated;
grant execute on function private.has_workspace_role(uuid, text[]) to authenticated;

create or replace function private.bootstrap_first_owner(p_user_id uuid, p_workspace_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_workspace_id uuid;
begin
  perform pg_advisory_xact_lock(hashtext('jarvas:first-owner-bootstrap'));

  if not exists (select 1 from auth.users u where u.id = p_user_id) then
    raise exception 'Auth user does not exist';
  end if;

  if exists (
    select 1 from public.workspace_members m
    where m.role_id = 'owner' and m.status = 'active'
  ) then
    raise exception 'The initial owner has already been bootstrapped';
  end if;

  insert into public.profiles (id)
  values (p_user_id)
  on conflict (id) do nothing;

  insert into public.workspaces (name, created_by)
  values (p_workspace_name, p_user_id)
  returning id into v_workspace_id;

  insert into public.workspace_members (
    workspace_id, user_id, role_id, status, created_by, joined_at
  ) values (
    v_workspace_id, p_user_id, 'owner', 'active', p_user_id, now()
  );

  return v_workspace_id;
end;
$$;

revoke all on function private.bootstrap_first_owner(uuid, text) from public, anon, authenticated;
grant execute on function private.bootstrap_first_owner(uuid, text) to service_role;

alter table public.profiles enable row level security;
alter table public.workspaces enable row level security;
alter table public.roles enable row level security;
alter table public.permissions enable row level security;
alter table public.role_permissions enable row level security;
alter table public.workspace_members enable row level security;
alter table public.audit_logs enable row level security;

create policy profiles_select_self_or_workspace
on public.profiles for select to authenticated
using (
  id = (select auth.uid())
  or exists (
    select 1 from public.workspace_members m
    where m.user_id = profiles.id
      and private.is_workspace_member(m.workspace_id)
  )
);

create policy profiles_update_self
on public.profiles for update to authenticated
using (id = (select auth.uid()))
with check (id = (select auth.uid()));

create policy workspaces_select_members
on public.workspaces for select to authenticated
using (private.is_workspace_member(id));

create policy workspace_members_select_workspace
on public.workspace_members for select to authenticated
using (
  user_id = (select auth.uid())
  or private.is_workspace_member(workspace_id)
);

create policy roles_select_authenticated
on public.roles for select to authenticated
using (true);

create policy permissions_select_authenticated
on public.permissions for select to authenticated
using (true);

create policy role_permissions_select_authenticated
on public.role_permissions for select to authenticated
using (true);

create policy audit_logs_select_admins
on public.audit_logs for select to authenticated
using (private.has_workspace_role(workspace_id, array['owner', 'admin']));

revoke all on public.profiles, public.workspaces, public.roles, public.permissions,
  public.role_permissions, public.workspace_members, public.audit_logs from anon, authenticated;

grant select, update (display_name, avatar_url) on public.profiles to authenticated;
grant select on public.workspaces, public.roles, public.permissions,
  public.role_permissions, public.workspace_members, public.audit_logs to authenticated;

comment on table public.profiles is 'JARVAS user profile linked to Supabase Auth; identity is managed by auth.users.';
comment on table public.workspaces is 'Tenant boundary for all JARVAS operational data.';
comment on table public.workspace_members is 'Workspace membership and role assignment; status controls access.';
comment on table public.audit_logs is 'Append-only audit history; direct client writes are intentionally not granted.';
comment on function private.bootstrap_first_owner(uuid, text) is 'One-time service-role-only bootstrap for the first workspace owner. Must be called from a trusted server context after creating the Auth user.';
