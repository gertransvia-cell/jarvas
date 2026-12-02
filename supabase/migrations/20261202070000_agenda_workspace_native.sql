-- JARVAS Agenda: native workspace-scoped agenda, notes and tool state.
ALTER TABLE public.contacts ADD CONSTRAINT contacts_id_workspace_key UNIQUE (id, workspace_id);

CREATE TABLE public.agenda_records (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
 created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 kind text NOT NULL CHECK (kind IN ('birthday','work','appointment','event','tasks','shopping')),
 title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 200),
 start_date date NOT NULL,
 time text NOT NULL DEFAULT '' CHECK (time = '' OR time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
 description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 2000),
 recurrence text NOT NULL DEFAULT 'none' CHECK (recurrence IN ('none','daily','weekly','monthly','yearly','12x36','custom')),
 favorite boolean NOT NULL DEFAULT false,
 reminder boolean NOT NULL DEFAULT true,
 work_details jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(work_details) = 'object'),
 items jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(items) = 'array'),
 contact_id uuid,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 archived_at timestamptz,
 UNIQUE (id, workspace_id),
 CONSTRAINT agenda_records_contact_workspace_fkey FOREIGN KEY (contact_id, workspace_id)
  REFERENCES public.contacts(id, workspace_id) ON DELETE SET NULL (contact_id)
);
CREATE INDEX agenda_records_workspace_date_idx ON public.agenda_records(workspace_id, start_date) WHERE archived_at IS NULL;
CREATE INDEX agenda_records_owner_date_idx ON public.agenda_records(workspace_id, created_by, start_date) WHERE archived_at IS NULL;
CREATE INDEX agenda_records_contact_idx ON public.agenda_records(workspace_id, contact_id) WHERE contact_id IS NOT NULL;
ALTER TABLE public.agenda_records ENABLE ROW LEVEL SECURITY;
CREATE POLICY agenda_records_select_own ON public.agenda_records FOR SELECT TO authenticated USING (private.has_workspace_permission(workspace_id, 'agenda.read') AND created_by = (SELECT auth.uid()));
CREATE POLICY agenda_records_insert_own ON public.agenda_records FOR INSERT TO authenticated WITH CHECK (private.has_workspace_permission(workspace_id, 'agenda.write') AND created_by = (SELECT auth.uid()));
CREATE POLICY agenda_records_update_own ON public.agenda_records FOR UPDATE TO authenticated USING (private.has_workspace_permission(workspace_id, 'agenda.write') AND created_by = (SELECT auth.uid())) WITH CHECK (private.has_workspace_permission(workspace_id, 'agenda.write') AND created_by = (SELECT auth.uid()));
CREATE POLICY agenda_records_delete_own ON public.agenda_records FOR DELETE TO authenticated USING (private.has_workspace_permission(workspace_id, 'agenda.write') AND created_by = (SELECT auth.uid()));
GRANT SELECT, INSERT, UPDATE, DELETE ON public.agenda_records TO authenticated;

CREATE TABLE public.agenda_checks (
 workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
 record_id uuid NOT NULL,
 occurrence_date date NOT NULL,
 item_key uuid NOT NULL,
 done boolean NOT NULL DEFAULT false,
 created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (record_id, occurrence_date, item_key),
 FOREIGN KEY (record_id, workspace_id) REFERENCES public.agenda_records(id, workspace_id) ON DELETE CASCADE
);
CREATE INDEX agenda_checks_workspace_date_idx ON public.agenda_checks(workspace_id, occurrence_date);
ALTER TABLE public.agenda_checks ENABLE ROW LEVEL SECURITY;
CREATE POLICY agenda_checks_select_own ON public.agenda_checks FOR SELECT TO authenticated USING (private.has_workspace_permission(workspace_id, 'agenda.read') AND created_by = (SELECT auth.uid()));
CREATE POLICY agenda_checks_insert_own ON public.agenda_checks FOR INSERT TO authenticated WITH CHECK (private.has_workspace_permission(workspace_id, 'agenda.write') AND created_by = (SELECT auth.uid()) AND EXISTS (SELECT 1 FROM public.agenda_records r WHERE r.id = record_id AND r.workspace_id = workspace_id AND r.created_by = (SELECT auth.uid())));
CREATE POLICY agenda_checks_update_own ON public.agenda_checks FOR UPDATE TO authenticated USING (private.has_workspace_permission(workspace_id, 'agenda.write') AND created_by = (SELECT auth.uid())) WITH CHECK (private.has_workspace_permission(workspace_id, 'agenda.write') AND created_by = (SELECT auth.uid()));
CREATE POLICY agenda_checks_delete_own ON public.agenda_checks FOR DELETE TO authenticated USING (private.has_workspace_permission(workspace_id, 'agenda.write') AND created_by = (SELECT auth.uid()));
GRANT SELECT, INSERT, UPDATE, DELETE ON public.agenda_checks TO authenticated;

