create index contacts_created_by_idx on public.contacts(created_by);
create index contacts_updated_by_idx on public.contacts(updated_by) where updated_by is not null;
