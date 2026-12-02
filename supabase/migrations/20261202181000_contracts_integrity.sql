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
    return new;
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
create trigger contracts_event_after_status_update
  after update of status on public.contracts
  for each row when (old.status is distinct from new.status)
  execute function private.write_contract_event();

commit;