CREATE TABLE public.agenda_notes (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
 created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 200),
 content text NOT NULL DEFAULT '' CHECK (char_length(content) <= 20000),
 pinned boolean NOT NULL DEFAULT false,
 archived boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX agenda_notes_owner_updated_idx ON public.agenda_notes(workspace_id, created_by, pinned DESC, updated_at DESC);
ALTER TABLE public.agenda_notes ENABLE ROW LEVEL SECURITY;
CREATE POLICY agenda_notes_select_own ON public.agenda_notes FOR SELECT TO authenticated USING (private.has_workspace_permission(workspace_id, 'agenda.read') AND created_by = (SELECT auth.uid()));
CREATE POLICY agenda_notes_insert_own ON public.agenda_notes FOR INSERT TO authenticated WITH CHECK (private.has_workspace_permission(workspace_id, 'agenda.write') AND created_by = (SELECT auth.uid()));
CREATE POLICY agenda_notes_update_own ON public.agenda_notes FOR UPDATE TO authenticated USING (private.has_workspace_permission(workspace_id, 'agenda.write') AND created_by = (SELECT auth.uid())) WITH CHECK (private.has_workspace_permission(workspace_id, 'agenda.write') AND created_by = (SELECT auth.uid()));
CREATE POLICY agenda_notes_delete_own ON public.agenda_notes FOR DELETE TO authenticated USING (private.has_workspace_permission(workspace_id, 'agenda.write') AND created_by = (SELECT auth.uid()));
GRANT SELECT, INSERT, UPDATE, DELETE ON public.agenda_notes TO authenticated;

CREATE TABLE public.agenda_tool_state (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 tool_key text NOT NULL CHECK (tool_key IN ('clock_alarms','calculator_history','clock_preferences')),
 payload jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(payload) = 'object'),
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE (workspace_id, user_id, tool_key)
);
CREATE INDEX agenda_tool_state_owner_idx ON public.agenda_tool_state(workspace_id, user_id);
ALTER TABLE public.agenda_tool_state ENABLE ROW LEVEL SECURITY;
CREATE POLICY agenda_tool_state_select_own ON public.agenda_tool_state FOR SELECT TO authenticated USING (private.has_workspace_permission(workspace_id, 'agenda.read') AND user_id = (SELECT auth.uid()));
CREATE POLICY agenda_tool_state_insert_own ON public.agenda_tool_state FOR INSERT TO authenticated WITH CHECK (private.has_workspace_permission(workspace_id, 'agenda.write') AND user_id = (SELECT auth.uid()));
CREATE POLICY agenda_tool_state_update_own ON public.agenda_tool_state FOR UPDATE TO authenticated USING (private.has_workspace_permission(workspace_id, 'agenda.write') AND user_id = (SELECT auth.uid())) WITH CHECK (private.has_workspace_permission(workspace_id, 'agenda.write') AND user_id = (SELECT auth.uid()));
CREATE POLICY agenda_tool_state_delete_own ON public.agenda_tool_state FOR DELETE TO authenticated USING (private.has_workspace_permission(workspace_id, 'agenda.write') AND user_id = (SELECT auth.uid()));
GRANT SELECT, INSERT, UPDATE, DELETE ON public.agenda_tool_state TO authenticated;

CREATE OR REPLACE FUNCTION private.touch_agenda_updated_at() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN NEW.updated_at := now(); RETURN NEW; END; $$;
REVOKE ALL ON FUNCTION private.touch_agenda_updated_at() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER agenda_records_touch_updated_at BEFORE UPDATE ON public.agenda_records FOR EACH ROW EXECUTE FUNCTION private.touch_agenda_updated_at();
CREATE TRIGGER agenda_notes_touch_updated_at BEFORE UPDATE ON public.agenda_notes FOR EACH ROW EXECUTE FUNCTION private.touch_agenda_updated_at();
COMMENT ON TABLE public.agenda_records IS 'Personal calendar, events, recurring work shifts, tasks and shopping lists scoped to workspace and creator.';
COMMENT ON TABLE public.agenda_checks IS 'Per-occurrence checklist state for agenda tasks and shopping lists.';
COMMENT ON TABLE public.agenda_notes IS 'Private notes for each workspace member.';
COMMENT ON TABLE public.agenda_tool_state IS 'Per-user synced alarm and calculator preferences/history.';
NOTIFY pgrst, 'reload schema';
