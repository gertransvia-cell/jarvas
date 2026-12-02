-- Unified month-by-month cash obligations and receivable forecasts.
create or replace view public.finance_monthly_commitments
with (security_invoker = true)
as
with card_projection as (
  select workspace_id,card_id,period,projected_cents,invoice_confirmed,projection_source
  from public.finance_card_invoice_projection
  where status in ('open','closed','projected')
),
open_obligations as (
  select o.workspace_id,o.id,o.due_on,to_char(o.due_on,'YYYY-MM') as period,o.open_cents,
    l.card_id,l.linked_cents
  from public.finance_obligation_balances o
  left join public.finance_card_liability_links l
    on l.workspace_id=o.workspace_id and l.obligation_id=o.id
  where o.balance_status not in ('paid','cancelled') and o.open_cents>0
),
obligation_adjusted as (
  select o.workspace_id,o.period,
    greatest(o.open_cents-case when p.card_id is not null then least(o.open_cents,o.linked_cents) else 0 end,0)::bigint as open_cents
  from open_obligations o
  left join card_projection p on p.workspace_id=o.workspace_id and p.card_id=o.card_id and p.period=o.period
),
monthly_obligations as (
  select workspace_id,period,sum(open_cents)::bigint as obligations_cents
  from obligation_adjusted group by workspace_id,period
),
monthly_cards as (
  select workspace_id,period,sum(projected_cents)::bigint as cards_cents
  from card_projection group by workspace_id,period
),
periods as (
  select workspace_id,period from monthly_obligations
  union
  select workspace_id,period from monthly_cards
)
select p.workspace_id,p.period,
  coalesce(o.obligations_cents,0)::bigint as obligations_cents,
  coalesce(c.cards_cents,0)::bigint as cards_cents,
  (coalesce(o.obligations_cents,0)+coalesce(c.cards_cents,0))::bigint as total_commitments_cents
from periods p
left join monthly_obligations o using(workspace_id,period)
left join monthly_cards c using(workspace_id,period);

create or replace view public.finance_monthly_receivables
with (security_invoker = true)
as
select workspace_id,to_char(due_on,'YYYY-MM') as period,
  sum(expected_cents)::bigint as expected_cents,
  sum(received_cents)::bigint as received_cents,
  sum(open_cents)::bigint as open_cents,
  count(*)::bigint as receivable_count
from public.finance_receivable_balances
where balance_status <> 'cancelled'
group by workspace_id,to_char(due_on,'YYYY-MM');

grant select on public.finance_monthly_commitments,public.finance_monthly_receivables to authenticated;
comment on view public.finance_monthly_commitments is 'Combines unpaid obligations with card invoice/projection totals; only explicitly linked liabilities are subtracted to avoid double counting.';
comment on view public.finance_monthly_receivables is 'Monthly receivable forecast with expected, received and open values.';
