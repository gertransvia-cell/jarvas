import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { asUserScopedQuery } from './user-scoped-query';

type NoteRow = { id: string; title: string; content: string; pinned: boolean; archived: boolean; created_at: string; updated_at: string };

const noteInput = z.object({
  id: z.string().uuid().optional(),
  title: z.string().trim().min(1).max(200),
  content: z.string().max(20000),
  pinned: z.boolean().default(false),
  archived: z.boolean().default(false),
});

export const getPersonalNotes = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = asUserScopedQuery(context.supabase);
    const { data, error } = await db.from('personal_notes').select('*').order('pinned', { ascending: false }).order('updated_at', { ascending: false });
    if (error) throw new Error('Não foi possível carregar as anotações.');
    return Array.isArray(data) ? data as NoteRow[] : [];
  });

export const savePersonalNote = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((value: unknown) => noteInput.parse(value))
  .handler(async ({ data, context }) => {
    const db = asUserScopedQuery(context.supabase);
    const { id, ...fields } = data;
    const result = id
      ? await db.from('personal_notes').update(fields).eq('id', id).select('*').single()
      : await db.from('personal_notes').insert({ ...fields, user_id: context.userId }).select('*').single();
    if (result.error || !result.data) throw new Error('Não foi possível salvar a anotação.');
    return result.data as NoteRow;
  });

export const deletePersonalNote = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((value: unknown) => z.object({ id: z.string().uuid() }).parse(value))
  .handler(async ({ data, context }) => {
    const db = asUserScopedQuery(context.supabase);
    const { error } = await db.from('personal_notes').delete().eq('id', data.id);
    if (error) throw new Error('Não foi possível excluir a anotação.');
    return { ok: true };
  });
