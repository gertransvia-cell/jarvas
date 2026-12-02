alter function public.finance_record_adjusted_receipt(uuid,uuid,uuid,bigint,timestamptz,uuid,text,text) security definer;
revoke all on function public.finance_record_adjusted_receipt(uuid,uuid,uuid,bigint,timestamptz,uuid,text,text) from public,anon;
grant execute on function public.finance_record_adjusted_receipt(uuid,uuid,uuid,bigint,timestamptz,uuid,text,text) to authenticated;

create index finance_receivable_adjustments_created_by_idx on public.finance_receivable_adjustments(created_by);
create index finance_files_created_by_idx on public.finance_files(created_by);

create trigger finance_receivable_adjustments_audit
after insert on public.finance_receivable_adjustments
for each row execute function private.audit_finance_entity();
create trigger finance_files_audit
after insert on public.finance_files
for each row execute function private.audit_finance_entity();
