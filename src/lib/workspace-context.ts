type WorkspaceMemberQuery = {
  select(columns: string): WorkspaceMemberQuery;
  eq(column: string, value: unknown): WorkspaceMemberQuery;
  order(column: string, options?: { ascending?: boolean }): WorkspaceMemberQuery;
  limit(count: number): WorkspaceMemberQuery;
  maybeSingle(): Promise<{ data: { workspace_id?: string } | null; error: { message: string } | null }>;
};
type WorkspaceClient = { from(table: string): WorkspaceMemberQuery };

export async function getActiveWorkspaceId(client: unknown, userId: string): Promise<string> {
  const db = client as WorkspaceClient;
  const { data, error } = await db.from("workspace_members")
    .select("workspace_id")
    .eq("user_id", userId)
    .eq("status", "active")
    .order("created_at", { ascending: true })
    .limit(2)
    .maybeSingle();
  if (error || typeof data?.workspace_id !== "string") {
    throw new Error(error ? "Não foi possível resolver o workspace; selecione um workspace ativo." : "Sua conta não possui um workspace ativo.");
  }
  return data.workspace_id;
}
