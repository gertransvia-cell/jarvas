-- Reforça o vínculo de aniversários: um registro da Agenda só pode
-- referenciar um contato pertencente ao mesmo usuário.
-- A chave composta também permite SET NULL apenas em contact_id, sem tocar user_id.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.personal_contacts'::regclass
      AND conname = 'personal_contacts_id_user_id_key'
  ) THEN
    ALTER TABLE public.personal_contacts
      ADD CONSTRAINT personal_contacts_id_user_id_key UNIQUE (id, user_id);
  END IF;
END $$;

ALTER TABLE public.agenda_records
  DROP CONSTRAINT IF EXISTS agenda_records_contact_id_fkey;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.agenda_records'::regclass
      AND conname = 'agenda_records_contact_owner_fkey'
  ) THEN
    ALTER TABLE public.agenda_records
      ADD CONSTRAINT agenda_records_contact_owner_fkey
      FOREIGN KEY (contact_id, user_id)
      REFERENCES public.personal_contacts (id, user_id)
      ON DELETE SET NULL (contact_id);
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
