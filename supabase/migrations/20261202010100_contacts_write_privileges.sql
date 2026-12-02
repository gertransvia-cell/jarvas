alter table public.contacts add column legal_name text;

revoke update on public.contacts from authenticated;
grant update (
  contact_type, name, legal_name, tax_id, phone, email, website,
  category, subcategory, birthday, notes, archived_at
) on public.contacts to authenticated;

drop policy if exists contacts_update_workspace on public.contacts;
create policy contacts_update_workspace
on public.contacts for update to authenticated
using (private.has_workspace_permission(workspace_id, 'contacts.write'))
with check (private.has_workspace_permission(workspace_id, 'contacts.write'));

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
    case when tg_op in ('UPDATE', 'DELETE') then
      to_jsonb(old) - array['phone','email','tax_id','notes','website','birthday']
    else null end,
    case when tg_op in ('INSERT', 'UPDATE') then
      to_jsonb(new) - array['phone','email','tax_id','notes','website','birthday']
    else null end,
    jsonb_build_object('source', 'database_trigger')
  );

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function private.audit_contact_change() from public, anon, authenticated;
