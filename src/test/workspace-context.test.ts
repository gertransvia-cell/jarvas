import { describe, expect, it, vi } from "vitest";
import { getActiveWorkspaceId } from "@/lib/workspace-context";

function clientReturning(result: { data: { workspace_id?: string } | null; error: { message: string } | null }) {
  const query = {
    select: vi.fn(),
    eq: vi.fn(),
    order: vi.fn(),
    limit: vi.fn(),
    maybeSingle: vi.fn(async () => result),
  };
  query.select.mockReturnValue(query);
  query.eq.mockReturnValue(query);
  query.order.mockReturnValue(query);
  query.limit.mockReturnValue(query);
  return { from: vi.fn(() => query), query };
}

describe("active workspace resolution", () => {
  it("returns the only active workspace", async () => {
    const client = clientReturning({ data: { workspace_id: "workspace-1" }, error: null });
    await expect(getActiveWorkspaceId(client, "user-1")).resolves.toBe("workspace-1");
    expect(client.query.limit).toHaveBeenCalledWith(2);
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
