import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { asUserScopedQuery } from './user-scoped-query';

type ContactRow = { id: string; name: string; phone: string; email: string; category: string; subcategory: string; birthday: string | null; notes: string };

const contactInput = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(1).max(200),
  phone: z.string().max(40).default(''),
  email: z.string().trim().max(254).default(''),
  category: z.string().trim().max(80).default('Pessoal'),
  subcategory: z.string().trim().max(80).default(''),
  birthday: z.string().regex(/^$|^\d{4}-\d{2}-\d{2}$/).refine(value => !value || (Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value)).default(''),
  notes: z.string().max(4000).default(''),
});

export const getPersonalContacts = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = asUserScopedQuery(context.supabase);
    const { data, error } = await db.from('personal_contacts').select('*').order('name');
    if (error) throw new Error('Não foi possível carregar os contatos.');
    return Array.isArray(data) ? data as ContactRow[] : [];
  });

export const savePersonalContact = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((value: unknown) => contactInput.parse(value))
  .handler(async ({ data, context }) => {
    const db = asUserScopedQuery(context.supabase);
    const { id, ...input } = data;
    const fields = { ...input, birthday: input.birthday || null };
    const saved = id
      ? await db.from('personal_contacts').update(fields).eq('id', id).select('*').single()
      : await db.from('personal_contacts').insert({ ...fields, user_id: context.userId }).select('*').single();
    if (saved.error || !saved.data) throw new Error('Não foi possível salvar o contato.');
    const contact = saved.data as ContactRow;
    if (contact.birthday) {
      const [year, month, day] = contact.birthday.split('-');
      const birthdayDate = `${year}-${month}-${day}`;
      const birthdayFields = {
        kind: 'birthday', title: contact.name, start_date: birthdayDate, time: '',
        description: contact.phone ? `Contato: ${contact.phone}` : '',
        recurrence: 'yearly', favorite: true, reminder: true, items: [],
        work_details: {}, contact_id: contact.id,
      };
      const existing = await db.from('agenda_records').select('id').eq('contact_id', contact.id).maybeSingle();
      const birthday = existing.data?.id
        ? await db.from('agenda_records').update(birthdayFields).eq('id', existing.data.id)
        : await db.from('agenda_records').insert({ ...birthdayFields, user_id: context.userId });
      if (birthday.error) throw new Error('Contato salvo, mas não foi possível atualizar o aniversário na agenda.');
    } else {
      const { error } = await db.from('agenda_records').delete().eq('contact_id', contact.id);
      if (error) throw new Error('Contato salvo, mas não foi possível remover o aniversário antigo.');
    }
    return contact;
  });

export const deletePersonalContact = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((value: unknown) => z.object({ id: z.string().uuid() }).parse(value))
  .handler(async ({ data, context }) => {
    const db = asUserScopedQuery(context.supabase);
    const birthday = await db.from('agenda_records').delete().eq('contact_id', data.id);
    if (birthday.error) throw new Error('Não foi possível remover o aniversário vinculado.');
    const { error } = await db.from('personal_contacts').delete().eq('id', data.id);
    if (error) throw new Error('Não foi possível excluir o contato.');
    return { ok: true };
  });
