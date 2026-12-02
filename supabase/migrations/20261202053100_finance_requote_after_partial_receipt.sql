create or replace function public.finance_adjust_receivable(
  p_workspace_id uuid,p_receivable_id uuid,p_adjustment jsonb,p_reason text default ''
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare v_receivable public.finance_receivables%rowtype; v_principal_paid bigint; v_cash_received_prior bigint;
  v_interest bigint; v_fine bigint; v_correction bigint; v_original bigint; v_agreed bigint;
  v_allowed_charges bigint; v_discount bigint; v_waived_new bigint;
begin
  if not private.has_workspace_permission(p_workspace_id,'finance.write') then raise exception 'Not authorized'; end if;
  select * into v_receivable from public.finance_receivables where workspace_id=p_workspace_id and id=p_receivable_id for update;
  if not found or v_receivable.status='cancelled' then raise exception 'Receivable is unavailable'; end if;
  select coalesce(sum(principal_cents),0),coalesce(sum(amount_cents),0)
    into v_principal_paid,v_cash_received_prior
  from public.finance_receipt_events where workspace_id=p_workspace_id and receivable_id=p_receivable_id;
  v_original:=greatest(v_receivable.expected_cents-v_principal_paid-v_receivable.waived_principal_cents,0);
  v_interest:=coalesce(nullif(p_adjustment->>'interestCents','')::bigint,0);
  v_fine:=coalesce(nullif(p_adjustment->>'fineCents','')::bigint,0);
  v_correction:=greatest(coalesce(nullif(p_adjustment->>'correctionCents','')::bigint,0),0);
  v_agreed:=coalesce(nullif(p_adjustment->>'agreed','')::bigint,v_original+v_interest+v_fine+v_correction);
  if v_original<=0 or v_agreed<=0 or v_interest<0 or v_fine<0 or v_correction<0
    or v_agreed>v_original+v_interest+v_fine+v_correction then
    raise exception 'Invalid agreed amount for receivable adjustment';
  end if;
  v_allowed_charges:=greatest(least(v_agreed-v_original,v_interest+v_fine+v_correction),0);
  v_discount:=v_interest+v_fine+v_correction-v_allowed_charges;
  v_discount:=least(v_discount,v_correction); v_correction:=v_correction-v_discount;
  v_discount:=v_interest+v_fine+v_correction-v_allowed_charges;
  v_discount:=least(v_discount,v_fine); v_fine:=v_fine-v_discount;
  v_discount:=v_interest+v_fine+v_correction-v_allowed_charges;
  v_discount:=least(v_discount,v_interest); v_interest:=v_interest-v_discount;
  v_waived_new:=greatest(v_original-v_agreed,0);
  p_adjustment:=jsonb_set(p_adjustment,'{original}',to_jsonb(v_original-v_waived_new),true);
  p_adjustment:=jsonb_set(p_adjustment,'{interestCents}',to_jsonb(v_interest),true);
  p_adjustment:=jsonb_set(p_adjustment,'{fineCents}',to_jsonb(v_fine),true);
  p_adjustment:=jsonb_set(p_adjustment,'{correctionCents}',to_jsonb(v_correction),true);
  p_adjustment:=jsonb_set(p_adjustment,'{waivedPrincipalCents}',to_jsonb(v_receivable.waived_principal_cents+v_waived_new),true);
  p_adjustment:=jsonb_set(p_adjustment,'{agreed}',to_jsonb(v_cash_received_prior+v_agreed),true);
  update public.finance_receivables set adjustment=p_adjustment,
    waived_principal_cents=waived_principal_cents+v_waived_new,updated_by=(select auth.uid())
  where workspace_id=p_workspace_id and id=p_receivable_id;
  insert into public.finance_receivable_adjustments(workspace_id,receivable_id,adjustment,reason,created_by)
  values(p_workspace_id,p_receivable_id,p_adjustment,coalesce(p_reason,''),(select auth.uid()));
  return p_receivable_id;
end;
$$;
revoke all on function public.finance_adjust_receivable(uuid,uuid,jsonb,text) from public,anon;
grant execute on function public.finance_adjust_receivable(uuid,uuid,jsonb,text) to authenticated;
