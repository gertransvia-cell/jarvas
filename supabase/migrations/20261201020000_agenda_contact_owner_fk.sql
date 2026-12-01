-- Reforça o vínculo de aniversários: um registro da Agenda só pode
-- referenciar um contato pertencente ao mesmo usuário.
-- A chave composta também permite SET NULL apenas em contact_id, sem tocar user_id.
ALTER TABLE public.personal_contacts
  ADD CONSTRAINT personal_contacts_id_user_id_key UNIQUE (id, user_id);

DO $$
DECLARE
  constraint_name text;
BEGIN
  SELECT c.conname INTO constraint_name
  FROM pg_constraint c
  JOIN pg_class source_table ON source_table.oid = c.conrelid
  JOIN pg_class target_table ON target_table.oid = c.confrelid
  JOIN pg_namespace target_schema ON target_schema.oid = target_table.relnamespace
  WHERE c.contype = 'f'
    AND source_table.oid = 'public.agenda_records'::regclass
    AND target_table.oid = 'public.personal_contacts'::regclass
    AND target_schema.nspname = 'public'
  LIMIT 1;

  IF constraint_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.agenda_records DROP CONSTRAINT %I', constraint_name);
  END IF;
END $$;

ALTER TABLE public.agenda_records
  ADD CONSTRAINT agenda_records_contact_owner_fkey
  FOREIGN KEY (contact_id, user_id)
  REFERENCES public.personal_contacts (id, user_id)
  ON DELETE SET NULL (contact_id);

NOTIFY pgrst, 'reload schema';
