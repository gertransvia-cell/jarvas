DROP POLICY IF EXISTS agenda_checks_insert_own ON public.agenda_checks;
CREATE POLICY agenda_checks_insert_own ON public.agenda_checks FOR INSERT TO authenticated
WITH CHECK (
  private.has_workspace_permission(workspace_id, 'agenda.write')
  AND created_by = (SELECT auth.uid())
  AND EXISTS (
    SELECT 1 FROM public.agenda_records r
    WHERE r.id = agenda_checks.record_id
      AND r.workspace_id = agenda_checks.workspace_id
      AND r.created_by = (SELECT auth.uid())
  )
);
DROP POLICY IF EXISTS agenda_checks_update_own ON public.agenda_checks;
CREATE POLICY agenda_checks_update_own ON public.agenda_checks FOR UPDATE TO authenticated
USING (
  private.has_workspace_permission(workspace_id, 'agenda.write')
  AND created_by = (SELECT auth.uid())
  AND EXISTS (
    SELECT 1 FROM public.agenda_records r
    WHERE r.id = agenda_checks.record_id
      AND r.workspace_id = agenda_checks.workspace_id
      AND r.created_by = (SELECT auth.uid())
  )
)
WITH CHECK (
  private.has_workspace_permission(workspace_id, 'agenda.write')
  AND created_by = (SELECT auth.uid())
  AND EXISTS (
    SELECT 1 FROM public.agenda_records r
    WHERE r.id = agenda_checks.record_id
      AND r.workspace_id = agenda_checks.workspace_id
      AND r.created_by = (SELECT auth.uid())
  )
);
