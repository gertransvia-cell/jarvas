begin;

-- One primary contracting/contracted party per contract; witnesses and guarantors remain multi-valued.
create unique index contract_parties_primary_role_uq
  on public.contract_parties(workspace_id, contract_id, party_role)
  where party_role in ('contracting_party','contracted_party');

-- An amendment document must belong to the same contract, not merely the same workspace.
alter table public.contract_amendments
  add constraint contract_amendments_workspace_contract_id_uq
  unique (workspace_id, contract_id, id);
alter table public.contract_documents
  add constraint contract_documents_amendment_same_contract_fk
  foreign key (workspace_id, contract_id, amendment_id)
  references public.contract_amendments(workspace_id, contract_id, id)
  on delete restrict;

-- Contract creation/status changes write their audit event in the same database transaction.
create or replace function private.write_contract_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_type text;
  v_summary text;
begin
  if tg_op = 'INSERT' then
    v_type := 'created';
    v_summary := 'Contrato cadastrado';
  elsif old.status is distinct from new.status then
    v_type := 'status_changed';
    v_summary := 'Status alterado de ' || old.status || ' para ' || new.status;
  else
    v_type := 'updated';
    v_summary := 'Dados do contrato atualizados';
  end if;

  insert into public.contract_events(workspace_id, contract_id, event_type, summary, payload, created_by)
  values (
    new.workspace_id,
    new.id,
    v_type,
    v_summary,
    case when tg_op = 'INSERT' then jsonb_build_object('status', new.status)
         else jsonb_build_object('from', old.status, 'to', new.status) end,
    coalesce(new.updated_by, new.created_by)
  );
  return new;
end;
$$;

create trigger contracts_event_after_insert
  after insert on public.contracts
  for each row execute function private.write_contract_event();
create trigger contracts_event_after_update
  after update on public.contracts
  for each row when (old.* is distinct from new.*)
  execute function private.write_contract_event();


create or replace function private.sync_contract_lifecycle_dates()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'active' and new.signed_on is null then
    raise exception 'Active contracts require a signature date';
  end if;
  if new.status = 'terminated' and (new.terminated_on is null or length(btrim(new.termination_reason)) = 0) then
    raise exception 'Termination requires date and reason';
  end if;
  if new.status = 'archived' then
    new.archived_at := coalesce(new.archived_at, now());
  else
    new.archived_at := null;
  end if;
  return new;
end;
$$;

create trigger contracts_sync_lifecycle_dates
  before insert or update on public.contracts
  for each row execute function private.sync_contract_lifecycle_dates();

-- Audit events are emitted by database triggers so the domain change and history row
-- commit or roll back together. Clients must not forge detached timeline entries.
drop policy contract_events_insert on public.contract_events;
revoke insert, update, delete on public.contract_events from authenticated;
grant select on public.contract_events to authenticated;
create or replace function private.audit_contract_child_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_contract_id uuid;
  v_workspace_id uuid;
  v_actor uuid;
  v_summary text;
  v_type text;
begin
  if tg_op = 'DELETE' then
    raise exception 'Contract child records are not physically deleted';
  end if;
  v_contract_id := new.contract_id;
  v_workspace_id := new.workspace_id;
  if tg_table_name = 'contract_obligations' then
    v_actor := coalesce(new.updated_by, new.created_by);
  else
    v_actor := new.created_by;
  end if;
  if tg_table_name = 'contract_parties' then
    v_type := 'updated';
    v_summary := 'Parte adicionada: ' || new.display_name;
  elsif tg_table_name = 'contract_obligations' then
    if tg_op = 'INSERT' then
      v_type := case when new.status = 'completed' then 'obligation_completed' else 'updated' end;
      v_summary := 'Obrigação adicionada: ' || new.title;
    elsif old.status is distinct from new.status then
      v_type := case when new.status = 'completed' then 'obligation_completed' else 'updated' end;
      v_summary := 'Obrigação atualizada: ' || new.title || ' · ' || new.status;
    else
      return new;
    end if;
  elsif tg_table_name = 'contract_documents' then
    v_type := 'document_added';
    v_summary := 'Documento anexado: ' || new.original_name;
  else
    return new;
  end if;
  insert into public.contract_events(workspace_id,contract_id,event_type,summary,payload,created_by)
  values (v_workspace_id,v_contract_id,v_type,v_summary,
    jsonb_build_object('source_table',tg_table_name,'source_id',new.id),v_actor);
  return new;
end;
$$;

create trigger contract_parties_audit_after_insert
  after insert on public.contract_parties
  for each row execute function private.audit_contract_child_change();
create trigger contract_obligations_audit_after_insert
  after insert on public.contract_obligations
  for each row execute function private.audit_contract_child_change();
create trigger contract_obligations_audit_after_update
  after update on public.contract_obligations
  for each row when (old.status is distinct from new.status)
  execute function private.audit_contract_child_change();
create trigger contract_documents_audit_after_insert
  after insert on public.contract_documents
  for each row execute function private.audit_contract_child_change();

-- These SECURITY DEFINER routines are trigger-only, never RPC entry points.
revoke all on function private.write_contract_event() from public, anon, authenticated;
revoke all on function private.audit_contract_child_change() from public, anon, authenticated;

commit;
