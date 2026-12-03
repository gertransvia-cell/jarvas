begin;

create table public.cloud_vaults (
  owner_id uuid primary key references public.profiles(id) on delete cascade,
  config jsonb not null check (jsonb_typeof(config)='object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.cloud_folders (
  id uuid primary key,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  parent_id uuid,
  name_enc text not null,
  name_iv_b64 text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(owner_id,id),
  foreign key(owner_id,parent_id) references public.cloud_folders(owner_id,id) on delete cascade
);

create table public.cloud_files (
  id uuid primary key,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  folder_id uuid,
  name_enc text not null,
  name_iv_b64 text not null,
  mime_type_enc text not null,
  mime_type_iv_b64 text not null,
  size_bytes bigint not null check(size_bytes between 0 and 52428800),
  blob_id uuid not null,
  encrypted_key_wrapped jsonb not null check(jsonb_typeof(encrypted_key_wrapped)='object'),
  remote_path text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(owner_id,id),
  unique(owner_id,remote_path),
  check(blob_id=id),
  check(remote_path=owner_id::text || '/cloud/' || id::text || '.enc'),
  foreign key(owner_id,folder_id) references public.cloud_folders(owner_id,id) on delete set null (folder_id)
);

create index cloud_folders_owner_parent_idx on public.cloud_folders(owner_id,parent_id);
create index cloud_files_owner_folder_idx on public.cloud_files(owner_id,folder_id,created_at desc);

alter table public.cloud_vaults enable row level security;
alter table public.cloud_folders enable row level security;
alter table public.cloud_files enable row level security;

create policy cloud_vaults_owner_all on public.cloud_vaults
  for all to authenticated using(owner_id=(select auth.uid()))
  with check(owner_id=(select auth.uid()));
create policy cloud_folders_owner_all on public.cloud_folders
  for all to authenticated using(owner_id=(select auth.uid()))
  with check(owner_id=(select auth.uid()));
create policy cloud_files_owner_all on public.cloud_files
  for all to authenticated using(owner_id=(select auth.uid()))
  with check(owner_id=(select auth.uid()));

grant select,insert,update,delete on public.cloud_vaults to authenticated;
grant select,insert,update,delete on public.cloud_folders to authenticated;
grant select,insert,update,delete on public.cloud_files to authenticated;

create trigger cloud_vaults_touch_updated_at before update on public.cloud_vaults
for each row execute function private.set_updated_at();
create trigger cloud_folders_touch_updated_at before update on public.cloud_folders
for each row execute function private.set_updated_at();
create trigger cloud_files_touch_updated_at before update on public.cloud_files
for each row execute function private.set_updated_at();

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('cloud-docs','cloud-docs',false,52428828,array['application/octet-stream'])
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;

create policy cloud_docs_owner_read on storage.objects for select to authenticated
  using(bucket_id='cloud-docs' and (storage.foldername(name))[1]=(select auth.uid())::text);
create policy cloud_docs_owner_insert on storage.objects for insert to authenticated
  with check(bucket_id='cloud-docs' and (storage.foldername(name))[1]=(select auth.uid())::text);
create policy cloud_docs_owner_update on storage.objects for update to authenticated
  using(bucket_id='cloud-docs' and (storage.foldername(name))[1]=(select auth.uid())::text)
  with check(bucket_id='cloud-docs' and (storage.foldername(name))[1]=(select auth.uid())::text);
create policy cloud_docs_owner_delete on storage.objects for delete to authenticated
  using(bucket_id='cloud-docs' and (storage.foldername(name))[1]=(select auth.uid())::text);

commit;
