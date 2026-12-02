create trigger finance_receipt_events_audit
after insert on public.finance_receipt_events
for each row execute function private.audit_finance_entity();
create trigger finance_payment_events_audit
after insert on public.finance_payment_events
for each row execute function private.audit_finance_entity();
create trigger finance_loan_events_audit
after insert on public.finance_loan_events
for each row execute function private.audit_finance_entity();
create trigger finance_card_invoice_payments_audit
after insert on public.finance_card_invoice_payments
for each row execute function private.audit_finance_entity();
create trigger finance_reconciliations_audit
after insert or update on public.finance_reconciliations
for each row execute function private.audit_finance_entity();
create trigger finance_movement_allocations_audit
after insert or delete on public.finance_movement_allocations
for each row execute function private.audit_finance_entity();
