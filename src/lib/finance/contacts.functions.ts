import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { asUserScopedQuery } from './user-scoped-query';

type ContactRow = {
  id: string;
  workspace_id: string;
  contact_type: 'person' | 'company';
  name: string;
  legal_name: string | null;
  tax_id: string | null;
  phone: string;
  email: string;
  website: string;
  category: string;
  subcategory: string;
  birthday: string | null;
  birthday_reminder: boolean;
  birthday_favorite: boolean;
  notes: string;
  created_by: string;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
};

const contactInput = z.object({
  id: z.string().uuid().optional(),
  contact_type: z.enum(['person', 'company']).default('person'),
  name: z.string().trim().min(1).max(200),
  legal_name: z.string().trim().max(200).default(''),
  tax_id: z.string().trim().max(30).default(''),
  phone: z.string().max(40).default(''),
  email: z.string().trim().max(254).default(''),
  website: z.string().trim().max(500).default(''),
  category: z.string().trim().max(80).default('Pessoal'),
  subcategory: z.string().trim().max(80).default(''),
  birthday: z.string().regex(/^$|^\d{4}-\d{2}-\d{2}$/).refine(value => !value || (Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value)).default(''),
  birthday_reminder: z.boolean().default(true),
  birthday_favorite: z.boolean().default(false),
  notes: z.string().max(4000).default(''),
}).superRefine((value, ctx) => {
  if (value.contact_type === 'company' && value.birthday) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['birthday'], message: 'Empresas não possuem data de aniversário pessoal.' });
  }
});

async function getActiveWorkspaceId(client: unknown, userId: string): Promise<string> {
  const db = asUserScopedQuery(client);
  const { data, error } = await db.from('workspace_members')
    .select('workspace_id')
    .eq('user_id', userId)
    .eq('status', 'active');
  if (error) throw new Error('Não foi possível identificar seu workspace ativo.');
  const memberships = Array.isArray(data) ? data : data ? [data] : [];
  const workspaceId = memberships[0]?.workspace_id;
  if (typeof workspaceId !== 'string') {
    throw new Error('Sua conta ainda não possui um workspace ativo. Conclua a ativação do workspace pessoal.');
  }
  return workspaceId;
}

export const getPersonalContacts = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = asUserScopedQuery(context.supabase);
    const workspaceId = await getActiveWorkspaceId(context.supabase, context.userId);
    const { data, error } = await db.from('contacts').select('*').eq('workspace_id', workspaceId).order('name');
    if (error) throw new Error('Não foi possível carregar os contatos.');
    return Array.isArray(data) ? data as ContactRow[] : [];
  });

export const savePersonalContact = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((value: unknown) => contactInput.parse(value))
  .handler(async ({ data, context }) => {
    const db = asUserScopedQuery(context.supabase);
    const workspaceId = await getActiveWorkspaceId(context.supabase, context.userId);
    const { id, ...input } = data;
    const fields = {
      ...input,
      legal_name: input.legal_name || null,
      tax_id: input.tax_id || null,
      birthday: input.birthday || null,
      birthday_reminder: input.contact_type === "person" && Boolean(input.birthday) && input.birthday_reminder,
      birthday_favorite: input.contact_type === "person" && Boolean(input.birthday) && input.birthday_favorite,
    };
    const saved = id
      ? await db.from('contacts').update(fields).eq('id', id).eq('workspace_id', workspaceId).select('*').single()
      : await db.from('contacts').insert({
          ...fields,
          workspace_id: workspaceId,
          created_by: context.userId,
        }).select('*').single();
    if (saved.error || !saved.data) throw new Error('Não foi possível salvar o contato.');
    return saved.data as ContactRow;
  });

export const deletePersonalContact = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((value: unknown) => z.object({ id: z.string().uuid() }).parse(value))
  .handler(async ({ data, context }) => {
    const db = asUserScopedQuery(context.supabase);
    const workspaceId = await getActiveWorkspaceId(context.supabase, context.userId);
    const { error } = await db.from('contacts').delete()
      .eq('id', data.id)
      .eq('workspace_id', workspaceId);
    if (error) throw new Error('Não foi possível excluir o contato.');
    return { ok: true };
  });
