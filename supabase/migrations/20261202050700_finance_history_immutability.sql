-- Preserve financial history: posted movements are immutable; contract/loan cancellation
-- cancels only future open schedules, never deletes payment history.

revoke update (account_kind,origin) on public.finance_accounts from authenticated;
revoke update (category_kind) on public.finance_categories from authenticated;
revoke update (total_cents,installment_count,purchase_on,status) on public.finance_card_purchases from authenticated;
grant update (description,merchant_name) on public.finance_card_purchases to authenticated;

revoke update on public.finance_loan_installments from authenticated;

revoke update (total_cents,down_payment_cents,installment_count,interest_percent,fine_percent,correction_index,signed_on,buyer_name,buyer_document,title,contact_id)
  on public.finance_sales_contracts from authenticated;
grant update (status,terms,notes) on public.finance_sales_contracts to authenticated;

revoke update (direction,contact_id,counterparty_name,title,principal_cents,contract_date,first_due_on,installment_count,interest_percent,correction_index)
  on public.finance_loans from authenticated;
grant update (status,terms,notes) on public.finance_loans to authenticated;

revoke update (expected_cents,source_id,contract_id,installment_number,category_id,contact_id)
  on public.finance_receivables from authenticated;
grant update (title,due_on,status,notes) on public.finance_receivables to authenticated;

revoke update (expected_cents,source_id,category_id,contact_id)
  on public.finance_obligations from authenticated;
grant update (title,due_on,status,notes) on public.finance_obligations to authenticated;

create or replace function private.guard_finance_movement_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.status in ('posted','settled','reconciled')
    and (to_jsonb(new) - array['updated_at','updated_by','notes'])
      is distinct from (to_jsonb(old) - array['updated_at','updated_by','notes']) then
    raise exception 'Posted financial movements are immutable. Record a compensating movement for corrections.';
  end if;
  return new;
end;
$$;
create trigger finance_movements_immutable
before update on public.finance_movements
for each row execute function private.guard_finance_movement_update();
revoke all on function private.guard_finance_movement_update() from public,anon,authenticated;

create or replace function private.cancel_finance_schedule_children()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_table_name='finance_sales_contracts' and new.status='cancelled' and old.status<>'cancelled' then
    update public.finance_receivables set status='cancelled'
    where workspace_id=new.workspace_id and contract_id=new.id and status='scheduled';
  elsif tg_table_name='finance_loans' and new.status='cancelled' and old.status<>'cancelled' then
    update public.finance_loan_installments set status='cancelled'
    where workspace_id=new.workspace_id and loan_id=new.id and status='scheduled';
  end if;
  return new;
end;
$$;
create trigger finance_sales_contracts_cancel_schedule
after update of status on public.finance_sales_contracts
for each row execute function private.cancel_finance_schedule_children();
create trigger finance_loans_cancel_schedule
after update of status on public.finance_loans
for each row execute function private.cancel_finance_schedule_children();
revoke all on function private.cancel_finance_schedule_children() from public,anon,authenticated;

create or replace function private.audit_finance_entity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare v_workspace_id uuid; v_id text; v_before jsonb; v_after jsonb; v_actor uuid;
begin
  v_workspace_id := case when tg_op='DELETE' then old.workspace_id else new.workspace_id end;
  v_id := case when tg_op='DELETE' then old.id::text else new.id::text end;
  v_actor := (select auth.uid());
  if tg_op in ('UPDATE','DELETE') then
    v_before := to_jsonb(old) - array['notes','details','terms','buyer_document','metadata','source_label','destination_label'];
  end if;
  if tg_op in ('INSERT','UPDATE') then
    v_after := to_jsonb(new) - array['notes','details','terms','buyer_document','metadata','source_label','destination_label'];
  end if;
  insert into public.audit_logs(workspace_id,actor_id,action,resource_type,resource_id,before_data,after_data,metadata)
  values(v_workspace_id,v_actor,'finance.'||tg_table_name||'.'||lower(tg_op),tg_table_name,v_id,v_before,v_after,
    jsonb_build_object('source','database_trigger'));
  if tg_op='DELETE' then return old; end if;
  return new;
end;
$$;

create trigger finance_revenue_sources_audit after insert or update on public.finance_revenue_sources
for each row execute function private.audit_finance_entity();
create trigger finance_sales_contracts_audit after insert or update on public.finance_sales_contracts
for each row execute function private.audit_finance_entity();
create trigger finance_receivables_audit after insert or update on public.finance_receivables
for each row execute function private.audit_finance_entity();
create trigger finance_expense_sources_audit after insert or update on public.finance_expense_sources
for each row execute function private.audit_finance_entity();
create trigger finance_obligations_audit after insert or update on public.finance_obligations
for each row execute function private.audit_finance_entity();
create trigger finance_loans_audit after insert or update on public.finance_loans
for each row execute function private.audit_finance_entity();
create trigger finance_card_invoices_audit after insert or update on public.finance_card_invoices
for each row execute function private.audit_finance_entity();
create trigger finance_card_purchases_audit after insert or update on public.finance_card_purchases
for each row execute function private.audit_finance_entity();

revoke all on function private.audit_finance_entity() from public,anon,authenticated;
