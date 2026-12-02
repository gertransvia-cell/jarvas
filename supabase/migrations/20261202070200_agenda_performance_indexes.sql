CREATE INDEX IF NOT EXISTS agenda_records_created_by_idx ON public.agenda_records(created_by);
CREATE INDEX IF NOT EXISTS agenda_records_contact_workspace_idx ON public.agenda_records(contact_id, workspace_id) WHERE contact_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS agenda_checks_created_by_idx ON public.agenda_checks(created_by);
CREATE INDEX IF NOT EXISTS agenda_checks_record_workspace_idx ON public.agenda_checks(record_id, workspace_id);
CREATE INDEX IF NOT EXISTS agenda_notes_created_by_idx ON public.agenda_notes(created_by);
CREATE INDEX IF NOT EXISTS agenda_tool_state_user_idx ON public.agenda_tool_state(user_id);
