drop policy if exists finance_files_insert on public.finance_files;
create policy finance_files_insert on public.finance_files
for insert to authenticated with check (
  private.has_workspace_permission(workspace_id,'finance.write')
  and created_by=(select auth.uid())
  and (
    (receivable_id is not null and exists(
      select 1 from public.finance_receivables r
      where r.workspace_id=public.finance_files.workspace_id and r.id=public.finance_files.receivable_id
    ))
    or
    (contract_id is not null and exists(
      select 1 from public.finance_sales_contracts c
      where c.workspace_id=public.finance_files.workspace_id and c.id=public.finance_files.contract_id
    ))
  )
);
