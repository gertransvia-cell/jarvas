begin;

create table public.contracts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  code text not null,
  title text not null check (length(btrim(title)) between 1 and 200),
  contract_type text not null check (contract_type in ('service','supply','lease','employment','partnership','sale','loan','confidentiality','other')),
  status text not null default 'draft' check (status in ('draft','review','pending_signature','active','suspended','fulfilled','terminated','expired','archived')),
  object_description text not null default '',
  summary text not null default '',
  total_value_cents bigint check (total_value_cents is null or total_value_cents >= 0),
  currency text not null default 'BRL' check (currency = 'BRL'),
  signed_on date,
  starts_on date,
  ends_on date,
  auto_renew boolean not null default false,
  renewal_period_months integer check (renewal_period_months is null or renewal_period_months between 1 and 120),
  notice_days integer not null default 30 check (notice_days between 0 and 3650),
  terminated_on date,
  termination_reason text not null default '',
  finance_sales_contract_id uuid,
  responsible_user_id uuid not null references public.profiles(id),
  created_by uuid not null references public.profiles(id),
  updated_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz,
  unique (workspace_id, id),
  unique (workspace_id, code),
  foreign key (workspace_id, finance_sales_contract_id) references public.finance_sales_contracts(workspace_id, id) on delete restrict,
  check (ends_on is null or starts_on is null or ends_on >= starts_on),
  check (status <> 'terminated' or (terminated_on is not null and length(btrim(termination_reason)) > 0)),
  check (not auto_renew or renewal_period_months is not null)
);

create table public.contract_parties (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  contract_id uuid not null,
  contact_id uuid,
  party_role text not null check (party_role in ('contracting_party','contracted_party','witness','guarantor','intervenor','other')),
  display_name text not null check (length(btrim(display_name)) between 1 and 200),
  legal_name text not null default '',
  tax_id text not null default '',
  email text not null default '',
  phone text not null default '',
  address_snapshot jsonb not null default '{}'::jsonb check (jsonb_typeof(address_snapshot) = 'object'),
  notes text not null default '',
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  unique (workspace_id, id),
  foreign key (workspace_id, contract_id) references public.contracts(workspace_id, id) on delete cascade,
  foreign key (workspace_id, contact_id) references public.contacts(workspace_id, id) on delete set null (contact_id),
  unique (workspace_id, contract_id, party_role, contact_id)
);

create table public.contract_obligations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  contract_id uuid not null,
  title text not null check (length(btrim(title)) between 1 and 200),
  description text not null default '',
  due_on date not null,
  status text not null default 'pending' check (status in ('pending','in_progress','completed','waived','overdue')),
  responsible_user_id uuid references public.profiles(id),
  reminder_days integer[] not null default array[30,15,7,3,1]::integer[],
  completed_at timestamptz,
  completed_by uuid references public.profiles(id),
  created_by uuid not null references public.profiles(id),
  updated_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id),
  foreign key (workspace_id, contract_id) references public.contracts(workspace_id, id) on delete cascade,
  check (array_position(reminder_days, null) is null),
  check (0 <= all(reminder_days) and 3650 >= all(reminder_days)),
  check (status <> 'completed' or completed_at is not null)
);

create table public.contract_amendments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  contract_id uuid not null,
  amendment_number integer not null check (amendment_number > 0),
  title text not null check (length(btrim(title)) between 1 and 200),
  description text not null,
  effective_on date not null,
  value_delta_cents bigint,
  terms_snapshot jsonb not null default '{}'::jsonb check (jsonb_typeof(terms_snapshot) = 'object'),
  document_id uuid,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  unique (workspace_id, id),
  unique (workspace_id, contract_id, amendment_number),
  foreign key (workspace_id, contract_id) references public.contracts(workspace_id, id) on delete restrict
);

create table public.contract_documents (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  contract_id uuid not null,
  amendment_id uuid,
  document_type text not null check (document_type in ('draft','signed_contract','amendment','identity','evidence','termination','other')),
  storage_path text not null unique,
  original_name text not null,
  mime_type text not null check (mime_type in ('application/pdf','image/jpeg','image/png','image/webp')),
  size_bytes bigint not null check (size_bytes between 1 and 20971520),
  checksum_sha256 text,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  unique (workspace_id, id),
  foreign key (workspace_id, contract_id) references public.contracts(workspace_id, id) on delete cascade,
  foreign key (workspace_id, amendment_id) references public.contract_amendments(workspace_id, id) on delete cascade
);

alter table public.contract_amendments add constraint contract_amendments_document_fk
  foreign key (workspace_id, document_id) references public.contract_documents(workspace_id, id) on delete restrict;

