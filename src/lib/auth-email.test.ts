import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ signInWithOtp: vi.fn() }));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { signInWithOtp: mocks.signInWithOtp } },
}));

import { requestEmailAccessLink } from "./auth-email";

describe("requestEmailAccessLink", () => {
  beforeEach(() => {
    mocks.signInWithOtp.mockReset();
    mocks.signInWithOtp.mockResolvedValue({ error: null });
  });

  it("solicita o link somente para uma conta já cadastrada", async () => {
    await requestEmailAccessLink("  valdemiro1988@gmail.com  ", "https://orion.example");

    expect(mocks.signInWithOtp).toHaveBeenCalledWith({
      email: "valdemiro1988@gmail.com",
      options: {
        emailRedirectTo: "https://orion.example",
        shouldCreateUser: false,
      },
    });
  });

  it("não solicita o link sem um e-mail", async () => {
    await expect(requestEmailAccessLink("   ", "https://orion.example")).rejects.toThrow(
      "Informe o e-mail da sua conta.",
    );
    expect(mocks.signInWithOtp).not.toHaveBeenCalled();
  });
});
