-- JARVAS central directory: people and companies scoped to workspaces.
create or replace function private.has_workspace_permission(p_workspace_id uuid, p_permission_key text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.workspace_members m
    join public.role_permissions rp on rp.role_id = m.role_id
    where m.workspace_id = p_workspace_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'
      and rp.permission_key = p_permission_key
  );
$$;

revoke all on function private.has_workspace_permission(uuid, text) from public, anon;
grant execute on function private.has_workspace_permission(uuid, text) to authenticated;

create table public.contacts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  contact_type text not null default 'person' check (contact_type in ('person', 'company')),
  name text not null check (length(trim(name)) between 1 and 200),
  company_name text,
  tax_id text,
  phone text not null default '' check (length(phone) <= 40),
  email text not null default '' check (length(email) <= 254),
  website text not null default '' check (length(website) <= 500),
  category text not null default 'Pessoal' check (length(category) <= 80),
  subcategory text not null default '' check (length(subcategory) <= 80),
  birthday date,
  notes text not null default '' check (length(notes) <= 4000),
  created_by uuid not null references public.profiles(id) on delete restrict,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz,
  check (contact_type <> 'company' or birthday is null)
);

create index contacts_workspace_name_idx on public.contacts(workspace_id, name);
create index contacts_workspace_category_idx on public.contacts(workspace_id, category, name);
create index contacts_workspace_birthday_idx on public.contacts(workspace_id, birthday)
  where birthday is not null;
create index contacts_workspace_tax_id_idx on public.contacts(workspace_id, tax_id)
  where tax_id is not null and tax_id <> '';

alter table public.contacts enable row level security;

create policy contacts_select_workspace
on public.contacts for select to authenticated
using (private.has_workspace_permission(workspace_id, 'contacts.read'));

create policy contacts_insert_workspace
on public.contacts for insert to authenticated
with check (
  private.has_workspace_permission(workspace_id, 'contacts.write')
  and created_by = (select auth.uid())
);

create policy contacts_update_workspace
on public.contacts for update to authenticated
using (private.has_workspace_permission(workspace_id, 'contacts.write'))
with check (
  private.has_workspace_permission(workspace_id, 'contacts.write')
  and created_by = (select auth.uid()) or private.has_workspace_permission(workspace_id, 'contacts.write')
);

create policy contacts_delete_workspace
on public.contacts for delete to authenticated
using (private.has_workspace_permission(workspace_id, 'contacts.write'));

grant select, insert, update, delete on public.contacts to authenticated;

create or replace function private.touch_contact()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  new.updated_by := (select auth.uid());
  return new;
end;
$$;

create trigger contacts_touch_updated_at
before update on public.contacts
for each row execute function private.touch_contact();

create or replace function private.audit_contact_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_workspace_id uuid;
  v_contact_id text;
  v_actor_id uuid;
begin
  v_workspace_id := case when tg_op = 'DELETE' then old.workspace_id else new.workspace_id end;
  v_contact_id := case when tg_op = 'DELETE' then old.id::text else new.id::text end;
  v_actor_id := (select auth.uid());

  insert into public.audit_logs (
    workspace_id, actor_id, action, resource_type, resource_id,
    before_data, after_data, metadata
  ) values (
    v_workspace_id, v_actor_id, 'contact.' || lower(tg_op), 'contact', v_contact_id,
    case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) else null end,
    case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) else null end,
    jsonb_build_object('source', 'database_trigger')
  );

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

revoke all on function private.audit_contact_change() from public, anon, authenticated;

create trigger contacts_audit_change
after insert or update or delete on public.contacts
for each row execute function private.audit_contact_change();

comment on table public.contacts is 'Central JARVAS directory for people and companies, isolated by workspace.';
comment on column public.contacts.contact_type is 'person or company; company records may include a legal name and tax identifier.';
comment on column public.contacts.tax_id is 'CPF/CNPJ or other tax identifier, stored as text to preserve leading zeros and punctuation.';