create table public.contract_events (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  contract_id uuid not null,
  event_type text not null check (event_type in ('created','updated','status_changed','signed','renewed','suspended','resumed','fulfilled','terminated','archived','amendment_added','document_added','obligation_completed','note')),
  event_on timestamptz not null default now(),
  summary text not null,
  payload jsonb not null default '{}'::jsonb check (jsonb_typeof(payload) = 'object'),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  unique (workspace_id, id),
  foreign key (workspace_id, contract_id) references public.contracts(workspace_id, id) on delete restrict
);

create index contracts_workspace_status_idx on public.contracts(workspace_id, status, ends_on);
create index contracts_workspace_type_idx on public.contracts(workspace_id, contract_type, created_at desc);
create index contract_parties_contract_idx on public.contract_parties(workspace_id, contract_id);
create index contract_parties_contact_idx on public.contract_parties(workspace_id, contact_id) where contact_id is not null;
create index contract_obligations_due_idx on public.contract_obligations(workspace_id, due_on, status);
create index contract_amendments_contract_idx on public.contract_amendments(workspace_id, contract_id, amendment_number desc);
create index contract_documents_contract_idx on public.contract_documents(workspace_id, contract_id);
create index contract_events_contract_idx on public.contract_events(workspace_id, contract_id, event_on desc);

create or replace function private.guard_contract_delete()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if old.signed_on is not null or old.status not in ('draft','review') then
    raise exception 'Only unsigned draft/review contracts may be physically deleted';
  end if;
  return old;
end;
$$;
create trigger contracts_delete_guard before delete on public.contracts
for each row execute function private.guard_contract_delete();
create trigger contracts_touch_updated_at before update on public.contracts
for each row execute function private.set_updated_at();
create trigger contract_obligations_touch_updated_at before update on public.contract_obligations
for each row execute function private.set_updated_at();

create or replace function private.reject_contract_history_mutation()
returns trigger language plpgsql set search_path = ''
as $$
begin
  raise exception 'Contract history is append-only';
end;
$$;
create trigger contract_amendments_immutable before update or delete on public.contract_amendments
for each row execute function private.reject_contract_history_mutation();
create trigger contract_events_immutable before update or delete on public.contract_events
for each row execute function private.reject_contract_history_mutation();

insert into public.permissions(key, description) values
  ('contracts.read','Consultar contratos, partes, obrigações e documentos'),
  ('contracts.write','Criar e administrar contratos, partes, obrigações e documentos')
on conflict (key) do update set description = excluded.description;
insert into public.role_permissions(role_id, permission_key)
select r.id, p.key from public.roles r cross join public.permissions p
where p.key in ('contracts.read','contracts.write')
and ((r.id in ('owner','admin','editor')) or (r.id = 'viewer' and p.key = 'contracts.read'))
on conflict do nothing;

do $$
declare t text;
begin
  foreach t in array array['contracts','contract_parties','contract_obligations','contract_amendments','contract_documents','contract_events'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select to authenticated using (private.has_workspace_permission(workspace_id, ''contracts.read''))', t || '_read', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (private.has_workspace_permission(workspace_id, ''contracts.write'') and created_by = (select auth.uid()))', t || '_insert', t);
    if t in ('contracts','contract_parties','contract_obligations') then
      execute format('create policy %I on public.%I for update to authenticated using (private.has_workspace_permission(workspace_id, ''contracts.write'')) with check (private.has_workspace_permission(workspace_id, ''contracts.write''))', t || '_update', t);
      execute format('create policy %I on public.%I for delete to authenticated using (private.has_workspace_permission(workspace_id, ''contracts.write''))', t || '_delete', t);
      execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    else
      execute format('grant select, insert on public.%I to authenticated', t);
    end if;
  end loop;
end $$;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('contract-documents','contract-documents',false,20971520,array['application/pdf','image/jpeg','image/png','image/webp'])
on conflict (id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
create policy contract_documents_storage_read on storage.objects for select to authenticated using (
  bucket_id='contract-documents' and private.has_workspace_permission(((storage.foldername(name))[1])::uuid,'contracts.read')
);
create policy contract_documents_storage_insert on storage.objects for insert to authenticated with check (
  bucket_id='contract-documents' and private.has_workspace_permission(((storage.foldername(name))[1])::uuid,'contracts.write')
  and (storage.foldername(name))[2]=(select auth.uid())::text
);
create policy contract_documents_storage_update on storage.objects for update to authenticated using (
  bucket_id='contract-documents' and private.has_workspace_permission(((storage.foldername(name))[1])::uuid,'contracts.write')
  and (storage.foldername(name))[2]=(select auth.uid())::text
) with check (
  bucket_id='contract-documents' and private.has_workspace_permission(((storage.foldername(name))[1])::uuid,'contracts.write')
  and (storage.foldername(name))[2]=(select auth.uid())::text
);
create policy contract_documents_storage_delete on storage.objects for delete to authenticated using (
  bucket_id='contract-documents' and private.has_workspace_permission(((storage.foldername(name))[1])::uuid,'contracts.write')
  and (storage.foldername(name))[2]=(select auth.uid())::text
);
commit;
