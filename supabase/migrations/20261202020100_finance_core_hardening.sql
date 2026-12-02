-- Finance core hardening: enforce counterparty traceability, minimize permissive policies,
-- index all foreign-key paths and expose a read-only balance projection.

create unique index contacts_workspace_id_id_idx on public.contacts(workspace_id,id);

alter table public.finance_movements
  add column source_contact_id uuid,
  add column destination_contact_id uuid;

alter table public.finance_movements
  add constraint finance_movements_source_contact_fk
    foreign key (workspace_id,source_contact_id) references public.contacts(workspace_id,id) on delete restrict,
  add constraint finance_movements_destination_contact_fk
    foreign key (workspace_id,destination_contact_id) references public.contacts(workspace_id,id) on delete restrict,
  add constraint finance_movements_counterparty_ck check (
    (movement_type not in ('income','loan_disbursement') or length(trim(source_label)) > 0 or source_contact_id is not null)
    and (movement_type not in ('expense','card_purchase','loan_repayment') or length(trim(destination_label)) > 0 or destination_contact_id is not null)
  );

create index finance_movements_source_contact_idx on public.finance_movements(workspace_id,source_contact_id) where source_contact_id is not null;
create index finance_movements_destination_contact_idx on public.finance_movements(workspace_id,destination_contact_id) where destination_contact_id is not null;

drop policy if exists finance_accounts_write on public.finance_accounts;
create policy finance_accounts_write on public.finance_accounts for insert to authenticated
with check (
  private.has_workspace_permission(workspace_id,'finance.write')
  and created_by = (select auth.uid())
  and origin = 'manual'
);

drop policy if exists finance_movement_allocations_write on public.finance_movement_allocations;
create policy finance_movement_allocations_insert on public.finance_movement_allocations for insert to authenticated
with check (
  private.has_workspace_permission(workspace_id,'finance.write')
  and exists (
    select 1 from public.finance_movements m
    where m.workspace_id = finance_movement_allocations.workspace_id
      and m.id = finance_movement_allocations.movement_id
  )
);
create policy finance_movement_allocations_delete on public.finance_movement_allocations for delete to authenticated
using (private.has_workspace_permission(workspace_id,'finance.write'));

create policy finance_account_snapshots_manual_insert on public.finance_account_snapshots for insert to authenticated
with check (
  private.has_workspace_permission(workspace_id,'finance.write')
  and snapshot_source = 'manual'
  and created_by = (select auth.uid())
  and provider_account_id is null
);
grant insert on public.finance_account_snapshots to authenticated;

create index finance_accounts_created_by_idx on public.finance_accounts(created_by);
create index finance_accounts_updated_by_idx on public.finance_accounts(updated_by) where updated_by is not null;
create index finance_cards_created_by_idx on public.finance_cards(created_by);
create index finance_cards_updated_by_idx on public.finance_cards(updated_by) where updated_by is not null;
create index finance_cards_payment_account_idx on public.finance_cards(workspace_id,payment_account_id) where payment_account_id is not null;
create index finance_categories_created_by_idx on public.finance_categories(created_by);
create index finance_categories_parent_idx on public.finance_categories(workspace_id,parent_id) where parent_id is not null;
create index finance_account_snapshots_created_by_idx on public.finance_account_snapshots(created_by) where created_by is not null;
create index finance_account_snapshots_provider_account_idx on public.finance_account_snapshots(workspace_id,provider_account_id) where provider_account_id is not null;
create index finance_provider_items_created_by_idx on public.finance_provider_items(created_by);
create index finance_movements_created_by_idx on public.finance_movements(created_by);
create index finance_movements_updated_by_idx on public.finance_movements(updated_by) where updated_by is not null;
create index finance_movements_category_idx on public.finance_movements(workspace_id,category_id) where category_id is not null;
create index finance_movement_allocations_category_idx on public.finance_movement_allocations(workspace_id,category_id);
create index finance_reconciliations_matched_by_idx on public.finance_reconciliations(matched_by);

create or replace function private.validate_finance_movement_accounts()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_source_kind text;
  v_destination_kind text;
  v_category_kind text;
begin
  if new.source_account_id is not null then
    select account_kind into v_source_kind from public.finance_accounts
    where workspace_id = new.workspace_id and id = new.source_account_id;
  end if;
  if new.destination_account_id is not null then
    select account_kind into v_destination_kind from public.finance_accounts
    where workspace_id = new.workspace_id and id = new.destination_account_id;
  end if;
  if new.movement_type = 'card_purchase' and v_source_kind is distinct from 'credit_card' then
    raise exception 'A card purchase must originate from a credit card account';
  end if;
  if new.movement_type = 'card_payment' and (v_source_kind = 'credit_card' or v_destination_kind is distinct from 'credit_card') then
    raise exception 'A card payment must move from a bank or wallet account to a credit card account';
  end if;
  if new.movement_type = 'transfer' and (v_source_kind = 'credit_card' or v_destination_kind = 'credit_card') then
    raise exception 'Credit card movements must use card purchase or card payment types';
  end if;
  if new.category_id is not null then
    select category_kind into v_category_kind from public.finance_categories
    where workspace_id = new.workspace_id and id = new.category_id;
    if new.movement_type in ('income','loan_disbursement') and v_category_kind is distinct from 'income' then
      raise exception 'Income movements require an income category';
    end if;
    if new.movement_type in ('expense','card_purchase','loan_repayment') and v_category_kind is distinct from 'expense' then
      raise exception 'Expense movements require an expense category';
    end if;
    if new.movement_type in ('transfer','card_payment') then
      raise exception 'Transfers and card invoice settlements cannot carry an income or expense category';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.validate_finance_movement_accounts() from public,anon,authenticated;

create or replace view public.finance_account_balances
with (security_invoker = true)
as
select
  a.workspace_id,
  a.id as account_id,
  a.account_kind,
  a.name,
  a.currency_code,
  a.opening_balance_cents
    + coalesce(sum(
      case
        when a.account_kind = 'credit_card' and m.movement_type = 'card_purchase'
          and m.source_account_id = a.id then m.amount_cents
        when a.account_kind = 'credit_card' and m.movement_type = 'card_payment'
          and m.destination_account_id = a.id then -m.amount_cents
        when a.account_kind <> 'credit_card' and m.destination_account_id = a.id
          and m.movement_type in ('income','transfer','loan_disbursement','adjustment') then m.amount_cents
        when a.account_kind <> 'credit_card' and m.source_account_id = a.id
          and m.movement_type in ('expense','transfer','card_payment','loan_repayment','adjustment') then -m.amount_cents
        else 0
      end
    ),0)::bigint as ledger_balance_cents,
  max(m.occurred_at) filter (where m.id is not null) as last_movement_at
from public.finance_accounts a
left join public.finance_movements m
  on m.workspace_id = a.workspace_id
  and (m.source_account_id = a.id or m.destination_account_id = a.id)
  and m.status in ('posted','settled','reconciled')
group by a.workspace_id,a.id,a.account_kind,a.name,a.currency_code,a.opening_balance_cents;

grant select on public.finance_account_balances to authenticated;
comment on view public.finance_account_balances is 'Security-invoker balance projection. Card purchases increase card debt; paying a card invoice reduces it without duplicating expense.';
