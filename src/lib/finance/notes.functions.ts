import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { getActiveWorkspaceId } from "@/lib/workspace-context";

type NoteRow = { id:string; title:string; content:string; pinned:boolean; archived:boolean; created_at:string; updated_at:string };
const noteInput = z.object({
  id: z.string().uuid().optional(),
  title: z.string().trim().min(1).max(200),
  content: z.string().max(20000),
  pinned: z.boolean().default(false),
  archived: z.boolean().default(false),
});

export const getPersonalNotes = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const workspaceId = await getActiveWorkspaceId(context.supabase, context.userId);
    const { data, error } = await context.supabase.from("agenda_notes").select("*")
      .eq("workspace_id", workspaceId).eq("created_by", context.userId)
      .order("pinned", { ascending: false }).order("updated_at", { ascending: false });
    if (error) throw new Error("Não foi possível carregar as anotações.");
    return (data ?? []) as NoteRow[];
  });

export const savePersonalNote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((value: unknown) => noteInput.parse(value))
  .handler(async ({ data, context }) => {
    const workspaceId = await getActiveWorkspaceId(context.supabase, context.userId);
    const { id, ...fields } = data;
    const result = id
      ? await context.supabase.from("agenda_notes").update(fields).eq("id", id)
          .eq("workspace_id", workspaceId).eq("created_by", context.userId).select("*").single()
      : await context.supabase.from("agenda_notes").insert({
          ...fields, workspace_id: workspaceId, created_by: context.userId,
        }).select("*").single();
    if (result.error || !result.data) throw new Error("Não foi possível salvar a anotação.");
    return result.data as NoteRow;
  });

export const deletePersonalNote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((value: unknown) => z.object({ id: z.string().uuid() }).parse(value))
  .handler(async ({ data, context }) => {
    const workspaceId = await getActiveWorkspaceId(context.supabase, context.userId);
    const { error } = await context.supabase.from("agenda_notes").delete().eq("id", data.id)
      .eq("workspace_id", workspaceId).eq("created_by", context.userId);
    if (error) throw new Error("Não foi possível excluir a anotação.");
    return { ok: true };
  });
