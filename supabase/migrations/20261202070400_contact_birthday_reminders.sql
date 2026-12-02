ALTER TABLE public.contacts
  ADD COLUMN birthday_reminder boolean NOT NULL DEFAULT true,
  ADD COLUMN birthday_favorite boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.contacts.birthday_reminder IS 'Whether the contact birthday appears as an annual reminder in the Agenda.';
COMMENT ON COLUMN public.contacts.birthday_favorite IS 'When true, birthday reminders also appear 15, 7, 3 and 1 days in advance.';
