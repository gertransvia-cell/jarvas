import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { asUserScopedQuery } from './user-scoped-query';

const toolKey = z.enum(['clock_alarms', 'calculator_history', 'clock_preferences']);
const stateInput = z.object({ key: toolKey, payload: z.record(z.string(), z.unknown()) });

type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };
type ToolStatePayload = { [key: string]: JsonValue };

export const getPersonalToolState = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((value: unknown) => z.object({ key: toolKey }).parse(value))
  .handler(async ({ data, context }) => {
    const db = asUserScopedQuery(context.supabase);
    const { data: row, error } = await db.from('personal_tool_state').select('payload,updated_at').eq('tool_key', data.key).maybeSingle();
    if (error) throw new Error('Não foi possível carregar as preferências da ferramenta.');
    const payload = row?.payload;
    return { payload: payload && typeof payload === 'object' && !Array.isArray(payload) ? payload as ToolStatePayload : {}, updated_at: typeof row?.updated_at === 'string' ? row.updated_at : null };
  });

export const savePersonalToolState = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((value: unknown) => stateInput.parse(value))
  .handler(async ({ data, context }) => {
    if (JSON.stringify(data.payload).length > 100000) throw new Error('Os dados excedem o limite permitido.');
    const db = asUserScopedQuery(context.supabase);
    const { error } = await db.from('personal_tool_state').upsert({
      user_id: context.userId, tool_key: data.key, payload: data.payload, updated_at: new Date().toISOString(),
    }, { onConflict: 'user_id,tool_key' });
    if (error) throw new Error('Não foi possível sincronizar os dados da ferramenta.');
    return { ok: true };
  });
