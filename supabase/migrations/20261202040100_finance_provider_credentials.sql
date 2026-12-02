-- Finance integration hardening and server-only provider credential storage.

alter table public.finance_cards
  drop constraint finance_cards_workspace_id_payment_account_id_fkey,
  add constraint finance_cards_payment_account_fk
    foreign key (workspace_id,payment_account_id)
    references public.finance_accounts(workspace_id,id) on delete restrict;

alter table public.finance_account_snapshots
  drop constraint finance_account_snapshots_workspace_id_provider_account_id_fkey,
  add constraint finance_account_snapshots_provider_account_fk
    foreign key (workspace_id,provider_account_id)
    references public.finance_provider_accounts(workspace_id,id) on delete restrict;

alter table public.finance_card_installments
  drop constraint finance_card_installments_workspace_id_invoice_id_fkey,
  add constraint finance_card_installments_invoice_fk
    foreign key (workspace_id,invoice_id)
    references public.finance_card_invoices(workspace_id,id) on delete restrict;

create table public.finance_provider_credentials (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  provider text not null check (provider in ('pluggy')),
  connection_slot text not null default 'primary' check (connection_slot in ('primary','secondary')),
  client_id text not null check (length(client_id) between 1 and 200),
  client_secret text not null check (length(client_secret) between 1 and 500),
  created_by uuid not null references public.profiles(id) on delete restrict,
  updated_at timestamptz not null default now(),
  unique (workspace_id,provider,connection_slot)
);

alter table public.finance_provider_credentials enable row level security;
revoke all on public.finance_provider_credentials from public,anon,authenticated;
grant all on public.finance_provider_credentials to service_role;
comment on table public.finance_provider_credentials is 'Server-only Open Finance provider credentials. Never expose through the client Data API.';
