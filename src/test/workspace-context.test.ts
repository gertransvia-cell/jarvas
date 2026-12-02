import { describe, expect, it } from "vitest";
import { getActiveWorkspaceId } from "@/lib/workspace-context";

type Query = {
  select(columns: string): Query;
  eq(column: string, value: unknown): Query;
  order(column: string, options?: { ascending?: boolean }): Query;
  limit(count: number): Query;
  maybeSingle(): Promise<{ data: { workspace_id?: string } | null; error: { message: string } | null }>;
};

function clientReturning(result: { data: { workspace_id?: string } | null; error: { message: string } | null }) {
  let requestedLimit = 0;
  let query: Query;
  query = {
    select: () => query,
    eq: () => query,
    order: () => query,
    limit: (count) => { requestedLimit = count; return query; },
    maybeSingle: async () => result,
  };
  return { from: () => query, getRequestedLimit: () => requestedLimit };
}

describe("active workspace resolution", () => {
  it("returns the only active workspace and checks for ambiguity", async () => {
    const client = clientReturning({ data: { workspace_id: "workspace-1" }, error: null });
    await expect(getActiveWorkspaceId(client, "user-1")).resolves.toBe("workspace-1");
    expect(client.getRequestedLimit()).toBe(2);
  });

  it("fails closed when multiple active workspaces make maybeSingle ambiguous", async () => {
    const client = clientReturning({ data: null, error: { message: "multiple rows returned" } });
    await expect(getActiveWorkspaceId(client, "user-1")).rejects.toThrow("selecione um workspace ativo");
  });

  it("rejects users without an active workspace", async () => {
    const client = clientReturning({ data: null, error: null });
    await expect(getActiveWorkspaceId(client, "user-1")).rejects.toThrow("não possui um workspace ativo");
  });
});
