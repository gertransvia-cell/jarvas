alter table public.finance_accounts add column provider_account_key text;
create unique index finance_accounts_provider_key_idx
  on public.finance_accounts(workspace_id,provider_account_key)
  where provider_account_key is not null;
comment on column public.finance_accounts.provider_account_key is 'Server-managed stable mapping key for an Open Finance provider account; null for manually created accounts.';
