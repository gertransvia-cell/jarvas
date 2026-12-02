export async function getActiveWorkspaceId(client: any, userId: string): Promise<string> {
  const { data, error } = await client.from("workspace_members")
    .select("workspace_id")
    .eq("user_id", userId)
    .eq("status", "active")
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error || typeof data?.workspace_id !== "string") {
    throw new Error("Sua conta não possui um workspace ativo.");
  }
  return data.workspace_id;
}
