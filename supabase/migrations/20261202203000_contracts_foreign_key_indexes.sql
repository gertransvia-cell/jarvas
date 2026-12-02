begin;

-- Cover contract-module foreign keys that are not already served by a left-prefix index.
-- These indexes keep deletes/updates of referenced records and workspace-scoped joins efficient.
create index if not exists contract_amendments_created_by_idx
  on public.contract_amendments (created_by);

create index if not exists contract_documents_workspace_contract_amendment_idx
  on public.contract_documents (workspace_id, contract_id, amendment_id);
create index if not exists contract_documents_workspace_amendment_idx
  on public.contract_documents (workspace_id, amendment_id);
create index if not exists contract_documents_created_by_idx
  on public.contract_documents (created_by);

create index if not exists contract_events_created_by_idx
  on public.contract_events (created_by);

create index if not exists contract_obligations_completed_by_idx
  on public.contract_obligations (completed_by);
create index if not exists contract_obligations_created_by_idx
  on public.contract_obligations (created_by);
create index if not exists contract_obligations_responsible_user_idx
  on public.contract_obligations (responsible_user_id);
create index if not exists contract_obligations_updated_by_idx
  on public.contract_obligations (updated_by);
create index if not exists contract_obligations_workspace_contract_idx
  on public.contract_obligations (workspace_id, contract_id);

create index if not exists contract_parties_created_by_idx
  on public.contract_parties (created_by);

create index if not exists contracts_created_by_idx
  on public.contracts (created_by);
create index if not exists contracts_responsible_user_idx
  on public.contracts (responsible_user_id);
create index if not exists contracts_updated_by_idx
  on public.contracts (updated_by);
create index if not exists contracts_workspace_finance_sales_contract_idx
  on public.contracts (workspace_id, finance_sales_contract_id);

commit;
