-- Agenda completa: contatos, notas e estado sincronizado das ferramentas.
-- Todas as tabelas são privadas por usuário; RLS permanece habilitada.
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS public.personal_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 200),
  content text NOT NULL DEFAULT '' CHECK (char_length(content) <= 20000),
  pinned boolean NOT NULL DEFAULT false,
  archived boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS personal_notes_user_updated_idx ON public.personal_notes(user_id, updated_at DESC);
ALTER TABLE public.personal_notes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS personal_notes_own ON public.personal_notes;
CREATE POLICY personal_notes_own ON public.personal_notes FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
GRANT SELECT, INSERT, UPDATE, DELETE ON public.personal_notes TO authenticated;

CREATE TABLE IF NOT EXISTS public.personal_contacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 200),
  phone text NOT NULL DEFAULT '' CHECK (char_length(phone) <= 40),
  email text NOT NULL DEFAULT '' CHECK (char_length(email) <= 254),
  category text NOT NULL DEFAULT 'Pessoal' CHECK (char_length(category) <= 80),
  subcategory text NOT NULL DEFAULT '' CHECK (char_length(subcategory) <= 80),
  birthday date,
  notes text NOT NULL DEFAULT '' CHECK (char_length(notes) <= 4000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS personal_contacts_user_name_idx ON public.personal_contacts(user_id, name);
CREATE INDEX IF NOT EXISTS personal_contacts_user_birthday_idx ON public.personal_contacts(user_id, birthday) WHERE birthday IS NOT NULL;
ALTER TABLE public.personal_contacts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS personal_contacts_own ON public.personal_contacts;
CREATE POLICY personal_contacts_own ON public.personal_contacts FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
GRANT SELECT, INSERT, UPDATE, DELETE ON public.personal_contacts TO authenticated;

ALTER TABLE public.agenda_records
  ADD COLUMN IF NOT EXISTS contact_id uuid REFERENCES public.personal_contacts(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS agenda_records_contact_id_idx ON public.agenda_records(contact_id) WHERE contact_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.personal_tool_state (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  tool_key text NOT NULL CHECK (tool_key IN ('clock_alarms','calculator_history','clock_preferences')),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(user_id, tool_key)
);
CREATE INDEX IF NOT EXISTS personal_tool_state_user_idx ON public.personal_tool_state(user_id);
ALTER TABLE public.personal_tool_state ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS personal_tool_state_own ON public.personal_tool_state;
CREATE POLICY personal_tool_state_own ON public.personal_tool_state FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
GRANT SELECT, INSERT, UPDATE, DELETE ON public.personal_tool_state TO authenticated;

CREATE OR REPLACE FUNCTION public.set_personal_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$$;
DROP TRIGGER IF EXISTS personal_notes_updated_at ON public.personal_notes;
CREATE TRIGGER personal_notes_updated_at BEFORE UPDATE ON public.personal_notes
  FOR EACH ROW EXECUTE FUNCTION public.set_personal_updated_at();
DROP TRIGGER IF EXISTS personal_contacts_updated_at ON public.personal_contacts;
CREATE TRIGGER personal_contacts_updated_at BEFORE UPDATE ON public.personal_contacts
  FOR EACH ROW EXECUTE FUNCTION public.set_personal_updated_at();
NOTIFY pgrst, 'reload schema';
