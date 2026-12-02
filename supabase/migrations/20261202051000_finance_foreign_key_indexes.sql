-- Cover remaining finance foreign-key paths and make the credential table's client denial explicit.
create index finance_card_invoices_created_by_idx on public.finance_card_invoices(created_by);
create index finance_card_invoices_updated_by_idx on public.finance_card_invoices(updated_by) where updated_by is not null;
create index finance_card_purchases_created_by_idx on public.finance_card_purchases(created_by);
create index finance_card_purchases_updated_by_idx on public.finance_card_purchases(updated_by) where updated_by is not null;
create index finance_expense_sources_created_by_idx on public.finance_expense_sources(created_by);
create index finance_expense_sources_updated_by_idx on public.finance_expense_sources(updated_by) where updated_by is not null;
create index finance_expense_sources_category_idx on public.finance_expense_sources(workspace_id,category_id);
create index finance_expense_sources_contact_idx on public.finance_expense_sources(workspace_id,contact_id) where contact_id is not null;
create index finance_loans_created_by_idx on public.finance_loans(created_by);
create index finance_loans_updated_by_idx on public.finance_loans(updated_by) where updated_by is not null;
create index finance_loans_contact_idx on public.finance_loans(workspace_id,contact_id) where contact_id is not null;
create index finance_obligations_created_by_idx on public.finance_obligations(created_by);
create index finance_obligations_updated_by_idx on public.finance_obligations(updated_by) where updated_by is not null;
create index finance_provider_credentials_created_by_idx on public.finance_provider_credentials(created_by);
create index finance_receivables_created_by_idx on public.finance_receivables(created_by);
create index finance_receivables_updated_by_idx on public.finance_receivables(updated_by) where updated_by is not null;
create index finance_revenue_sources_created_by_idx on public.finance_revenue_sources(created_by);
create index finance_revenue_sources_updated_by_idx on public.finance_revenue_sources(updated_by) where updated_by is not null;
create index finance_revenue_sources_category_idx on public.finance_revenue_sources(workspace_id,category_id);
create index finance_revenue_sources_contact_idx on public.finance_revenue_sources(workspace_id,contact_id) where contact_id is not null;
create index finance_sales_contracts_created_by_idx on public.finance_sales_contracts(created_by);
create index finance_sales_contracts_updated_by_idx on public.finance_sales_contracts(updated_by) where updated_by is not null;
create index finance_sales_contracts_contact_idx on public.finance_sales_contracts(workspace_id,contact_id) where contact_id is not null;

create policy finance_provider_credentials_deny_client
on public.finance_provider_credentials for all to anon,authenticated
using (false) with check (false);
